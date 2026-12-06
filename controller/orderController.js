const crypto = require('crypto');
const env = require('../config/env');
const { VALID_ORDER_TRANSITIONS } = require('../constants');
const { query, withTransaction } = require('../db/db');
const Cart = require('../model/cartModel');
const Coupon = require('../model/couponModel');
const InventoryLog = require('../model/inventoryLogModel');
const Order = require('../model/orderModel');
const Payment = require('../model/paymentModel');
const Product = require('../model/productModel');
const { validateCouponForUser } = require('../services/couponService');
const { notifyUser } = require('../services/emailService');
const { generateInvoicePdfBuffer } = require('../services/invoicePdfService');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { calculateBill } = require('../utils/billing');

function generateOrderCodes() {
    const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
    return {
        orderNumber: `ORD-${datePart}-${suffix}`,
        invoiceNumber: `INV-${datePart}-${suffix}`
    };
}

const createOrder = asyncHandler(async (req, res) => {
    const {
        customer = {},
        shippingMethod = 'standard',
        couponCode,
        items: submittedItems
    } = req.body;

    const requiredFields = ['fullName', 'email', 'phone', 'address', 'city', 'state', 'postalCode'];
    const missing = requiredFields.filter(
        (field) => !customer[field] || !String(customer[field]).trim()
    );
    if (missing.length > 0) {
        throw new AppError(
            `Missing billing/shipping fields: ${missing.join(', ')}`,
            400,
            'VALIDATION_ERROR'
        );
    }

    const cart = await Cart.findByUserId(req.user.id);
    let rawItems = cart?.items || [];

    if (rawItems.length === 0 && Array.isArray(submittedItems) && submittedItems.length > 0) {
        rawItems = submittedItems;
    }

    if (rawItems.length === 0) {
        throw new AppError('Your cart is empty', 400, 'EMPTY_CART');
    }

    const txResult = await withTransaction(async (client) => {
        const productIds = rawItems.map((i) => i.product || i.productId || i.id);
        const dbProducts = await Product.findByIds(productIds, client);
        const productMap = new Map(dbProducts.map((p) => [p.id, p]));

        const authoritativeItems = [];
        for (const item of rawItems) {
            const pid = String(item.product || item.productId || item.id);
            const product = productMap.get(pid);
            if (!product || product.status !== 'active') {
                throw new AppError(
                    `Product ${item.name || pid} is no longer available`,
                    400,
                    'PRODUCT_UNAVAILABLE'
                );
            }
            const qty = Math.max(1, Number(item.qty) || 1);
            if (product.stock < qty) {
                throw new AppError(
                    `Insufficient stock for ${product.name} (${product.stock} left)`,
                    400,
                    'OUT_OF_STOCK'
                );
            }
            authoritativeItems.push({
                product: product.id,
                sku: product.sku,
                hsnCode: product.hsnCode,
                name: product.name,
                brand: product.brand,
                category: product.category,
                image: product.image,
                size: item.size || product.sizes?.[0] || 'M',
                color: item.color || product.colors?.[0] || 'Obsidian',
                price: product.price,
                originalPrice: product.originalPrice,
                gstRate: product.gstRate,
                qty
            });
        }

        const rawSubtotal = authoritativeItems.reduce((s, i) => s + i.price * i.qty, 0);
        const activeCouponCode = couponCode || cart?.couponCode || null;
        let coupon = null;

        if (activeCouponCode) {
            const result = await validateCouponForUser({
                code: activeCouponCode,
                userId: req.user.id,
                subtotal: rawSubtotal
            });
            coupon = result.coupon;
        }

        const bill = calculateBill(authoritativeItems, {
            customerState: customer.state,
            sellerState: env.seller.state,
            shippingMethod,
            coupon
        });

        const recentDup = await Order.findRecentDuplicate(
            req.user.id,
            bill.grandTotal,
            15000,
            client
        );
        if (recentDup) {
            return { duplicate: true, order: recentDup };
        }

        const { orderNumber, invoiceNumber } = generateOrderCodes();
        const isCod = customer.paymentMethod === 'Cash on Delivery';

        let order = await Order.createOrder(
            {
                orderNumber,
                invoiceNumber,
                user: req.user.id,
                customer: {
                    fullName: customer.fullName.trim(),
                    email: customer.email.trim(),
                    phone: customer.phone.trim(),
                    customerGstin: (customer.customerGstin || '').trim(),
                    address: customer.address.trim(),
                    city: customer.city.trim(),
                    state: customer.state.trim(),
                    postalCode: customer.postalCode.trim(),
                    shippingMethod: bill.shippingMethod,
                    paymentMethod: customer.paymentMethod || 'Razorpay'
                },
                seller: { ...env.seller },
                items: bill.items,
                couponCode: coupon ? coupon.code : null,
                discountAmount: bill.discountAmount,
                subtotal: bill.subtotal,
                taxableTotal: bill.taxableTotal,
                cgst: bill.cgst,
                sgst: bill.sgst,
                igst: bill.igst,
                gstAmount: bill.gstAmount,
                taxType: bill.taxType,
                shippingFee: bill.shippingFee,
                grandTotal: bill.grandTotal,
                paymentStatus: 'Pending',
                status: isCod ? 'Confirmed' : 'Pending',
                statusHistory: [
                    {
                        status: isCod ? 'Confirmed' : 'Pending',
                        note: isCod
                            ? 'Order confirmed (Cash on Delivery)'
                            : 'Awaiting online payment verification',
                        updatedBy: req.user.id,
                        updatedAt: new Date().toISOString()
                    }
                ]
            },
            client
        );

        // Atomic stock deduction and audit log inside the same SQL transaction
        for (const item of bill.items) {
            const stockUpdate = await query(
                `UPDATE products
                 SET stock = stock - $1,
                     popularity_score = popularity_score + $1,
                     updated_at = NOW()
                 WHERE id = $2 AND stock >= $1
                 RETURNING stock`,
                [item.qty, item.product],
                client
            );

            if (stockUpdate.rowCount === 0) {
                throw new AppError(
                    `Insufficient stock for ${item.name}`,
                    400,
                    'OUT_OF_STOCK'
                );
            }

            const newStock = Number(stockUpdate.rows[0].stock);
            await InventoryLog.createLog(
                {
                    product: item.product,
                    change: -item.qty,
                    previousStock: newStock + item.qty,
                    newStock,
                    reason: 'order',
                    referenceId: order.orderNumber,
                    updatedBy: req.user.id
                },
                client
            );
        }

        if (coupon) {
            await Coupon.incrementUsedCount(coupon.id, client);
        }

        if (isCod) {
            const codPayment = await Payment.createPayment(
                {
                    order: order.id,
                    user: req.user.id,
                    gateway: 'cod',
                    amount: order.grandTotal,
                    currency: 'INR',
                    status: 'created'
                },
                client
            );
            order = await Order.updateOrder(order.id, { paymentId: codPayment.id }, client);
        }

        if (cart) {
            await Cart.clearCart(req.user.id, client);
        }

        return { duplicate: false, order };
    });

    if (txResult.duplicate) {
        return res.status(200).json({
            success: true,
            message: 'Duplicate order prevented — returning existing order',
            data: txResult.order
        });
    }

    const { order } = txResult;
    await notifyUser({
        userId: req.user.id,
        to: order.customer.email,
        type: 'order_created',
        title: `Order ${order.orderNumber} placed`,
        subject: `Order Confirmation ${order.orderNumber}`,
        message: `Your order ${order.orderNumber} (Invoice ${order.invoiceNumber}) totaling INR ${order.grandTotal} has been created.`
    });

    return res.status(201).json({
        success: true,
        message: 'Order created with GST breakdown',
        data: order
    });
});

