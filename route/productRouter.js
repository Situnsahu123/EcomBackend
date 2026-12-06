const express = require('express');
const {
    uploadProductImage,
    getProducts,
    getSearchSuggestions,
    getProductById,
    createProduct,
    updateProduct,
    deleteProduct,
    getCategoriesAndBrands,
    getCompanies,
    createCategory,
    createBrand,
    deleteBrand
} = require('../controller/productController');
const {
    getProductReviews,
    createOrUpdateReview,
    deleteReview,
    moderateReview
} = require('../controller/reviewController');
const adminMiddleware = require('../middleware/admin');
const authMiddleware = require('../middleware/auth');
const { optionalProductUpload, uploadSingleImage } = require('../middleware/upload');
const { validateProduct, validateReview } = require('../validators');

const router = express.Router();

router.get('/products', getProducts);
router.get('/products/suggestions', getSearchSuggestions);
router.get('/products/taxonomy', getCategoriesAndBrands);
router.get('/products/:id', getProductById);

router.post('/products/upload', authMiddleware, adminMiddleware, uploadSingleImage, uploadProductImage);
router.post(
    '/products',
    authMiddleware,
    adminMiddleware,
    optionalProductUpload,
    validateProduct,
    createProduct
);
router.put(
    '/products/:id',
    authMiddleware,
    adminMiddleware,
    optionalProductUpload,
    updateProduct
);
router.delete('/products/:id', authMiddleware, adminMiddleware, deleteProduct);

router.post(
    '/categories',
    authMiddleware,
    adminMiddleware,
    optionalProductUpload,
    createCategory
);

router.get('/companies', getCompanies);
router.post('/companies', authMiddleware, adminMiddleware, optionalProductUpload, createBrand);
router.delete('/companies/:id', authMiddleware, adminMiddleware, deleteBrand);

router.post('/brands', authMiddleware, adminMiddleware, optionalProductUpload, createBrand);
router.delete('/brands/:id', authMiddleware, adminMiddleware, deleteBrand);

router.get('/products/:id/reviews', getProductReviews);
router.post('/products/:id/reviews', authMiddleware, validateReview, createOrUpdateReview);
router.delete('/reviews/:reviewId', authMiddleware, deleteReview);
router.patch('/admin/reviews/:reviewId', authMiddleware, adminMiddleware, moderateReview);

module.exports = router;
