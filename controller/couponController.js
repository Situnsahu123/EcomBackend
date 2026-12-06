const Coupon = require('../model/couponModel');
const { validateCouponForUser } = require('../services/couponService');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');

const validateCoupon = asyncHandler(async (req, res) => {
    const { code, subtotal = 0 } = req.body;
    const result = await validateCouponForUser({
        code,
        userId: req.user.id,
        subtotal: Number(subtotal) || 0
    });

    return res.status(200).json({
        success: true,
        data: {
            code: result.coupon.code,
            description: result.coupon.description,
            discountType: result.coupon.discountType,
            discountValue: result.coupon.discountValue,
            discountAmount: result.discountAmount
        }
    });
});

const getPublicCoupons = asyncHandler(async (req, res) => {
    const coupons = await Coupon.findPublicActive();
    return res.status(200).json({ success: true, data: coupons });
});

const getAllCoupons = asyncHandler(async (req, res) => {
    const coupons = await Coupon.findAll();
    return res.status(200).json({ success: true, data: coupons });
});

const createCoupon = asyncHandler(async (req, res) => {
    const {
        code,
        description,
        discountType,
        discountValue,
        minOrderAmount,
        maxDiscount,
        expiresAt,
        usageLimit,
        isActive
    } = req.body;

    if (!code || !discountValue || !expiresAt) {
        throw new AppError('Code, discount value, and expiry date are required', 400, 'VALIDATION_ERROR');
    }

    const coupon = await Coupon.createCoupon({
        code,
        description: description || '',
        discountType: discountType || 'percentage',
        discountValue,
        minOrderAmount,
        maxDiscount,
        expiresAt,
        usageLimit,
        isActive: isActive !== false
    });

    return res.status(201).json({
        success: true,
        message: 'Coupon created',
        data: coupon
    });
});

const toggleCouponStatus = asyncHandler(async (req, res) => {
    const coupon = await Coupon.toggleActive(req.params.id);
    if (!coupon) throw new AppError('Coupon not found', 404, 'NOT_FOUND');
    return res.status(200).json({ success: true, data: coupon });
});

const deleteCoupon = asyncHandler(async (req, res) => {
    const deleted = await Coupon.deleteById(req.params.id);
    if (!deleted) throw new AppError('Coupon not found', 404, 'NOT_FOUND');
    return res.status(200).json({ success: true, message: 'Coupon deleted' });
});

module.exports = {
    validateCoupon,
    getPublicCoupons,
    getAllCoupons,
    createCoupon,
    toggleCouponStatus,
    deleteCoupon
};
