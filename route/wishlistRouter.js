const express = require('express');
const {
    getWishlist,
    toggleWishlist,
    moveToCart
} = require('../controller/wishlistController');
const authMiddleware = require('../middleware/auth');

const router = express.Router();

router.get('/wishlist', authMiddleware, getWishlist);
router.post('/wishlist/toggle', authMiddleware, toggleWishlist);
router.post('/wishlist/move-to-cart/:productId', authMiddleware, moveToCart);

module.exports = router;
