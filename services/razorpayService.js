const crypto = require('crypto');
const Razorpay = require('razorpay');
const env = require('../config/env');

function isLiveRazorpayConfigured() {
    return Boolean(env.razorpay.keyId && env.razorpay.keySecret);
}

function getRazorpayClient() {
    if (!isLiveRazorpayConfigured()) return null;
    return new Razorpay({
        key_id: env.razorpay.keyId,
        key_secret: env.razorpay.keySecret
    });
}

function getSigningSecret() {
    if (isLiveRazorpayConfigured()) return env.razorpay.keySecret;
    if (env.nodeEnv === 'production') return '';
    return env.jwtSecret;
}

async function createRazorpayOrder({ amountInInr, receipt, notes = {} }) {
    const amountPaise = Math.round(Number(amountInInr) * 100);
    const client = getRazorpayClient();

    if (client) {
        const order = await client.orders.create({
            amount: amountPaise,
            currency: 'INR',
            receipt,
            notes
        });
        return {
            mode: 'razorpay_test',
            keyId: env.razorpay.keyId,
            razorpayOrderId: order.id,
            amount: order.amount,
            currency: order.currency
        };
    }

    if (env.nodeEnv === 'production') {
        throw new Error('Razorpay credentials are required in production');
    }

    const simulatedOrderId = `order_sim_${crypto.randomBytes(8).toString('hex')}`;
    return {
        mode: 'sandbox_simulation',
        keyId: 'rzp_test_simulation',
        razorpayOrderId: simulatedOrderId,
        amount: amountPaise,
        currency: 'INR'
    };
}

function generateTestSignature(razorpayOrderId, razorpayPaymentId) {
    const secret = getSigningSecret();
    return crypto
        .createHmac('sha256', secret)
        .update(`${razorpayOrderId}|${razorpayPaymentId}`)
        .digest('hex');
}

function verifyPaymentSignature({ razorpayOrderId, razorpayPaymentId, razorpaySignature }) {
    const secret = getSigningSecret();
    if (!secret || !razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
        return false;
    }

    const expected = crypto
        .createHmac('sha256', secret)
        .update(`${razorpayOrderId}|${razorpayPaymentId}`)
        .digest('hex');

    const a = Buffer.from(expected, 'utf8');
    const b = Buffer.from(String(razorpaySignature), 'utf8');
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
}

function verifyWebhookSignature(rawBody, signatureHeader) {
    const secret = env.razorpay.webhookSecret || getSigningSecret();
    if (!secret || !signatureHeader) return false;
    const bodyStr = typeof rawBody === 'string' ? rawBody : JSON.stringify(rawBody || {});
    const expected = crypto
        .createHmac('sha256', secret)
        .update(bodyStr)
        .digest('hex');
    const a = Buffer.from(expected, 'utf8');
    const b = Buffer.from(String(signatureHeader), 'utf8');
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
}

module.exports = {
    isLiveRazorpayConfigured,
    createRazorpayOrder,
    generateTestSignature,
    verifyPaymentSignature,
    verifyWebhookSignature
};
