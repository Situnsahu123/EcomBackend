const { query } = require('../db/db');
const { isValidUuid } = require('../utils/uuid');

function mapCoupon(row) {
    if (!row) return null;
    return {
        id: row.id,
        code: row.code,
        description: row.description || '',
        discountType: row.discount_type,
        discountValue: Number(row.discount_value),
        minOrderAmount: Number(row.min_order_amount || 0),
        maxDiscount: Number(row.max_discount || 0),
        expiresAt: row.expires_at,
        usageLimit: Number(row.usage_limit || 100),
        usedCount: Number(row.used_count || 0),
        allowedUsers: Array.isArray(row.allowed_users) ? row.allowed_users : [],
        isActive: Boolean(row.is_active),
        createdAt: row.created_at,
        updatedAt: row.updated_at
    };
}

async function findByCode(code) {
    const normalized = String(code || '').trim().toUpperCase();
    const res = await query('SELECT * FROM coupons WHERE code = $1 LIMIT 1', [normalized]);
    return mapCoupon(res.rows[0]);
}

async function findById(id) {
    if (!isValidUuid(id)) return null;
    const res = await query('SELECT * FROM coupons WHERE id = $1 LIMIT 1', [id]);
    return mapCoupon(res.rows[0]);
}

async function findPublicActive() {
    const res = await query(
        `SELECT id, code, description, discount_type, discount_value, min_order_amount, max_discount, expires_at
         FROM coupons
         WHERE is_active = TRUE AND expires_at > NOW()
         ORDER BY created_at DESC`
    );
    return res.rows.map((r) => ({
        id: r.id,
        code: r.code,
        description: r.description || '',
        discountType: r.discount_type,
        discountValue: Number(r.discount_value),
        minOrderAmount: Number(r.min_order_amount || 0),
        maxDiscount: Number(r.max_discount || 0),
        expiresAt: r.expires_at
    }));
}

async function findAll() {
    const res = await query('SELECT * FROM coupons ORDER BY created_at DESC');
    return res.rows.map(mapCoupon);
}

async function createCoupon({
    code,
    description = '',
    discountType = 'percentage',
    discountValue,
    minOrderAmount = 0,
    maxDiscount = 0,
    expiresAt,
    usageLimit = 100,
    isActive = true
}) {
    const res = await query(
        `INSERT INTO coupons (
            code, description, discount_type, discount_value,
            min_order_amount, max_discount, expires_at, usage_limit, is_active
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         RETURNING *`,
        [
            String(code).toUpperCase().trim(),
            description,
            discountType,
            Number(discountValue),
            Number(minOrderAmount) || 0,
            Number(maxDiscount) || 0,
            new Date(expiresAt),
            Number(usageLimit) || 100,
            Boolean(isActive)
        ]
    );
    return mapCoupon(res.rows[0]);
}

async function toggleActive(id) {
    if (!isValidUuid(id)) return null;
    const res = await query(
        `UPDATE coupons SET is_active = NOT is_active, updated_at = NOW() WHERE id = $1 RETURNING *`,
        [id]
    );
    return mapCoupon(res.rows[0]);
}

async function deleteById(id) {
    if (!isValidUuid(id)) return null;
    const res = await query('DELETE FROM coupons WHERE id = $1 RETURNING *', [id]);
    return mapCoupon(res.rows[0]);
}

async function incrementUsedCount(id, client = null) {
    if (!isValidUuid(id)) return null;
    const res = await query(
        `UPDATE coupons SET used_count = used_count + 1, updated_at = NOW() WHERE id = $1 RETURNING *`,
        [id],
        client
    );
    return mapCoupon(res.rows[0]);
}

async function count() {
    const res = await query('SELECT COUNT(*)::int AS count FROM coupons');
    return res.rows[0]?.count || 0;
}

async function seedMany(items) {
    for (const item of items) {
        await query(
            `INSERT INTO coupons (
                code, description, discount_type, discount_value,
                min_order_amount, max_discount, expires_at, usage_limit, is_active
             ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
             ON CONFLICT (code) DO NOTHING`,
            [
                item.code,
                item.description || '',
                item.discountType || 'percentage',
                item.discountValue,
                item.minOrderAmount || 0,
                item.maxDiscount || 0,
                item.expiresAt,
                item.usageLimit || 100,
                item.isActive !== false
            ]
        );
    }
}

module.exports = {
    findByCode,
    findById,
    findPublicActive,
    findAll,
    createCoupon,
    toggleActive,
    deleteById,
    incrementUsedCount,
    count,
    seedMany
};