const getMyOrders = asyncHandler(async (req, res) => {
    const orders = await Order.findByUser(req.user.id);
    return res.status(200).json({ success: true, data: orders });
});

const getOrderById = asyncHandler(async (req, res) => {
    const order = await Order.findById(req.params.id, { includePayment: true });
    if (!order) throw new AppError('Order not found', 404, 'NOT_FOUND');

    const isAdmin = ['admin', 'super_admin'].includes(req.user.role);
    if (String(order.userId || order.user) !== req.user.id && !isAdmin) {
        throw new AppError('Access denied to this order', 403, 'FORBIDDEN');
    }

    return res.status(200).json({ success: true, data: order });
});

const downloadInvoicePdf = asyncHandler(async (req, res) => {
    const order = await Order.findById(req.params.id);
    if (!order) throw new AppError('Order not found', 404, 'NOT_FOUND');

    const isAdmin = ['admin', 'super_admin'].includes(req.user.role);
    if (String(order.userId || order.user) !== req.user.id && !isAdmin) {
        throw new AppError('Access denied to this invoice', 403, 'FORBIDDEN');
    }

    const pdfBuffer = await generateInvoicePdfBuffer(order);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
        'Content-Disposition',
        `attachment; filename="${order.invoiceNumber}.pdf"`
    );
    return res.send(pdfBuffer);
});

