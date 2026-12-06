const nodemailer = require('nodemailer');
const env = require('../config/env');
const Notification = require('../model/notificationModel');

let transporter = null;
if (env.smtp.host && env.smtp.user && env.smtp.pass) {
    transporter = nodemailer.createTransport({
        host: env.smtp.host,
        port: env.smtp.port,
        secure: env.smtp.port === 465,
        auth: {
            user: env.smtp.user,
            pass: env.smtp.pass
        }
    });
}

async function notifyUser({ userId, to, type, title, subject, message, html }) {
    let emailSent = false;

    if (transporter && to) {
        try {
            await transporter.sendMail({
                from: env.smtp.from,
                to,
                subject: subject || title,
                text: message,
                html: html || `<p>${message}</p>`
            });
            emailSent = true;
        } catch (err) {
            console.error('Email send error:', err.message);
        }
    }

    if (userId) {
        try {
            await Notification.createNotification({
                user: userId,
                type: type || 'system',
                title,
                message,
                emailSent
            });
        } catch (err) {
            console.error('Notification save error:', err.message);
        }
    }

    return { emailSent };
}

module.exports = { notifyUser };
