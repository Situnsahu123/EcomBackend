const crypto = require('crypto');
const env = require('../config/env');
const { withTransaction } = require('../db/db');
const Order = require('../model/orderModel');
const Payment = require('../model/paymentModel');
const { notifyUser } = require('../services/emailService');
const {
    isLiveRazorpayConfigured,
    createRazorpayOrder,
    generateTestSignature,
    verifyPaymentSignature,
    verifyWebhookSignature
} = require('../services/razorpayService');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');

const initRazorpayOrder = asyncHandler(async (req, res) => {
    const { orderId } = req.body;
    const order = await Order.findById(orderId);
    if (!order) throw new AppError('Order not found', 404, 'NOT_FOUND');

    if (String(order.userId || order.user) !== req.user.id) {
        throw new AppError('Access denied', 403, 'FORBIDDEN');
    }

    if (order.paymentStatus === 'Paid') {
        throw new AppError('Order is already paid', 400, 'ALREADY_PAID');
    }

    const rzpOrder = await createRazorpayOrder({
        amountInInr: order.grandTotal,
        receipt: order.orderNumber,
        notes: { orderId: order.id, userId: req.user.id }
    });

    const payment = await withTransaction(async (client) => {
        const created = await Payment.createPayment(
            {
                order: order.id,
                user: req.user.id,
                gateway: 'razorpay',
                razorpayOrderId: rzpOrder.razorpayOrderId,
                amount: order.grandTotal,
                currency: rzpOrder.currency,
                status: 'created'
            },
            client
        );

        await Order.updateOrder(order.id, { paymentId: created.id }, client);
        return created;
    });

    return res.status(200).json({
        success: true,
        data: {
            ...rzpOrder,
            paymentRecordId: payment.id,
            orderId: order.id,
            orderNumber: order.orderNumber,
            customer: {
                name: order.customer.fullName,
                email: order.customer.email,
                contact: order.customer.phone
            }
        }
    });
});

const verifyRazorpayPayment = asyncHandler(async (req, res) => {
    const {
        orderId,
        razorpay_order_id: razorpayOrderId,
        razorpay_payment_id: razorpayPaymentId,
        razorpay_signature: razorpaySignature
    } = req.body;

    if (!orderId || !razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
        throw new AppError('Payment verification payload is incomplete', 400, 'VALIDATION_ERROR');
    }

    const existingDuplicate = await Payment.findCapturedByPaymentId(razorpayPaymentId);
    if (existingDuplicate) {
        throw new AppError('Duplicate payment detected and prevented', 409, 'DUPLICATE_PAYMENT');
    }

    const order = await Order.findById(orderId);
    if (!order) throw new AppError('Order not found', 404, 'NOT_FOUND');
    if (String(order.userId || order.user) !== req.user.id) {
        throw new AppError('Access denied', 403, 'FORBIDDEN');
    }

    const valid = verifyPaymentSignature({
        razorpayOrderId,
        razorpayPaymentId,
        razorpaySignature
    });

    if (!valid) {
        await withTransaction(async (client) => {
            await Payment.updateByRazorpayOrderId(
                razorpayOrderId,
                { status: 'failed', razorpayPaymentId, razorpaySignature },
                client
            );
            await Order.updateOrder(order.id, { paymentStatus: 'Failed' }, client);
        });
        throw new AppError('Payment signature verification failed', 400, 'INVALID_SIGNATURE');
    }

    const { updatedOrder, updatedPayment } = await withTransaction(async (client) => {
        const pay = await Payment.updateByRazorpayOrderId(
            razorpayOrderId,
            {
                razorpayPaymentId,
                razorpaySignature,
                status: 'captured'
            },
            client
        );

        const ord = await Order.updateOrder(
            order.id,
            {
                paymentStatus: 'Paid',
                status: 'Confirmed',
                paymentId: pay ? pay.id : order.paymentId,
                statusHistory: [
                    ...(order.statusHistory || []),
                    {
                        status: 'Confirmed',
                        note: `Razorpay payment verified (${razorpayPaymentId})`,
                        updatedBy: req.user.id,
                        updatedAt: new Date().toISOString()
                    }
                ]
            },
            client
        );

        return { updatedOrder: ord, updatedPayment: pay };
    });

    await notifyUser({
        userId: updatedOrder.userId || updatedOrder.user,
        to: updatedOrder.customer.email,
        type: 'payment_confirmed',
        title: `Payment verified for ${updatedOrder.orderNumber}`,
        subject: `Payment Receipt ${updatedOrder.invoiceNumber}`,
        message: `Payment of INR ${updatedOrder.grandTotal} verified for order ${updatedOrder.orderNumber}. Your GST invoice ${updatedOrder.invoiceNumber} is ready.`
    });

    return res.status(200).json({
        success: true,
        message: 'Payment verified and order confirmed',
        data: { order: updatedOrder, payment: updatedPayment }
    });
});

