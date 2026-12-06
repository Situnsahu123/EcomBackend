const { query } = require('../db/db');
const { isValidUuid } = require('../utils/uuid');
const Product = require('./productModel');

async function getProductsByUser(userId) {
    if (!isValidUuid(userId)) return [];
    const res = await query(
        `SELECT p.*
         FROM wishlists w
         INNER JOIN products p ON p.id = w.product_id
         WHERE w.user_id = $1
         ORDER BY w.created_at DESC`,
        [userId]
    );
    return res.rows.map(Product.mapProduct);
}

async function toggleProduct(userId, productId) {
    const existing = await query(
        'SELECT id FROM wishlists WHERE user_id = $1 AND product_id = $2 LIMIT 1',
        [userId, productId]
    );

    let added = false;
    if (existing.rows[0]) {
        await query('DELETE FROM wishlists WHERE id = $1', [existing.rows[0].id]);
    } else {
        await query(
            'INSERT INTO wishlists (user_id, product_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
            [userId, productId]
        );
        added = true;
    }

    const products = await getProductsByUser(userId);
    return { added, products };
}

async function removeProduct(userId, productId) {
    await query('DELETE FROM wishlists WHERE user_id = $1 AND product_id = $2', [
        userId,
        productId
    ]);
    return getProductsByUser(userId);
}

module.exports = {
    getProductsByUser,
    toggleProduct,
    removeProduct
};
