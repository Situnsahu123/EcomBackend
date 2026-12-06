const { query } = require('../db/db');
const { isValidUuid } = require('../utils/uuid');

function mapBrand(row) {
    if (!row) return null;
    return {
        id: row.id,
        name: row.name,
        slug: row.slug,
        description: row.description || '',
        logo: row.logo || '',
        logoPublicId: row.logo_public_id || '',
        adminId: row.admin_id || null,
        isActive: Boolean(row.is_active),
        productCount: row.product_count != null ? Number(row.product_count) : undefined,
        createdAt: row.created_at,
        updatedAt: row.updated_at
    };
}

function toSlug(name) {
    return String(name || '')
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)/g, '');
}

async function findAll({ activeOnly = false, withCounts = false } = {}) {
    if (withCounts) {
        const whereClause = activeOnly ? 'WHERE b.is_active = TRUE' : '';
        const res = await query(
            `SELECT b.*,
                    COUNT(p.id)::int AS product_count
             FROM brands b
             LEFT JOIN products p
               ON (p.brand_id = b.id OR LOWER(p.company) = LOWER(b.name))
             ${whereClause}
             GROUP BY b.id
             ORDER BY b.name ASC`
        );
        return res.rows.map(mapBrand);
    }

    const sql = activeOnly
        ? 'SELECT * FROM brands WHERE is_active = TRUE ORDER BY name ASC'
        : 'SELECT * FROM brands ORDER BY name ASC';
    const res = await query(sql);
    return res.rows.map(mapBrand);
}

async function findById(id) {
    if (!isValidUuid(id)) return null;
    const res = await query('SELECT * FROM brands WHERE id = $1 LIMIT 1', [id]);
    return mapBrand(res.rows[0]);
}

async function findByName(name) {
    const clean = String(name || '').trim();
    if (!clean) return null;
    const res = await query(
        'SELECT * FROM brands WHERE LOWER(name) = LOWER($1) OR slug = $2 LIMIT 1',
        [clean, toSlug(clean)]
    );
    return mapBrand(res.rows[0]);
}

async function createBrand({
    name,
    slug,
    description = '',
    logo = '',
    logoPublicId = '',
    adminId = null
}) {
    const cleanName = String(name || '').trim();
    const resolvedSlug = slug || toSlug(cleanName);
    const res = await query(
        `INSERT INTO brands (name, slug, description, logo, logo_public_id, admin_id)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING *`,
        [cleanName, resolvedSlug, description.trim(), logo, logoPublicId, adminId]
    );
    return mapBrand({ ...res.rows[0], product_count: 0 });
}

async function findOrCreateByName(name, { adminId = null } = {}) {
    const cleanName = String(name || '').trim();
    if (!cleanName) return null;
    const existing = await findByName(cleanName);
    if (existing) return existing;

    const slug = toSlug(cleanName);
    const res = await query(
        `INSERT INTO brands (name, slug, description, admin_id)
         VALUES ($1, $2, '', $3)
         ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name
         RETURNING *`,
        [cleanName, slug, adminId]
    );
    return mapBrand(res.rows[0]);
}

async function deleteById(id) {
    if (!isValidUuid(id)) return null;
    const res = await query('DELETE FROM brands WHERE id = $1 RETURNING *', [id]);
    return mapBrand(res.rows[0]);
}

async function count() {
    const res = await query('SELECT COUNT(*)::int AS count FROM brands');
    return res.rows[0]?.count || 0;
}

async function seedMany(items) {
    for (const item of items) {
        await query(
            `INSERT INTO brands (name, slug, description, logo)
             VALUES ($1, $2, $3, $4)
             ON CONFLICT (slug) DO NOTHING`,
            [item.name, item.slug, item.description || '', item.logo || '']
        );
    }
}

module.exports = {
    findAll,
    findById,
    findByName,
    createBrand,
    findOrCreateByName,
    deleteById,
    count,
    seedMany
};
