const { query } = require('../db/db');
const { isValidUuid } = require('../utils/uuid');
const Product = require('./productModel');

function mapAdmin(row, products = []) {
    if (!row) return null;
    return {
        id: row.id,
        user: row.user_id,
        name: row.name,
        email: row.email,
        company: row.company,
        products,
        createdAt: row.created_at,
        updatedAt: row.updated_at
    };
}

async function findByUserId(userId) {
    if (!isValidUuid(userId)) return null;
    const res = await query('SELECT * FROM admins WHERE user_id = $1 LIMIT 1', [userId]);
    if (!res.rows[0]) return null;

    const prodRes = await query(
        `SELECT * FROM products WHERE admin_id = $1 OR admin_id IS NULL ORDER BY created_at DESC`,
        [res.rows[0].id]
    );
    return mapAdmin(res.rows[0], prodRes.rows.map(Product.mapProduct));
}

async function ensureForUser(user, defaultCompany = 'Situn Collation') {
    if (!user || !['admin', 'super_admin'].includes(user.role)) return null;
    const existing = await findByUserId(user.id);
    if (existing) return existing;

    const res = await query(
        `INSERT INTO admins (user_id, name, email, company)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (user_id) DO UPDATE SET name = EXCLUDED.name, email = EXCLUDED.email, updated_at = NOW()
         RETURNING *`,
        [user.id, user.name, user.email.toLowerCase().trim(), defaultCompany]
    );
    return mapAdmin(res.rows[0], []);
}

async function updateByUserId(userId, { company, name } = {}) {
    if (!isValidUuid(userId)) return null;
    const existing = await findByUserId(userId);
    if (!existing) return null;

    const res = await query(
        `UPDATE admins
         SET company = COALESCE($1, company),
             name = COALESCE($2, name),
             updated_at = NOW()
         WHERE user_id = $3
         RETURNING *`,
        [company ? company.trim() : null, name ? name.trim() : null, userId]
    );
    return findByUserId(res.rows[0].user_id);
}

module.exports = {
    findByUserId,
    ensureForUser,
    updateByUserId
};
