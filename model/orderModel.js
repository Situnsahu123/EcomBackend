const { query } = require('../db/db');
const { isValidUuid } = require('../utils/uuid');

function mapOrderItem(row) {
    return {
        id: row.id,
        product: row.product_id,
        sku: row.sku || '',
        hsnCode: row.hsn_code || '6203',
        name: row.name,
        brand: row.brand || 'AURA Atelier',
        category: row.category || '',
        image: row.image || '',
        size: row.size || 'M',
        color: row.color || 'Obsidian',
        price: Number(row.price),
        originalPrice: row.original_price != null ? Number(row.original_price) : Number(row.price),
        gstRate: Number(row.gst_rate ?? 12),
        qty: Number(row.qty),
        lineSubtotal: Number(row.line_subtotal),
        lineDiscount: Number(row.line_discount || 0),
        taxableAmount: Number(row.taxable_amount),
        cgst: Number(row.cgst || 0),
        sgst: Number(row.sgst || 0),
        igst: Number(row.igst || 0),
        lineGst: Number(row.line_gst),
        lineTotal: Number(row.line_total)
    };
}

function mapOrder(row, items = [], { userSummary = null, payment = null } = {}) {
    if (!row) return null;
    return {
        id: row.id,
        orderNumber: row.order_number,
        invoiceNumber: row.invoice_number,
        user: userSummary || row.user_id,
        userId: row.user_id,
        customer: row.customer,
        seller: row.seller,
        items,
        couponCode: row.coupon_code || null,
        discountAmount: Number(row.discount_amount || 0),
        subtotal: Number(row.subtotal),
        taxableTotal: Number(row.taxable_total),
        cgst: Number(row.cgst || 0),
        sgst: Number(row.sgst || 0),
        igst: Number(row.igst || 0),
        gstAmount: Number(row.gst_amount),
        taxType: row.tax_type,
        shippingFee: Number(row.shipping_fee),
        grandTotal: Number(row.grand_total),
        paymentStatus: row.payment_status,
        paymentId: payment || row.payment_id || null,
        status: row.status,
        statusHistory: Array.isArray(row.status_history) ? row.status_history : [],
        cancelReason: row.cancel_reason || '',
        returnReason: row.return_reason || '',
        createdAt: row.created_at,
        updatedAt: row.updated_at
    };
}

async function attachItems(orderRows, client = null) {
    if (!orderRows || orderRows.length === 0) return [];
    const orderIds = orderRows.map((r) => r.id);
    const itemsRes = await query(
        'SELECT * FROM order_items WHERE order_id = ANY($1::uuid[])',
        [orderIds],
        client
    );
    const grouped = new Map();
    for (const r of itemsRes.rows) {
        if (!grouped.has(r.order_id)) grouped.set(r.order_id, []);
        grouped.get(r.order_id).push(mapOrderItem(r));
    }
    return orderRows.map((r) =>
        mapOrder(r, grouped.get(r.id) || [], {
            userSummary: r._user_summary || null
        })
    );
}

async function findRecentDuplicate(userId, grandTotal, withinMs = 15000, client = null) {
    if (!isValidUuid(userId)) return null;
    const cutoff = new Date(Date.now() - withinMs);
    const res = await query(
        `SELECT * FROM orders
         WHERE user_id = $1 AND grand_total = $2 AND created_at >= $3
         ORDER BY created_at DESC LIMIT 1`,
        [userId, grandTotal, cutoff],
        client
    );
    if (!res.rows[0]) return null;
    const [hydrated] = await attachItems([res.rows[0]], client);
    return hydrated;
}

