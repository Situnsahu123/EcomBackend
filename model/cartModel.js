const { query, withTransaction } = require('../db/db');
const { isValidUuid } = require('../utils/uuid');

function mapCartItem(row) {
    return {
        id: row.product_id,
        product: row.product_id,
        sku: row.sku || '',
        hsnCode: row.hsn_code || '6203',
        name: row.name,
        brand: row.brand || 'AURA Atelier',
        category: row.category,
        price: Number(row.price),
        originalPrice: row.original_price != null ? Number(row.original_price) : Number(row.price),
        gstRate: Number(row.gst_rate ?? 12),
        image: row.image || '',
        size: row.size || 'M',
        color: row.color || 'Obsidian',
        qty: Number(row.qty)
    };
}

async function ensureCart(userId, client = null) {
    const existing = await query('SELECT * FROM carts WHERE user_id = $1 LIMIT 1', [userId], client);
    if (existing.rows[0]) return existing.rows[0];
    const created = await query(
        'INSERT INTO carts (user_id) VALUES ($1) ON CONFLICT (user_id) DO UPDATE SET user_id = EXCLUDED.user_id RETURNING *',
        [userId],
        client
    );
    return created.rows[0];
}

async function findByUserId(userId, { createIfMissing = false } = {}, client = null) {
    if (!isValidUuid(userId)) return null;
    const cartRow = createIfMissing
        ? await ensureCart(userId, client)
        : (await query('SELECT * FROM carts WHERE user_id = $1 LIMIT 1', [userId], client)).rows[0];

    if (!cartRow) return null;

    const itemsRes = await query(
        'SELECT * FROM cart_items WHERE cart_id = $1 ORDER BY created_at ASC',
        [cartRow.id],
        client
    );

    return {
        id: cartRow.id,
        user: cartRow.user_id,
        couponCode: cartRow.coupon_code || null,
        items: itemsRes.rows.map(mapCartItem),
        createdAt: cartRow.created_at,
        updatedAt: cartRow.updated_at
    };
}

async function addItem(userId, product, { size, color, qty }) {
    return withTransaction(async (client) => {
        const cartRow = await ensureCart(userId, client);

        await query(
            `INSERT INTO cart_items (
                cart_id, product_id, sku, hsn_code, name, brand, category,
                price, original_price, gst_rate, image, size, color, qty
             ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
             ON CONFLICT (cart_id, product_id, size, color)
             DO UPDATE SET
                qty = cart_items.qty + EXCLUDED.qty,
                price = EXCLUDED.price,
                original_price = EXCLUDED.original_price,
                gst_rate = EXCLUDED.gst_rate,
                image = EXCLUDED.image`,
            [
                cartRow.id,
                product.id,
                product.sku || '',
                product.hsnCode || '6203',
                product.name,
                product.brand || 'AURA Atelier',
                product.category,
                product.price,
                product.originalPrice ?? product.price,
                product.gstRate ?? 12,
                product.image || '',
                size,
                color,
                qty
            ],
            client
        );

        await query('UPDATE carts SET updated_at = NOW() WHERE id = $1', [cartRow.id], client);
        return findByUserId(userId, {}, client);
    });
}

async function updateItem(userId, productId, { size, color, qty, nextSize, nextColor }) {
    return withTransaction(async (client) => {
        const cart = await findByUserId(userId, {}, client);
        if (!cart) return { notFoundCart: true };

        const target = cart.items.find(
            (i) =>
                i.product === productId &&
                (!size || i.size === size) &&
                (!color || i.color === color)
        );
        if (!target) return { notFoundItem: true };

        const nextQty = qty != null ? Number(qty) : target.qty;
        if (nextQty <= 0) {
            await query(
                `DELETE FROM cart_items WHERE cart_id = $1 AND product_id = $2 AND size = $3 AND color = $4`,
                [cart.id, productId, target.size, target.color],
                client
            );
        } else {
            const finalSize = nextSize || target.size;
            const finalColor = nextColor || target.color;
            if (finalSize !== target.size || finalColor !== target.color) {
                const collision = cart.items.find(
                    (i) => i.product === productId && i.size === finalSize && i.color === finalColor
                );
                if (collision) {
                    await query(
                        `UPDATE cart_items SET qty = qty + $1 WHERE cart_id = $2 AND product_id = $3 AND size = $4 AND color = $5`,
                        [nextQty, cart.id, productId, finalSize, finalColor],
                        client
                    );
                    await query(
                        `DELETE FROM cart_items WHERE cart_id = $1 AND product_id = $2 AND size = $3 AND color = $4`,
                        [cart.id, productId, target.size, target.color],
                        client
                    );
                } else {
                    await query(
                        `UPDATE cart_items SET qty = $1, size = $2, color = $3
                         WHERE cart_id = $4 AND product_id = $5 AND size = $6 AND color = $7`,
                        [nextQty, finalSize, finalColor, cart.id, productId, target.size, target.color],
                        client
                    );
                }
            } else {
                await query(
                    `UPDATE cart_items SET qty = $1 WHERE cart_id = $2 AND product_id = $3 AND size = $4 AND color = $5`,
                    [nextQty, cart.id, productId, target.size, target.color],
                    client
                );
            }
        }

        await query('UPDATE carts SET updated_at = NOW() WHERE id = $1', [cart.id], client);
        return { cart: await findByUserId(userId, {}, client) };
    });
}

async function removeItem(userId, productId, { size, color } = {}) {
    return withTransaction(async (client) => {
        const cart = await findByUserId(userId, {}, client);
        if (!cart) return null;

        const clauses = ['cart_id = $1', 'product_id = $2'];
        const params = [cart.id, productId];
        let idx = 3;
        if (size) {
            clauses.push(`size = $${idx++}`);
            params.push(size);
        }
        if (color) {
            clauses.push(`color = $${idx++}`);
            params.push(color);
        }

        await query(`DELETE FROM cart_items WHERE ${clauses.join(' AND ')}`, params, client);
        await query('UPDATE carts SET updated_at = NOW() WHERE id = $1', [cart.id], client);
        return findByUserId(userId, {}, client);
    });
}

async function clearCart(userId, client = null) {
    if (!isValidUuid(userId)) return null;
    const cartRow = (
        await query(
            'UPDATE carts SET coupon_code = NULL, updated_at = NOW() WHERE user_id = $1 RETURNING *',
            [userId],
            client
        )
    ).rows[0];
    if (!cartRow) return null;
    await query('DELETE FROM cart_items WHERE cart_id = $1', [cartRow.id], client);
    return {
        id: cartRow.id,
        user: cartRow.user_id,
        couponCode: null,
        items: [],
        createdAt: cartRow.created_at,
        updatedAt: cartRow.updated_at
    };
}

async function setCouponCode(userId, couponCode) {
    const res = await query(
        `UPDATE carts SET coupon_code = $1, updated_at = NOW() WHERE user_id = $2 RETURNING *`,
        [couponCode ? String(couponCode).toUpperCase().trim() : null, userId]
    );
    if (!res.rows[0]) return null;
    return findByUserId(userId);
}

module.exports = {
    findByUserId,
    addItem,
    updateItem,
    removeItem,
    clearCart,
    setCouponCode
};