const simulateTestCheckout = asyncHandler(async (req, res) => {
    if (isLiveRazorpayConfigured() || env.nodeEnv === 'production') {
        throw new AppError(
            'Test simulation disabled when live Razorpay keys or production mode are active',
            403,
            'FORBIDDEN'
        );
    }

    const { orderId, razorpayOrderId, outcome = 'success' } = req.body;
    const order = await Order.findById(orderId);
    if (!order) throw new AppError('Order not found', 404, 'NOT_FOUND');
    if (String(order.userId || order.user) !== req.user.id) {
        throw new AppError('Access denied', 403, 'FORBIDDEN');
    }

    if (outcome === 'failed' || outcome === 'cancelled') {
        await withTransaction(async (client) => {
            await Payment.updateByRazorpayOrderId(razorpayOrderId, { status: outcome }, client);
            if (outcome === 'failed') {
                await Order.updateOrder(order.id, { paymentStatus: 'Failed' }, client);
            }
        });
        return res.status(200).json({
            success: false,
            status: outcome,
            message: `Payment ${outcome} in test simulation`
        });
    }

    const simulatedPaymentId = `pay_sim_${crypto.randomBytes(6).toString('hex')}`;
    const signature = generateTestSignature(razorpayOrderId, simulatedPaymentId);

    return res.status(200).json({
        success: true,
        data: {
            orderId: order.id,
            razorpay_order_id: razorpayOrderId,
            razorpay_payment_id: simulatedPaymentId,
            razorpay_signature: signature
        }
    });
});

const handleRazorpayWebhook = asyncHandler(async (req, res) => {
    const signature = req.headers['x-razorpay-signature'];
    const rawBody = req.rawBody || req.body;

    if (!verifyWebhookSignature(rawBody, signature)) {
        throw new AppError('Invalid webhook signature', 400, 'INVALID_WEBHOOK');
    }

    const event = req.body?.event;
    const paymentEntity = req.body?.payload?.payment?.entity;

    if (paymentEntity?.order_id) {
        await withTransaction(async (client) => {
            const payment = await Payment.findByRazorpayOrderId(paymentEntity.order_id, client);
            if (!payment) return;

            const updates = {
                webhookVerified: true,
                rawPayload: req.body
            };

            if (event === 'payment.captured') {
                updates.status = 'captured';
                updates.razorpayPaymentId = paymentEntity.id;
                await Order.updateOrder(
                    payment.order,
                    { paymentStatus: 'Paid', status: 'Confirmed' },
                    client
                );
            } else if (event === 'payment.failed') {
                updates.status = 'failed';
                await Order.updateOrder(payment.order, { paymentStatus: 'Failed' }, client);
            }

            await Payment.updateByRazorpayOrderId(paymentEntity.order_id, updates, client);
        });
    }

    return res.status(200).json({ success: true, received: true });
});

module.exports = {
    initRazorpayOrder,
    verifyRazorpayPayment,
    simulateTestCheckout,
    handleRazorpayWebhook
};
