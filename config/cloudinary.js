const { v2: cloudinary } = require('cloudinary');
const env = require('../config/env');
const AppError = require('../utils/AppError');

function isCloudinaryConfigured() {
    return Boolean(
        env.cloudinary.cloudName && env.cloudinary.apiKey && env.cloudinary.apiSecret
    );
}

cloudinary.config({
    cloud_name: env.cloudinary.cloudName,
    api_key: env.cloudinary.apiKey,
    api_secret: env.cloudinary.apiSecret,
    secure: true
});

function uploadBufferToCloudinary(buffer, { folder = 'products', resourceType = 'image' } = {}) {
    if (!isCloudinaryConfigured()) {
        return Promise.reject(
            new AppError('Cloudinary credentials are not configured on the server', 500, 'CLOUDINARY_NOT_CONFIGURED')
        );
    }

    const targetFolder = `${env.cloudinary.folder}/${folder}`.replace(/\/+/g, '/');

    return new Promise((resolve, reject) => {
        const stream = cloudinary.uploader.upload_stream(
            {
                folder: targetFolder,
                resource_type: resourceType
            },
            (error, result) => {
                if (error) {
                    const httpCode = Number(error.http_code) || 502;
                    if (httpCode === 401 || httpCode === 403) {
                        return reject(
                            new AppError(
                                `Cloudinary upload rejected (${httpCode}): verify API key has asset upload ("create") permission on cloud "${env.cloudinary.cloudName}".`,
                                httpCode,
                                'CLOUDINARY_PERMISSION_ERROR'
                            )
                        );
                    }
                    return reject(
                        new AppError(
                            error.message || 'Cloudinary upload failed',
                            httpCode >= 400 && httpCode < 600 ? httpCode : 502,
                            'CLOUDINARY_UPLOAD_ERROR'
                        )
                    );
                }
                return resolve({
                    secure_url: result.secure_url,
                    public_id: result.public_id,
                    width: result.width,
                    height: result.height,
                    format: result.format
                });
            }
        );

        stream.end(buffer);
    });
}

async function deleteFromCloudinary(publicId) {
    if (!publicId || !isCloudinaryConfigured()) {
        return { skipped: true };
    }
    try {
        const res = await cloudinary.uploader.destroy(publicId, {
            resource_type: 'image',
            invalidate: true
        });
        return res;
    } catch (err) {
        if (process.env.NODE_ENV !== 'test') {
            console.error('[Cloudinary Delete Warning]', err.message);
        }
        return { error: err.message };
    }
}

module.exports = {
    cloudinary,
    isCloudinaryConfigured,
    uploadBufferToCloudinary,
    deleteFromCloudinary
};
