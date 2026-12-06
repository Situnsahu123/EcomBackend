const express = require('express');
const {
    validateCoupon,
    getPublicCoupons,
    getAllCoupons,
    createCoupon,
    toggleCouponStatus,
    deleteCoupon
} = require('../controller/couponController');
const adminMiddleware = require('../middleware/admin');
const authMiddleware = require('../middleware/auth');

const router = express.Router();

router.get('/coupons/public', getPublicCoupons);
router.post('/coupons/validate', authMiddleware, validateCoupon);

router.get('/coupons', authMiddleware, adminMiddleware, getAllCoupons);
router.post('/coupons', authMiddleware, adminMiddleware, createCoupon);
router.patch('/coupons/:id/toggle', authMiddleware, adminMiddleware, toggleCouponStatus);
router.delete('/coupons/:id', authMiddleware, adminMiddleware, deleteCoupon);

module.exports = router;
