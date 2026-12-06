const AppError = require('../utils/AppError');

function notFoundHandler(req, res, next) {
    next(new AppError(`Route not found: ${req.method} ${req.originalUrl}`, 404, 'NOT_FOUND'));
}

function errorHandler(err, req, res, next) {
    if (res.headersSent) return next(err);

    let statusCode = err.statusCode || 500;
    let message = err.message || 'Internal server error';
    let code = err.code || 'INTERNAL_ERROR';

    // PostgreSQL constraint & syntax codes
    if (err.code === '23505') {
        statusCode = 409;
        code = 'DUPLICATE_KEY';
        message = err.detail ? `Duplicate value: ${err.detail}` : 'Duplicate record already exists';
    } else if (err.code === '23503') {
        statusCode = 400;
        code = 'FOREIGN_KEY_VIOLATION';
        message = 'Referenced record does not exist';
    } else if (err.code === '23514' || err.code === '23502') {
        statusCode = 400;
        code = 'VALIDATION_ERROR';
        message = 'Submitted values violate database constraints';
    } else if (err.code === '22P02') {
        statusCode = 400;
        code = 'INVALID_ID';
        message = 'Invalid identifier format';
    } else if (err.name === 'JsonWebTokenError' || err.name === 'TokenExpiredError') {
        statusCode = 401;
        code = 'UNAUTHORIZED';
        message = 'Invalid or expired token';
    }

    if (statusCode >= 500 && process.env.NODE_ENV !== 'test') {
        console.error('[Error]', err);
    }

    return res.status(statusCode).json({
        success: false,
        code,
        message,
        ...(err.details ? { details: err.details } : {})
    });
}

module.exports = {
    notFoundHandler,
    errorHandler
};
