const Coupon = require('../model/couponModel');
const AppError = require('../utils/AppError');
const { computeCouponDiscount } = require('../utils/billing');

async function validateCouponForUser({ code, userId, subtotal }) {
    if (!code) return null;
    const normalized = String(code).trim().toUpperCase();
    const coupon = await Coupon.findByCode(normalized);

    if (!coupon || !coupon.isActive) {
        throw new AppError('Invalid or inactive coupon code', 400, 'COUPON_INVALID');
    }

    if (coupon.expiresAt && new Date(coupon.expiresAt) < new Date()) {
        throw new AppError('This coupon has expired', 400, 'COUPON_EXPIRED');
    }

    if (coupon.usageLimit && coupon.usedCount >= coupon.usageLimit) {
        throw new AppError('Coupon usage limit reached', 400, 'COUPON_LIMIT');
    }

    if (
        coupon.allowedUsers &&
        coupon.allowedUsers.length > 0 &&
        !coupon.allowedUsers.some((uid) => String(uid) === String(userId))
    ) {
        throw new AppError('This coupon is not assigned to your account', 403, 'COUPON_USER_RESTRICTED');
    }

    if (coupon.minOrderAmount && subtotal < coupon.minOrderAmount) {
        throw new AppError(
            `Minimum order of INR ${coupon.minOrderAmount} required for ${coupon.code}`,
            400,
            'COUPON_MIN_ORDER'
        );
    }

    const discountAmount = computeCouponDiscount(subtotal, coupon);
    return { coupon, discountAmount };
}

module.exports = { validateCouponForUser };
