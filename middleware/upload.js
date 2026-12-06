const multer = require('multer');
const AppError = require('../utils/AppError');

const ALLOWED_IMAGE_MIME = new Set([
    'image/jpeg',
    'image/jpg',
    'image/png',
    'image/webp',
    'image/avif'
]);

const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

const storage = multer.memoryStorage();

const upload = multer({
    storage,
    limits: {
        fileSize: MAX_FILE_SIZE_BYTES,
        files: 6
    },
    fileFilter(req, file, cb) {
        if (!ALLOWED_IMAGE_MIME.has(file.mimetype)) {
            return cb(
                new AppError(
                    'Only JPG, PNG, WEBP, and AVIF image files are allowed',
                    400,
                    'INVALID_FILE_TYPE'
                )
            );
        }
        return cb(null, true);
    }
});

function wrapMulter(multerMiddleware) {
    return (req, res, next) => {
        multerMiddleware(req, res, (err) => {
            if (!err) return next();
            if (err instanceof AppError) return next(err);
            if (err.code === 'LIMIT_FILE_SIZE') {
                return next(
                    new AppError('Image file size must be 5 MB or smaller', 400, 'FILE_TOO_LARGE')
                );
            }
            return next(new AppError(err.message || 'Image upload failed', 400, 'UPLOAD_ERROR'));
        });
    };
}

const uploadSingleImage = wrapMulter(upload.single('image'));

function optionalProductUpload(req, res, next) {
    const contentType = req.headers['content-type'] || '';
    if (!contentType.includes('multipart/form-data')) {
        return next();
    }
    return wrapMulter(
        upload.fields([
            { name: 'image', maxCount: 1 },
            { name: 'images', maxCount: 5 }
        ])
    )(req, res, next);
}

module.exports = {
    uploadSingleImage,
    optionalProductUpload,
    ALLOWED_IMAGE_MIME,
    MAX_FILE_SIZE_BYTES
};