const cancelOrder = asyncHandler(async (req, res) => {
    const updatedOrder = await withTransaction(async (client) => {
        const order = await Order.findById(req.params.id, {}, client);
        if (!order) throw new AppError('Order not found', 404, 'NOT_FOUND');

        const isAdmin = ['admin', 'super_admin'].includes(req.user.role);
        if (String(order.userId || order.user) !== req.user.id && !isAdmin) {
            throw new AppError('Access denied', 403, 'FORBIDDEN');
        }

        const allowed = VALID_ORDER_TRANSITIONS[order.status] || [];
        if (!allowed.includes('Cancelled')) {
            throw new AppError(
                `Cannot cancel an order in "${order.status}" status`,
                400,
                'INVALID_TRANSITION'
            );
        }

        const cancelReason = req.body.reason || 'Cancelled by customer';
        const statusHistory = [
            ...(order.statusHistory || []),
            {
                status: 'Cancelled',
                note: cancelReason,
                updatedBy: req.user.id,
                updatedAt: new Date().toISOString()
            }
        ];
        const paymentStatus = order.paymentStatus === 'Paid' ? 'Refunded' : order.paymentStatus;

        const saved = await Order.updateOrder(
            order.id,
            {
                status: 'Cancelled',
                cancelReason,
                paymentStatus,
                statusHistory
            },
            client
        );

        for (const item of order.items) {
            if (!item.product) continue;
            const restored = await Product.adjustStock(item.product, item.qty, {}, client);
            if (!restored) continue;
            await InventoryLog.createLog(
                {
                    product: restored.id,
                    change: item.qty,
                    previousStock: restored.stock - item.qty,
                    newStock: restored.stock,
                    reason: 'cancellation',
                    referenceId: order.orderNumber,
                    updatedBy: req.user.id
                },
                client
            );
        }

        return saved;
    });

    await notifyUser({
        userId: updatedOrder.userId || updatedOrder.user,
        to: updatedOrder.customer.email,
        type: 'order_cancelled',
        title: `Order ${updatedOrder.orderNumber} cancelled`,
        subject: `Order Cancelled: ${updatedOrder.orderNumber}`,
        message: `Your order ${updatedOrder.orderNumber} has been cancelled. ${
            updatedOrder.paymentStatus === 'Refunded' ? 'A refund has been initiated.' : ''
        }`
    });

    return res.status(200).json({
        success: true,
        message: 'Order cancelled and stock restored',
        data: updatedOrder
    });
});

const requestReturn = asyncHandler(async (req, res) => {
    const order = await Order.findById(req.params.id);
    if (!order) throw new AppError('Order not found', 404, 'NOT_FOUND');

    if (String(order.userId || order.user) !== req.user.id) {
        throw new AppError('Access denied', 403, 'FORBIDDEN');
    }

    const allowed = VALID_ORDER_TRANSITIONS[order.status] || [];
    if (!allowed.includes('Return Requested')) {
        throw new AppError(
            `Returns can only be requested for delivered orders (current: ${order.status})`,
            400,
            'INVALID_TRANSITION'
        );
    }

    const returnReason = req.body.reason || 'Size / fit issue';
    const updated = await Order.updateOrder(order.id, {
        status: 'Return Requested',
        returnReason,
        statusHistory: [
            ...(order.statusHistory || []),
            {
                status: 'Return Requested',
                note: returnReason,
                updatedBy: req.user.id,
                updatedAt: new Date().toISOString()
            }
        ]
    });

    return res.status(200).json({
        success: true,
        message: 'Return request submitted',
        data: updated
    });
});

module.exports = {
    createOrder,
    getMyOrders,
    getOrderById,
    downloadInvoicePdf,
    cancelOrder,
    requestReturn
};
