const { query } = require('../db/db');
const { isValidUuid } = require('../utils/uuid');

function mapReview(row) {
    if (!row) return null;
    return {
        id: row.id,
        product: row.product_obj || row.product_id,
        user: row.user_obj || row.user_id,
        rating: Number(row.rating),
        title: row.title || '',
        comment: row.comment,
        verifiedPurchase: Boolean(row.verified_purchase),
        status: row.status,
        createdAt: row.created_at,
        updatedAt: row.updated_at
    };
}

async function findByProductApproved(productId) {
    if (!isValidUuid(productId)) return [];
    const res = await query(
        `SELECT r.*,
                jsonb_build_object('id', u.id, 'name', u.name, 'avatar', u.avatar) AS user_obj
         FROM reviews r
         LEFT JOIN users u ON u.id = r.user_id
         WHERE r.product_id = $1 AND r.status = 'approved'
         ORDER BY r.created_at DESC`,
        [productId]
    );
    return res.rows.map(mapReview);
}

async function findRecentWithDetails(limit = 20) {
    const res = await query(
        `SELECT r.*,
                jsonb_build_object('id', p.id, 'name', p.name) AS product_obj,
                jsonb_build_object('id', u.id, 'name', u.name) AS user_obj
         FROM reviews r
         LEFT JOIN products p ON p.id = r.product_id
         LEFT JOIN users u ON u.id = r.user_id
         ORDER BY r.created_at DESC
         LIMIT $1`,
        [limit]
    );
    return res.rows.map(mapReview);
}

async function hasVerifiedPurchase(userId, productId) {
    if (!isValidUuid(userId) || !isValidUuid(productId)) return false;
    const res = await query(
        `SELECT 1
         FROM orders o
         INNER JOIN order_items oi ON oi.order_id = o.id
         WHERE o.user_id = $1
           AND oi.product_id = $2
           AND o.status IN ('Confirmed', 'Processing', 'Shipped', 'Out for Delivery', 'Delivered')
         LIMIT 1`,
        [userId, productId]
    );
    return res.rowCount > 0;
}

async function upsertReview({ productId, userId, rating, title = '', comment, verifiedPurchase = true }) {
    const res = await query(
        `INSERT INTO reviews (product_id, user_id, rating, title, comment, verified_purchase, status)
         VALUES ($1, $2, $3, $4, $5, $6, 'approved')
         ON CONFLICT (product_id, user_id)
         DO UPDATE SET
            rating = EXCLUDED.rating,
            title = EXCLUDED.title,
            comment = EXCLUDED.comment,
            verified_purchase = EXCLUDED.verified_purchase,
            status = 'approved',
            updated_at = NOW()
         RETURNING id`,
        [productId, userId, Number(rating), title.trim(), comment.trim(), Boolean(verifiedPurchase)]
    );

    const joined = await query(
        `SELECT r.*,
                jsonb_build_object('id', u.id, 'name', u.name, 'avatar', u.avatar) AS user_obj
         FROM reviews r
         LEFT JOIN users u ON u.id = r.user_id
         WHERE r.id = $1`,
        [res.rows[0].id]
    );
    return mapReview(joined.rows[0]);
}

async function findById(id) {
    if (!isValidUuid(id)) return null;
    const res = await query('SELECT * FROM reviews WHERE id = $1 LIMIT 1', [id]);
    return mapReview(res.rows[0]);
}

async function deleteById(id) {
    if (!isValidUuid(id)) return null;
    const res = await query('DELETE FROM reviews WHERE id = $1 RETURNING *', [id]);
    return mapReview(res.rows[0]);
}

async function updateStatus(id, status) {
    if (!isValidUuid(id)) return null;
    const res = await query(
        `UPDATE reviews SET status = $1, updated_at = NOW() WHERE id = $2 RETURNING *`,
        [status, id]
    );
    return mapReview(res.rows[0]);
}

async function getApprovedStats(productId) {
    if (!isValidUuid(productId)) return { ratingAverage: 0, ratingCount: 0 };
    const res = await query(
        `SELECT COALESCE(ROUND(AVG(rating)::numeric, 1), 0) AS avg_rating,
                COUNT(*)::int AS count
         FROM reviews
         WHERE product_id = $1 AND status = 'approved'`,
        [productId]
    );
    return {
        ratingAverage: Number(res.rows[0]?.avg_rating || 0),
        ratingCount: Number(res.rows[0]?.count || 0)
    };
}

module.exports = {
    findByProductApproved,
    findRecentWithDetails,
    hasVerifiedPurchase,
    upsertReview,
    findById,
    deleteById,
    updateStatus,
    getApprovedStats
};
