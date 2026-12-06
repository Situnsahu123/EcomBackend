const { query } = require('../db/db');
const { isValidUuid } = require('../utils/uuid');

function mapPayment(row) {
    if (!row) return null;
    return {
        id: row.id,
        order: row.order_id,
        user: row.user_id,
        gateway: row.gateway,
        razorpayOrderId: row.razorpay_order_id,
        razorpayPaymentId: row.razorpay_payment_id,
        razorpaySignature: row.razorpay_signature,
        amount: Number(row.amount),
        currency: row.currency,
        status: row.status,
        webhookVerified: Boolean(row.webhook_verified),
        rawPayload: row.raw_payload,
        createdAt: row.created_at,
        updatedAt: row.updated_at
    };
}

async function createPayment(
    {
        order,
        user,
        gateway = 'razorpay',
        razorpayOrderId = null,
        razorpayPaymentId = null,
        razorpaySignature = null,
        amount,
        currency = 'INR',
        status = 'created'
    },
    client = null
) {
    const res = await query(
        `INSERT INTO payments (
            order_id, user_id, gateway, razorpay_order_id,
            razorpay_payment_id, razorpay_signature, amount, currency, status
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         RETURNING *`,
        [
            order,
            user,
            gateway,
            razorpayOrderId,
            razorpayPaymentId,
            razorpaySignature,
            amount,
            currency,
            status
        ],
        client
    );
    return mapPayment(res.rows[0]);
}

async function findByRazorpayOrderId(razorpayOrderId, client = null) {
    const res = await query(
        'SELECT * FROM payments WHERE razorpay_order_id = $1 LIMIT 1',
        [razorpayOrderId],
        client
    );
    return mapPayment(res.rows[0]);
}

async function findCapturedByPaymentId(razorpayPaymentId, client = null) {
    const res = await query(
        `SELECT * FROM payments WHERE razorpay_payment_id = $1 AND status = 'captured' LIMIT 1`,
        [razorpayPaymentId],
        client
    );
    return mapPayment(res.rows[0]);
}

async function updateByRazorpayOrderId(razorpayOrderId, fields = {}, client = null) {
    const sets = [];
    const params = [];
    let idx = 1;

    if (fields.status !== undefined) {
        sets.push(`status = $${idx++}`);
        params.push(fields.status);
    }
    if (fields.razorpayPaymentId !== undefined) {
        sets.push(`razorpay_payment_id = $${idx++}`);
        params.push(fields.razorpayPaymentId);
    }
    if (fields.razorpaySignature !== undefined) {
        sets.push(`razorpay_signature = $${idx++}`);
        params.push(fields.razorpaySignature);
    }
    if (fields.webhookVerified !== undefined) {
        sets.push(`webhook_verified = $${idx++}`);
        params.push(Boolean(fields.webhookVerified));
    }
    if (fields.rawPayload !== undefined) {
        sets.push(`raw_payload = $${idx++}::jsonb`);
        params.push(JSON.stringify(fields.rawPayload));
    }

    if (sets.length === 0) return findByRazorpayOrderId(razorpayOrderId, client);

    sets.push('updated_at = NOW()');
    params.push(razorpayOrderId);

    const res = await query(
        `UPDATE payments SET ${sets.join(', ')} WHERE razorpay_order_id = $${idx} RETURNING *`,
        params,
        client
    );
    return mapPayment(res.rows[0]);
}

async function updateByOrderId(orderId, fields = {}, client = null) {
    if (!isValidUuid(orderId)) return null;
    const res = await query(
        `UPDATE payments SET status = COALESCE($1, status), updated_at = NOW() WHERE order_id = $2 RETURNING *`,
        [fields.status || null, orderId],
        client
    );
    return mapPayment(res.rows[0]);
}

async function findRecentWithDetails(limit = 10) {
    const res = await query(
        `SELECT p.*,
                jsonb_build_object(
                    'id', o.id,
                    'orderNumber', o.order_number,
                    'invoiceNumber', o.invoice_number,
                    'grandTotal', o.grand_total,
                    'status', o.status
                ) AS order_obj,
                jsonb_build_object(
                    'id', u.id,
                    'name', u.name,
                    'email', u.email
                ) AS user_obj
         FROM payments p
         LEFT JOIN orders o ON o.id = p.order_id
         LEFT JOIN users u ON u.id = p.user_id
         ORDER BY p.created_at DESC
         LIMIT $1`,
        [limit]
    );
    return res.rows.map((r) => ({
        ...mapPayment(r),
        order: r.order_obj,
        user: r.user_obj
    }));
}

module.exports = {
    createPayment,
    findByRazorpayOrderId,
    findCapturedByPaymentId,
    updateByRazorpayOrderId,
    updateByOrderId,
    findRecentWithDetails
};
