const express = require('express');
const {
    initRazorpayOrder,
    verifyRazorpayPayment,
    simulateTestCheckout,
    handleRazorpayWebhook
} = require('../controller/paymentController');
const authMiddleware = require('../middleware/auth');

const router = express.Router();

router.post('/payments/razorpay/order', authMiddleware, initRazorpayOrder);
router.post('/payments/razorpay/verify', authMiddleware, verifyRazorpayPayment);
router.post('/payments/razorpay/simulate-test', authMiddleware, simulateTestCheckout);
router.post('/payments/razorpay/webhook', handleRazorpayWebhook);

module.exports = router;
