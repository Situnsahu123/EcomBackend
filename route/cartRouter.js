const express = require('express');
const {
    getCart,
    addToCart,
    updateCartItem,
    removeCartItem,
    clearCart,
    applyCoupon,
    removeCoupon
} = require('../controller/cartController');
const authMiddleware = require('../middleware/auth');

const router = express.Router();

router.get('/cart', authMiddleware, getCart);
router.post('/cart/add', authMiddleware, addToCart);
router.patch('/cart/item/:productId', authMiddleware, updateCartItem);
router.delete('/cart/item/:productId', authMiddleware, removeCartItem);
router.delete('/cart', authMiddleware, clearCart);
router.post('/cart/coupon', authMiddleware, applyCoupon);
router.delete('/cart/coupon', authMiddleware, removeCoupon);

module.exports = router;
