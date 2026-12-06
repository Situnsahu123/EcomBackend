const Product = require('../model/productModel');
const Review = require('../model/reviewModel');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');

async function recalculateProductRating(productId) {
    const { ratingAverage, ratingCount } = await Review.getApprovedStats(productId);
    await Product.updateRating(productId, { ratingAverage, ratingCount });
}

const getProductReviews = asyncHandler(async (req, res) => {
    const reviews = await Review.findByProductApproved(req.params.id);
    return res.status(200).json({ success: true, data: reviews });
});

const createOrUpdateReview = asyncHandler(async (req, res) => {
    const productId = req.params.id;
    const { rating, title, comment } = req.body;

    const product = await Product.findById(productId);
    if (!product) throw new AppError('Product not found', 404, 'NOT_FOUND');

    const purchased = await Review.hasVerifiedPurchase(req.user.id, product.id);
    if (!purchased) {
        throw new AppError(
            'Only verified buyers who purchased this product can submit a review',
            403,
            'VERIFIED_PURCHASE_REQUIRED'
        );
    }

    const review = await Review.upsertReview({
        productId: product.id,
        userId: req.user.id,
        rating,
        title: title || '',
        comment,
        verifiedPurchase: true
    });

    await recalculateProductRating(product.id);

    return res.status(201).json({
        success: true,
        message: 'Review saved',
        data: review
    });
});

const deleteReview = asyncHandler(async (req, res) => {
    const review = await Review.findById(req.params.reviewId);
    if (!review) throw new AppError('Review not found', 404, 'NOT_FOUND');

    const isAdmin = ['admin', 'super_admin'].includes(req.user.role);
    if (String(review.user) !== req.user.id && !isAdmin) {
        throw new AppError('Access denied', 403, 'FORBIDDEN');
    }

    await Review.deleteById(review.id);
    await recalculateProductRating(review.product);

    return res.status(200).json({ success: true, message: 'Review deleted' });
});

const moderateReview = asyncHandler(async (req, res) => {
    const { status } = req.body;
    if (!['approved', 'hidden'].includes(status)) {
        throw new AppError('Status must be approved or hidden', 400, 'VALIDATION_ERROR');
    }

    const review = await Review.updateStatus(req.params.reviewId, status);
    if (!review) throw new AppError('Review not found', 404, 'NOT_FOUND');

    await recalculateProductRating(review.product);
    return res.status(200).json({ success: true, data: review });
});

module.exports = {
    getProductReviews,
    createOrUpdateReview,
    deleteReview,
    moderateReview
};
