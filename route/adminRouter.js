const express = require('express');
const {
    getAdminAnalytics,
    updateOrderStatus,
    getInventoryHistory,
    toggleUserStatus,
    subscribeNewsletter
} = require('../controller/adminController');
const adminMiddleware = require('../middleware/admin');
const authMiddleware = require('../middleware/auth');

const router = express.Router();

router.post('/newsletter', subscribeNewsletter);
router.get('/admin/analytics', authMiddleware, adminMiddleware, getAdminAnalytics);
router.get('/admin/inventory', authMiddleware, adminMiddleware, getInventoryHistory);
router.patch('/admin/orders/:id/status', authMiddleware, adminMiddleware, updateOrderStatus);
router.patch('/admin/users/:id/status', authMiddleware, adminMiddleware, toggleUserStatus);

module.exports = router;
