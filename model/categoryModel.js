const { query } = require('../db/db');
const { isValidUuid } = require('../utils/uuid');

function mapCategory(row) {
    if (!row) return null;
    return {
        id: row.id,
        name: row.name,
        slug: row.slug,
        description: row.description || '',
        image: row.image || '',
        imagePublicId: row.image_public_id || '',
        isActive: Boolean(row.is_active),
        createdAt: row.created_at,
        updatedAt: row.updated_at
    };
}

async function findAll({ activeOnly = false } = {}) {
    const sql = activeOnly
        ? 'SELECT * FROM categories WHERE is_active = TRUE ORDER BY name ASC'
        : 'SELECT * FROM categories ORDER BY name ASC';
    const res = await query(sql);
    return res.rows.map(mapCategory);
}

async function findByName(name) {
    const res = await query('SELECT * FROM categories WHERE LOWER(name) = LOWER($1) LIMIT 1', [
        String(name || '').trim()
    ]);
    return mapCategory(res.rows[0]);
}

async function findById(id) {
    if (!isValidUuid(id)) return null;
    const res = await query('SELECT * FROM categories WHERE id = $1 LIMIT 1', [id]);
    return mapCategory(res.rows[0]);
}

async function createCategory({ name, slug, description = '', image = '', imagePublicId = '' }) {
    const resolvedSlug =
        slug ||
        String(name)
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/(^-|-$)/g, '');
    const res = await query(
        `INSERT INTO categories (name, slug, description, image, image_public_id)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING *`,
        [name.trim(), resolvedSlug, description, image, imagePublicId]
    );
    return mapCategory(res.rows[0]);
}

async function count() {
    const res = await query('SELECT COUNT(*)::int AS count FROM categories');
    return res.rows[0]?.count || 0;
}

async function seedMany(items) {
    for (const item of items) {
        await query(
            `INSERT INTO categories (name, slug, description, image)
             VALUES ($1, $2, $3, $4)
             ON CONFLICT (slug) DO NOTHING`,
            [item.name, item.slug, item.description || '', item.image || '']
        );
    }
}

module.exports = {
    findAll,
    findByName,
    findById,
    createCategory,
    count,
    seedMany
};
