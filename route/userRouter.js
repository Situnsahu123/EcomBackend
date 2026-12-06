const express = require('express');
const {
    createuser,
    getlogin,
    forgotPassword,
    resetPassword,
    getMe,
    updateProfile,
    changePassword,
    addAddress,
    updateAddress,
    deleteAddress,
    getMyNotifications,
    markNotificationsRead,
    getuser,
    getAdminProfile,
    updateAdminProfile,
    setUserRole
} = require('../controller/userController');
const adminMiddleware = require('../middleware/admin');
const authMiddleware = require('../middleware/auth');
const { authLimiter } = require('../middleware/rateLimiter');
const { validateAddress, validateRegister } = require('../validators');

const router = express.Router();

router.post('/user', authLimiter, validateRegister, createuser);
router.post('/login', authLimiter, getlogin);
router.post('/auth/forgot-password', authLimiter, forgotPassword);
router.post('/auth/reset-password', authLimiter, resetPassword);

router.get('/me', authMiddleware, getMe);
router.put('/me', authMiddleware, updateProfile);
router.put('/me/password', authMiddleware, changePassword);

router.post('/me/addresses', authMiddleware, validateAddress, addAddress);
router.put('/me/addresses/:addressId', authMiddleware, updateAddress);
router.delete('/me/addresses/:addressId', authMiddleware, deleteAddress);

router.get('/me/notifications', authMiddleware, getMyNotifications);
router.patch('/me/notifications/read', authMiddleware, markNotificationsRead);

router.get('/getuser', authMiddleware, adminMiddleware, getuser);
router.get('/admin/profile', authMiddleware, adminMiddleware, getAdminProfile);
router.put('/admin/profile', authMiddleware, adminMiddleware, updateAdminProfile);
router.patch('/admin/users/:id/role', authMiddleware, adminMiddleware, setUserRole);

module.exports = router;
