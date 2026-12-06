const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const env = require('./config/env');
const { checkDbHealth } = require('./db/db');
const { isCloudinaryConfigured } = require('./config/cloudinary');
const { errorHandler, notFoundHandler } = require('./middleware/errorHandler');
const { apiLimiter } = require('./middleware/rateLimiter');
const { sanitizeInput } = require('./utils/sanitize');

const adminRouter = require('./route/adminRouter');
const cartRouter = require('./route/cartRouter');
const couponRouter = require('./route/couponRouter');
const orderRouter = require('./route/orderRouter');
const paymentRouter = require('./route/paymentRouter');
const productRouter = require('./route/productRouter');
const userRouter = require('./route/userRouter');
const wishlistRouter = require('./route/wishlistRouter');

function createApp() {
    const app = express();
    app.set('trust proxy', 1);

    app.use(
        helmet({
            crossOriginResourcePolicy: { policy: 'cross-origin' }
        })
    );

    const allowedOrigins = env.clientUrl
        .split(',')
        .map((o) => o.trim())
        .filter(Boolean);

    app.use(
        cors({
            origin(origin, callback) {
                if (!origin || allowedOrigins.includes(origin) || env.nodeEnv !== 'production') {
                    return callback(null, true);
                }
                return callback(new Error('Not allowed by CORS'));
            },
            credentials: true
        })
    );

    app.use(
        express.json({
            limit: '2mb',
            verify(req, res, buf) {
                if (req.originalUrl.includes('/payments/razorpay/webhook')) {
                    req.rawBody = buf.toString('utf8');
                }
            }
        })
    );
    app.use(express.urlencoded({ extended: true }));
    app.use(sanitizeInput);
    app.use(apiLimiter);

    app.get('/', (req, res) => {
        res.status(200).send('app is running');
    });

    app.get('/health', async (req, res) => {
        const dbReady = await checkDbHealth();
        res.status(dbReady ? 200 : 503).json({
            success: dbReady,
            status: dbReady ? 'ok' : 'degraded',
            database: dbReady ? 'connected' : 'disconnected',
            provider: 'postgresql',
            cloudinary: isCloudinaryConfigured() ? 'configured' : 'missing',
            uptime: Math.round(process.uptime()),
            timestamp: new Date().toISOString()
        });
    });

    app.use(userRouter);
    app.use(productRouter);
    app.use(cartRouter);
    app.use(wishlistRouter);
    app.use(couponRouter);
    app.use(orderRouter);
    app.use(paymentRouter);
    app.use(adminRouter);

    app.use(notFoundHandler);
    app.use(errorHandler);

    return app;
}

module.exports = { createApp };