async function createOrder(payload, client = null) {
    const orderRes = await query(
        `INSERT INTO orders (
            order_number, invoice_number, user_id, customer, seller,
            coupon_code, discount_amount, subtotal, taxable_total,
            cgst, sgst, igst, gst_amount, tax_type, shipping_fee, grand_total,
            payment_status, payment_id, status, status_history
         ) VALUES (
            $1, $2, $3, $4::jsonb, $5::jsonb,
            $6, $7, $8, $9,
            $10, $11, $12, $13, $14, $15, $16,
            $17, $18, $19, $20::jsonb
         ) RETURNING *`,
        [
            payload.orderNumber,
            payload.invoiceNumber,
            payload.user,
            JSON.stringify(payload.customer),
            JSON.stringify(payload.seller),
            payload.couponCode || null,
            payload.discountAmount || 0,
            payload.subtotal,
            payload.taxableTotal,
            payload.cgst || 0,
            payload.sgst || 0,
            payload.igst || 0,
            payload.gstAmount,
            payload.taxType,
            payload.shippingFee,
            payload.grandTotal,
            payload.paymentStatus || 'Pending',
            payload.paymentId || null,
            payload.status || 'Pending',
            JSON.stringify(payload.statusHistory || [])
        ],
        client
    );

    const orderRow = orderRes.rows[0];
    const insertedItems = [];

    for (const item of payload.items || []) {
        const itemRes = await query(
            `INSERT INTO order_items (
                order_id, product_id, sku, hsn_code, name, brand, category,
                image, size, color, price, original_price, gst_rate, qty,
                line_subtotal, line_discount, taxable_amount, cgst, sgst, igst,
                line_gst, line_total
             ) VALUES (
                $1, $2, $3, $4, $5, $6, $7,
                $8, $9, $10, $11, $12, $13, $14,
                $15, $16, $17, $18, $19, $20,
                $21, $22
             ) RETURNING *`,
            [
                orderRow.id,
                item.product || null,
                item.sku || '',
                item.hsnCode || '6203',
                item.name,
                item.brand || 'AURA Atelier',
                item.category || '',
                item.image || '',
                item.size || 'M',
                item.color || 'Obsidian',
                item.price,
                item.originalPrice ?? item.price,
                item.gstRate ?? 12,
                item.qty,
                item.lineSubtotal,
                item.lineDiscount || 0,
                item.taxableAmount,
                item.cgst || 0,
                item.sgst || 0,
                item.igst || 0,
                item.lineGst,
                item.lineTotal
            ],
            client
        );
        insertedItems.push(mapOrderItem(itemRes.rows[0]));
    }

    return mapOrder(orderRow, insertedItems);
}

async function findByUser(userId) {
    if (!isValidUuid(userId)) return [];
    const res = await query(
        'SELECT * FROM orders WHERE user_id = $1 ORDER BY created_at DESC',
        [userId]
    );
    return attachItems(res.rows);
}

async function findAllWithUsers() {
    const res = await query(
        `SELECT o.*,
                jsonb_build_object('id', u.id, 'name', u.name, 'email', u.email, 'role', u.role) AS _user_summary
         FROM orders o
         LEFT JOIN users u ON u.id = o.user_id
         ORDER BY o.created_at DESC`
    );
    return attachItems(res.rows);
}

async function findAll() {
    const res = await query('SELECT * FROM orders ORDER BY created_at DESC');
    return attachItems(res.rows);
}

async function findById(id, { includePayment = false } = {}, client = null) {
    if (!isValidUuid(id)) return null;
    const res = await query('SELECT * FROM orders WHERE id = $1 LIMIT 1', [id], client);
    if (!res.rows[0]) return null;
    const [hydrated] = await attachItems([res.rows[0]], client);

    if (includePayment && res.rows[0].payment_id) {
        const payRes = await query(
            'SELECT * FROM payments WHERE id = $1 LIMIT 1',
            [res.rows[0].payment_id],
            client
        );
        if (payRes.rows[0]) {
            hydrated.paymentId = {
                id: payRes.rows[0].id,
                gateway: payRes.rows[0].gateway,
                razorpayOrderId: payRes.rows[0].razorpay_order_id,
                razorpayPaymentId: payRes.rows[0].razorpay_payment_id,
                amount: Number(payRes.rows[0].amount),
                currency: payRes.rows[0].currency,
                status: payRes.rows[0].status,
                createdAt: payRes.rows[0].created_at
            };
        }
    }

    return hydrated;
}

async function updateOrder(id, fields = {}, client = null) {
    if (!isValidUuid(id)) return null;
    const sets = [];
    const params = [];
    let idx = 1;

    if (fields.paymentStatus !== undefined) {
        sets.push(`payment_status = $${idx++}`);
        params.push(fields.paymentStatus);
    }
    if (fields.paymentId !== undefined) {
        sets.push(`payment_id = $${idx++}`);
        params.push(fields.paymentId);
    }
    if (fields.status !== undefined) {
        sets.push(`status = $${idx++}`);
        params.push(fields.status);
    }
    if (fields.statusHistory !== undefined) {
        sets.push(`status_history = $${idx++}::jsonb`);
        params.push(JSON.stringify(fields.statusHistory));
    }
    if (fields.cancelReason !== undefined) {
        sets.push(`cancel_reason = $${idx++}`);
        params.push(fields.cancelReason);
    }
    if (fields.returnReason !== undefined) {
        sets.push(`return_reason = $${idx++}`);
        params.push(fields.returnReason);
    }

    if (sets.length === 0) return findById(id, {}, client);

    sets.push('updated_at = NOW()');
    params.push(id);

    await query(`UPDATE orders SET ${sets.join(', ')} WHERE id = $${idx}`, params, client);
    return findById(id, {}, client);
}

module.exports = {
    findRecentDuplicate,
    createOrder,
    findByUser,
    findAllWithUsers,
    findAll,
    findById,
    updateOrder
};
