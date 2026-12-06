const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

function normalizeDbUrl(raw) {
    if (!raw) return '';
    let value = String(raw).trim();
    if (value.startsWith('psql ')) {
        value = value.slice(5).trim();
    }
    if (
        (value.startsWith("'") && value.endsWith("'")) ||
        (value.startsWith('"') && value.endsWith('"'))
    ) {
        value = value.slice(1, -1).trim();
    }
    return value;
}

const env = {
    nodeEnv: process.env.NODE_ENV || 'development',
    port: Number(process.env.PORT) || 5000,
    databaseUrl: normalizeDbUrl(process.env.DATABASE_URL || process.env.DATABASE),
    testDatabaseUrl: normalizeDbUrl(
        process.env.TEST_DATABASE_URL || process.env.DATABASE_URL || process.env.DATABASE
    ),
    jwtSecret: process.env.JWT_SECRET || 'dev_jwt_secret_change_in_production',
    jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
    clientUrl: process.env.CLIENT_URL || 'http://localhost:5173',
    adminEmail: process.env.ADMIN_EMAIL || '',
    cloudinary: {
        cloudName: process.env.CLOUDINARY_CLOUD_NAME || 'md8aj9db',
        apiKey: process.env.CLOUDINARY_API_KEY || process.env.CLOUDINARY_api_key || '',
        apiSecret:
            process.env.CLOUDINARY_API_SECRET || process.env.CLOUDINARY_api_SECRECT || '',
        folder: process.env.CLOUDINARY_FOLDER || 'aura-ecommerce'
    },
    seller: {
        name: process.env.SELLER_NAME || 'Situn Collation Retail Pvt. Ltd.',
        address:
            process.env.SELLER_ADDRESS ||
            '14 Kala Ghoda Design District, Fort, Mumbai, Maharashtra 400001',
        state: process.env.SELLER_STATE || 'Maharashtra',
        gstin: process.env.SELLER_GSTIN || '27AABCA1234F1Z5'
    },
    razorpay: {
        keyId: process.env.RAZORPAY_KEY_ID || '',
        keySecret: process.env.RAZORPAY_KEY_SECRET || '',
        webhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET || ''
    },
    smtp: {
        host: process.env.SMTP_HOST || '',
        port: Number(process.env.SMTP_PORT) || 587,
        user: process.env.SMTP_USER || '',
        pass: process.env.SMTP_PASS || '',
        from: process.env.SMTP_FROM || 'no-reply@aura-atelier.local'
    }
};

module.exports = env;
