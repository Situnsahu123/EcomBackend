const { query } = require('../db/db');

function mapLog(row) {
    if (!row) return null;
    return {
        id: row.id,
        product: row.product_obj || row.product_id,
        change: Number(row.change),
        previousStock: Number(row.previous_stock),
        newStock: Number(row.new_stock),
        reason: row.reason,
        referenceId: row.reference_id || '',
        updatedBy: row.updated_by_obj || row.updated_by,
        createdAt: row.created_at
    };
}

async function createLog(
    { product, change, previousStock, newStock, reason = 'manual', referenceId = '', updatedBy = null },
    client = null
) {
    const res = await query(
        `INSERT INTO inventory_logs (product_id, change, previous_stock, new_stock, reason, reference_id, updated_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING *`,
        [product, change, previousStock, newStock, reason, referenceId, updatedBy],
        client
    );
    return mapLog(res.rows[0]);
}

async function findRecentWithDetails(limit = 50) {
    const res = await query(
        `SELECT l.*,
                jsonb_build_object(
                    'id', p.id,
                    'name', p.name,
                    'sku', p.sku,
                    'category', p.category,
                    'stock', p.stock
                ) AS product_obj,
                jsonb_build_object(
                    'id', u.id,
                    'name', u.name,
                    'email', u.email
                ) AS updated_by_obj
         FROM inventory_logs l
         LEFT JOIN products p ON p.id = l.product_id
         LEFT JOIN users u ON u.id = l.updated_by
         ORDER BY l.created_at DESC
         LIMIT $1`,
        [limit]
    );
    return res.rows.map(mapLog);
}

module.exports = {
    createLog,
    findRecentWithDetails
};
