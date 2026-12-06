const AppError = require('../utils/AppError');

function isValidEmail(email) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || '').trim());
}

function isValidPhone(phone) {
    return /^[0-9+\-\s()]{7,16}$/.test(String(phone || '').trim());
}

function validateRegister(req, res, next) {
    const { name, email, password, phone } = req.body;
    if (!name || String(name).trim().length < 2) {
        return next(new AppError('Name must be at least 2 characters', 400, 'VALIDATION_ERROR'));
    }
    if (!isValidEmail(email)) {
        return next(new AppError('Valid email address is required', 400, 'VALIDATION_ERROR'));
    }
    if (!password || String(password).length < 6) {
        return next(new AppError('Password must be at least 6 characters', 400, 'VALIDATION_ERROR'));
    }
    if (phone && !isValidPhone(phone)) {
        return next(new AppError('Invalid phone number format', 400, 'VALIDATION_ERROR'));
    }
    next();
}

function validateAddress(req, res, next) {
    const { fullName, phone, street, city, state, postalCode } = req.body;
    if (!fullName || !street || !city || !state || !postalCode) {
        return next(
            new AppError('Full name, street, city, state, and postal code are required', 400, 'VALIDATION_ERROR')
        );
    }
    if (!isValidPhone(phone)) {
        return next(new AppError('Valid 7-16 digit phone number is required', 400, 'VALIDATION_ERROR'));
    }
    next();
}

function validateProduct(req, res, next) {
    const name = String(req.body.name || '').trim();
    const category = String(req.body.category || '').trim();
    const rawPrice = req.body.price;

    const uploadedPrimary =
        req.file || req.files?.image?.[0] || req.files?.images?.[0] || null;

    const bodyImage = String(
        req.body.image ||
            (Array.isArray(req.body.images) ? req.body.images[0] : '') ||
            ''
    ).trim();

    if (!name || !category || rawPrice === '' || rawPrice == null || (!uploadedPrimary && !bodyImage)) {
        return next(
            new AppError(
                'Product name, category, price, and an uploaded product image are required',
                400,
                'VALIDATION_ERROR'
            )
        );
    }

    const numericPrice = Number(rawPrice);
    if (!Number.isFinite(numericPrice) || numericPrice < 0) {
        return next(
            new AppError(
                'Price must be a valid non-negative number',
                400,
                'VALIDATION_ERROR'
            )
        );
    }

    if (req.body.gstRate != null && req.body.gstRate !== '') {
        const gst = Number(req.body.gstRate);
        if (!Number.isFinite(gst) || gst < 0 || gst > 28) {
            return next(
                new AppError(
                    'GST rate must be between 0% and 28%',
                    400,
                    'VALIDATION_ERROR'
                )
            );
        }
    }
    next();
}

function validateReview(req, res, next) {
    const { rating, comment } = req.body;
    const r = Number(rating);
    if (!Number.isFinite(r) || r < 1 || r > 5) {
        return next(new AppError('Rating must be between 1 and 5', 400, 'VALIDATION_ERROR'));
    }
    if (!comment || String(comment).trim().length < 4) {
        return next(new AppError('Review comment must be at least 4 characters', 400, 'VALIDATION_ERROR'));
    }
    next();
}

module.exports = {
    isValidEmail,
    isValidPhone,
    validateRegister,
    validateAddress,
    validateProduct,
    validateReview
};
