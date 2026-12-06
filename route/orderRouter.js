const express = require('express');
const {
    createOrder,
    getMyOrders,
    getOrderById,
    downloadInvoicePdf,
    cancelOrder,
    requestReturn
} = require('../controller/orderController');
const { getAllOrders } = require('../controller/adminController');
const adminMiddleware = require('../middleware/admin');
const authMiddleware = require('../middleware/auth');

const router = express.Router();

router.post('/orders', authMiddleware, createOrder);
router.get('/orders/my', authMiddleware, getMyOrders);
router.get('/orders', authMiddleware, adminMiddleware, getAllOrders);
router.get('/orders/:id', authMiddleware, getOrderById);
router.get('/orders/:id/invoice.pdf', authMiddleware, downloadInvoicePdf);
router.patch('/orders/:id/cancel', authMiddleware, cancelOrder);
router.post('/orders/:id/return', authMiddleware, requestReturn);

module.exports = router;
