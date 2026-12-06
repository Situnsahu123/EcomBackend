const Cart = require('../model/cartModel');
const Product = require('../model/productModel');
const Wishlist = require('../model/wishlistModel');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');

const getWishlist = asyncHandler(async (req, res) => {
    const products = await Wishlist.getProductsByUser(req.user.id);
    return res.status(200).json({
        success: true,
        data: products
    });
});

const toggleWishlist = asyncHandler(async (req, res) => {
    const { productId } = req.body;
    if (!productId) {
        throw new AppError('productId is required', 400, 'VALIDATION_ERROR');
    }

    const product = await Product.findById(productId);
    if (!product) {
        throw new AppError('Product not found', 404, 'NOT_FOUND');
    }

    const { added, products } = await Wishlist.toggleProduct(req.user.id, product.id);
    return res.status(200).json({
        success: true,
        message: added ? 'Saved to wishlist' : 'Removed from wishlist',
        added,
        data: products
    });
});

const moveToCart = asyncHandler(async (req, res) => {
    const { productId } = req.params;
    const product = await Product.findById(productId);
    if (!product || product.stock <= 0) {
        throw new AppError('Product unavailable or out of stock', 400, 'OUT_OF_STOCK');
    }

    const size = product.sizes?.[0] || 'M';
    const color = product.colors?.[0] || 'Obsidian';

    await Cart.addItem(req.user.id, product, { size, color, qty: 1 });
    const remaining = await Wishlist.removeProduct(req.user.id, product.id);

    return res.status(200).json({
        success: true,
        message: 'Moved to bag',
        data: remaining
    });
});

module.exports = {
    getWishlist,
    toggleWishlist,
    moveToCart
};
