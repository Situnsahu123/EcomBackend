const Cart = require('../model/cartModel');
const Product = require('../model/productModel');
const { validateCouponForUser } = require('../services/couponService');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { calculateBill } = require('../utils/billing');

async function formatCartResponse(cart, { userId, state } = {}) {
    const rawItems = cart?.items || [];
    let appliedCoupon = null;
    let couponError = null;

    const rawSubtotal = rawItems.reduce(
        (sum, item) => sum + Number(item.price || 0) * Math.max(1, Number(item.qty) || 1),
        0
    );

    if (cart?.couponCode && rawItems.length > 0) {
        try {
            const result = await validateCouponForUser({
                code: cart.couponCode,
                userId,
                subtotal: rawSubtotal
            });
            appliedCoupon = result.coupon;
        } catch (err) {
            couponError = err.message;
        }
    }

    const bill = calculateBill(rawItems, {
        customerState: state,
        coupon: appliedCoupon
    });

    const items = rawItems.map((item) => ({
        product: String(item.product),
        id: String(item.product),
        sku: item.sku,
        hsnCode: item.hsnCode,
        name: item.name,
        brand: item.brand,
        category: item.category,
        price: item.price,
        originalPrice: item.originalPrice,
        gstRate: item.gstRate,
        image: item.image,
        size: item.size || 'M',
        color: item.color || 'Obsidian',
        qty: item.qty
    }));

    return {
        items,
        couponCode: appliedCoupon ? appliedCoupon.code : null,
        couponError,
        itemCount: bill.itemCount,
        subtotal: bill.subtotal,
        discountAmount: bill.discountAmount,
        taxableTotal: bill.taxableTotal,
        cgst: bill.cgst,
        sgst: bill.sgst,
        igst: bill.igst,
        gstAmount: bill.gstAmount,
        taxType: bill.taxType,
        shippingFee: bill.shippingFee,
        grandTotal: bill.grandTotal
    };
}

const getCart = asyncHandler(async (req, res) => {
    const cart = await Cart.findByUserId(req.user.id, { createIfMissing: true });
    const data = await formatCartResponse(cart, {
        userId: req.user.id,
        state: req.query.state
    });
    return res.status(200).json({ success: true, data });
});

const addToCart = asyncHandler(async (req, res) => {
    const { productId, qty = 1, size, color } = req.body;
    const quantity = Math.max(1, Number(qty) || 1);

    if (!productId) {
        throw new AppError('productId is required', 400, 'VALIDATION_ERROR');
    }

    const product = await Product.findById(productId);
    if (!product || product.status !== 'active') {
        throw new AppError('Product not found or unavailable', 404, 'NOT_FOUND');
    }

    const chosenSize = size || product.sizes?.[0] || 'M';
    const chosenColor = color || product.colors?.[0] || 'Obsidian';

    const existingCart = await Cart.findByUserId(req.user.id, { createIfMissing: true });
    const currentProductQty = (existingCart?.items || [])
        .filter((item) => String(item.product) === product.id)
        .reduce((sum, item) => sum + item.qty, 0);

    if (product.stock < currentProductQty + quantity) {
        throw new AppError(
            `Only ${product.stock} unit(s) left in stock for ${product.name}`,
            400,
            'OUT_OF_STOCK'
        );
    }

    const updatedCart = await Cart.addItem(req.user.id, product, {
        size: chosenSize,
        color: chosenColor,
        qty: quantity
    });

    const data = await formatCartResponse(updatedCart, { userId: req.user.id });
    return res.status(200).json({
        success: true,
        message: 'Item added to cart',
        data
    });
});

const updateCartItem = asyncHandler(async (req, res) => {
    const { productId } = req.params;
    const { qty, size, color, nextSize, nextColor } = req.body;

    const quantity = qty != null ? Number(qty) : null;
    if (quantity != null && quantity > 0) {
        const product = await Product.findById(productId);
        if (product && product.stock < quantity) {
            throw new AppError(
                `Only ${product.stock} unit(s) available in stock`,
                400,
                'OUT_OF_STOCK'
            );
        }
    }

    const result = await Cart.updateItem(req.user.id, productId, {
        size,
        color,
        qty: quantity,
        nextSize,
        nextColor
    });

    if (result.notFoundCart) {
        throw new AppError('Cart not found', 404, 'NOT_FOUND');
    }
    if (result.notFoundItem) {
        throw new AppError('Item not found in cart', 404, 'NOT_FOUND');
    }

    const data = await formatCartResponse(result.cart, { userId: req.user.id });
    return res.status(200).json({ success: true, data });
});

const removeCartItem = asyncHandler(async (req, res) => {
    const { productId } = req.params;
    const { size, color } = req.query;

    const cart = await Cart.removeItem(req.user.id, productId, { size, color });
    const data = await formatCartResponse(cart, { userId: req.user.id });
    return res.status(200).json({ success: true, data });
});

const clearCart = asyncHandler(async (req, res) => {
    const cart = await Cart.clearCart(req.user.id);
    const data = await formatCartResponse(cart, { userId: req.user.id });
    return res.status(200).json({ success: true, data });
});

const applyCoupon = asyncHandler(async (req, res) => {
    const { code } = req.body;
    const cart = await Cart.findByUserId(req.user.id);
    if (!cart || cart.items.length === 0) {
        throw new AppError('Add items to cart before applying a coupon', 400, 'EMPTY_CART');
    }

    const subtotal = cart.items.reduce(
        (sum, item) => sum + item.price * item.qty,
        0
    );

    const { coupon } = await validateCouponForUser({
        code,
        userId: req.user.id,
        subtotal
    });

    const updatedCart = await Cart.setCouponCode(req.user.id, coupon.code);
    const data = await formatCartResponse(updatedCart, { userId: req.user.id });
    return res.status(200).json({
        success: true,
        message: `Coupon ${coupon.code} applied`,
        data
    });
});

const removeCoupon = asyncHandler(async (req, res) => {
    const cart = await Cart.setCouponCode(req.user.id, null);
    const data = await formatCartResponse(cart, { userId: req.user.id });
    return res.status(200).json({ success: true, data });
});

module.exports = {
    getCart,
    addToCart,
    updateCartItem,
    removeCartItem,
    clearCart,
    applyCoupon,
    removeCoupon
};
