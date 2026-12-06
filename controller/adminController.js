const { VALID_ORDER_TRANSITIONS } = require('../constants');
const { withTransaction } = require('../db/db');
const InventoryLog = require('../model/inventoryLogModel');
const Newsletter = require('../model/newsletterModel');
const Order = require('../model/orderModel');
const Payment = require('../model/paymentModel');
const Product = require('../model/productModel');
const Review = require('../model/reviewModel');
const User = require('../model/userModel');
const { notifyUser } = require('../services/emailService');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');

const getAdminAnalytics = asyncHandler(async (req, res) => {
    const [
        totalCustomers,
        totalProducts,
        lowStockProducts,
        orders,
        recentTransactions,
        reviews
    ] = await Promise.all([
        User.countCustomers(),
        Product.countActive(),
        Product.findLowStock(5),
        Order.findAll(),
        Payment.findRecentWithDetails(10),
        Review.findRecentWithDetails(20)
    ]);

    const nonCancelled = orders.filter((o) => !['Cancelled', 'Refunded'].includes(o.status));
    const totalRevenue = nonCancelled.reduce((s, o) => s + Number(o.grandTotal || 0), 0);
    const totalGst = nonCancelled.reduce((s, o) => s + Number(o.gstAmount || 0), 0);
    const pendingOrders = orders.filter((o) =>
        ['Pending', 'Confirmed', 'Processing', 'Shipped', 'Out for Delivery'].includes(o.status)
    ).length;
    const completedOrders = orders.filter((o) => o.status === 'Delivered').length;

    const monthlyMap = new Map();
    for (const o of nonCancelled) {
        const key = new Date(o.createdAt).toLocaleString('en-US', {
            month: 'short',
            year: '2-digit'
        });
        monthlyMap.set(key, (monthlyMap.get(key) || 0) + Number(o.grandTotal || 0));
    }
    const monthlyRevenue = Array.from(monthlyMap.entries()).map(([month, revenue]) => ({
        month,
        revenue: Math.round(revenue * 100) / 100
    }));

    return res.status(200).json({
        success: true,
        data: {
            totalRevenue: Math.round(totalRevenue * 100) / 100,
            totalGst: Math.round(totalGst * 100) / 100,
            totalOrders: orders.length,
            totalCustomers,
            totalProducts,
            pendingOrders,
            completedOrders,
            lowStockProducts,
            monthlyRevenue,
            recentTransactions,
            reviews
        }
    });
});

const getAllOrders = asyncHandler(async (req, res) => {
    const orders = await Order.findAllWithUsers();
    return res.status(200).json({ success: true, data: orders });
});

const updateOrderStatus = asyncHandler(async (req, res) => {
    const { status, note } = req.body;

    const updatedOrder = await withTransaction(async (client) => {
        const order = await Order.findById(req.params.id, {}, client);
        if (!order) throw new AppError('Order not found', 404, 'NOT_FOUND');

        const allowed = VALID_ORDER_TRANSITIONS[order.status] || [];
        if (order.status !== status && !allowed.includes(status)) {
            throw new AppError(
                `Invalid order status transition from "${order.status}" to "${status}"`,
                400,
                'INVALID_TRANSITION'
            );
        }

        const statusHistory = [
            ...(order.statusHistory || []),
            {
                status,
                note: note || `Status updated to ${status}`,
                updatedBy: req.user.id,
                updatedAt: new Date().toISOString()
            }
        ];

        let paymentStatus = order.paymentStatus;
        if (status === 'Refunded') {
            paymentStatus = 'Refunded';
            await Payment.updateByOrderId(order.id, { status: 'refunded' }, client);
        } else if (status === 'Delivered' && order.customer.paymentMethod === 'Cash on Delivery') {
            paymentStatus = 'Paid';
        }

        return Order.updateOrder(
            order.id,
            {
                status,
                paymentStatus,
                statusHistory
            },
            client
        );
    });

    await notifyUser({
        userId: updatedOrder.userId || updatedOrder.user,
        to: updatedOrder.customer.email,
        type: `order_${status.toLowerCase().replace(/\s+/g, '_')}`,
        title: `Order ${updatedOrder.orderNumber}: ${status}`,
        subject: `Order ${updatedOrder.orderNumber} is now ${status}`,
        message: `Your order ${updatedOrder.orderNumber} status has been updated to ${status}.`
    });

    return res.status(200).json({
        success: true,
        message: `Order updated to ${status}`,
        data: updatedOrder
    });
});

const getInventoryHistory = asyncHandler(async (req, res) => {
    const logs = await InventoryLog.findRecentWithDetails(50);
    return res.status(200).json({ success: true, data: logs });
});

const toggleUserStatus = asyncHandler(async (req, res) => {
    const { status } = req.body;
    if (!['active', 'suspended'].includes(status)) {
        throw new AppError('Status must be active or suspended', 400, 'VALIDATION_ERROR');
    }
    if (req.params.id === req.user.id && status === 'suspended') {
        throw new AppError('You cannot suspend your own account', 400, 'SELF_SUSPEND');
    }

    const user = await User.setStatus(req.params.id, status);
    if (!user) throw new AppError('User not found', 404, 'NOT_FOUND');

    return res.status(200).json({ success: true, data: user });
});

const subscribeNewsletter = asyncHandler(async (req, res) => {
    const { email } = req.body;
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email).trim())) {
        throw new AppError('Valid email is required', 400, 'VALIDATION_ERROR');
    }
    await Newsletter.subscribe(email);
    return res.status(201).json({
        success: true,
        message: 'Subscribed to Situn Collation updates'
    });
});

module.exports = {
    getAdminAnalytics,
    getAllOrders,
    updateOrderStatus,
    getInventoryHistory,
    toggleUserStatus,
    subscribeNewsletter
};
