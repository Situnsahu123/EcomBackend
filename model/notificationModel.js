const { query } = require('../db/db');
const { isValidUuid } = require('../utils/uuid');

function mapNotification(row) {
    if (!row) return null;
    return {
        id: row.id,
        user: row.user_id,
        type: row.type,
        title: row.title,
        message: row.message,
        read: Boolean(row.read),
        emailSent: Boolean(row.email_sent),
        createdAt: row.created_at
    };
}

async function createNotification({ user, type = 'system', title, message, emailSent = false }) {
    if (!isValidUuid(user)) return null;
    const res = await query(
        `INSERT INTO notifications (user_id, type, title, message, email_sent)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING *`,
        [user, type, title, message, Boolean(emailSent)]
    );
    return mapNotification(res.rows[0]);
}

async function findByUser(userId, limit = 20) {
    if (!isValidUuid(userId)) return [];
    const res = await query(
        `SELECT * FROM notifications WHERE user_id = $1 ORDER BY created_at DESC LIMIT $2`,
        [userId, limit]
    );
    return res.rows.map(mapNotification);
}

async function markAllRead(userId) {
    if (!isValidUuid(userId)) return;
    await query(
        `UPDATE notifications SET read = TRUE WHERE user_id = $1 AND read = FALSE`,
        [userId]
    );
}

module.exports = {
    createNotification,
    findByUser,
    markAllRead
};
