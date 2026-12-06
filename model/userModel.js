const { query, withTransaction } = require('../db/db');
const { isValidUuid } = require('../utils/uuid');

function mapAddress(row) {
    if (!row) return null;
    return {
        id: row.id,
        label: row.label,
        fullName: row.full_name,
        phone: row.phone,
        street: row.street,
        city: row.city,
        state: row.state,
        postalCode: row.postal_code,
        country: row.country,
        isDefault: Boolean(row.is_default),
        createdAt: row.created_at,
        updatedAt: row.updated_at
    };
}

function mapUser(row, addresses = []) {
    if (!row) return null;
    return {
        id: row.id,
        name: row.name,
        age: row.age,
        email: row.email,
        password: row.password,
        phone: row.phone || '',
        avatar: row.avatar || '',
        role: row.role,
        status: row.status,
        addresses: addresses.map(mapAddress),
        resetPasswordTokenHash: row.reset_password_token_hash,
        resetPasswordExpires: row.reset_password_expires,
        createdAt: row.created_at,
        updatedAt: row.updated_at
    };
}

function toPublicUser(user) {
    if (!user) return null;
    return {
        id: user.id,
        name: user.name,
        age: user.age,
        email: user.email,
        phone: user.phone || '',
        avatar: user.avatar || '',
        role: user.role,
        status: user.status,
        addresses: user.addresses || [],
        createdAt: user.createdAt,
        updatedAt: user.updatedAt
    };
}

async function getAddresses(userId, client = null) {
    if (!isValidUuid(userId)) return [];
    const res = await query(
        `SELECT * FROM addresses WHERE user_id = $1 ORDER BY is_default DESC, created_at ASC`,
        [userId],
        client
    );
    return res.rows;
}

async function findByEmail(email, { includeAddresses = true } = {}) {
    const normalized = String(email || '').toLowerCase().trim();
    const res = await query('SELECT * FROM users WHERE email = $1 LIMIT 1', [normalized]);
    if (!res.rows[0]) return null;
    const addresses = includeAddresses ? await getAddresses(res.rows[0].id) : [];
    return mapUser(res.rows[0], addresses);
}

async function findById(id, { includeAddresses = true } = {}) {
    if (!isValidUuid(id)) return null;
    const res = await query('SELECT * FROM users WHERE id = $1 LIMIT 1', [id]);
    if (!res.rows[0]) return null;
    const addresses = includeAddresses ? await getAddresses(res.rows[0].id) : [];
    return mapUser(res.rows[0], addresses);
}

async function createUser({ name, age = null, email, password, phone = '', role = 'user' }) {
    const normalized = String(email || '').toLowerCase().trim();
    const res = await query(
        `INSERT INTO users (name, age, email, password, phone, role)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING *`,
        [name.trim(), age ?? null, normalized, password, phone || '', role]
    );
    return mapUser(res.rows[0], []);
}

async function updateProfile(id, { name, phone, avatar }) {
    if (!isValidUuid(id)) return null;
    const fields = [];
    const values = [];
    let idx = 1;

    if (name !== undefined) {
        fields.push(`name = $${idx++}`);
        values.push(name);
    }
    if (phone !== undefined) {
        fields.push(`phone = $${idx++}`);
        values.push(phone);
    }
    if (avatar !== undefined) {
        fields.push(`avatar = $${idx++}`);
        values.push(avatar);
    }

    if (fields.length === 0) {
        const existing = await findById(id);
        return toPublicUser(existing);
    }

    fields.push(`updated_at = NOW()`);
    values.push(id);

    const res = await query(
        `UPDATE users SET ${fields.join(', ')} WHERE id = $${idx} RETURNING *`,
        values
    );
    if (!res.rows[0]) return null;
    const addresses = await getAddresses(id);
    return toPublicUser(mapUser(res.rows[0], addresses));
}

async function updatePassword(id, hashedPassword) {
    if (!isValidUuid(id)) return null;
    await query(
        `UPDATE users
         SET password = $1, reset_password_token_hash = NULL, reset_password_expires = NULL, updated_at = NOW()
         WHERE id = $2`,
        [hashedPassword, id]
    );
    return true;
}

async function setResetToken(id, tokenHash, expiresAt) {
    if (!isValidUuid(id)) return;
    await query(
        `UPDATE users
         SET reset_password_token_hash = $1, reset_password_expires = $2, updated_at = NOW()
         WHERE id = $3`,
        [tokenHash, expiresAt, id]
    );
}

async function findByValidResetToken(tokenHash) {
    const res = await query(
        `SELECT * FROM users
         WHERE reset_password_token_hash = $1
           AND reset_password_expires > NOW()
         LIMIT 1`,
        [tokenHash]
    );
    return res.rows[0] ? mapUser(res.rows[0], []) : null;
}

async function setRole(id, role) {
    if (!isValidUuid(id)) return null;
    const res = await query(
        `UPDATE users SET role = $1, updated_at = NOW() WHERE id = $2 RETURNING *`,
        [role, id]
    );
    return res.rows[0] ? toPublicUser(mapUser(res.rows[0], [])) : null;
}

async function setRoleByEmail(email, role) {
    const normalized = String(email || '').toLowerCase().trim();
    const res = await query(
        `UPDATE users SET role = $1, updated_at = NOW() WHERE email = $2 RETURNING *`,
        [role, normalized]
    );
    return res.rows[0] ? mapUser(res.rows[0], []) : null;
}

async function setStatus(id, status) {
    if (!isValidUuid(id)) return null;
    const res = await query(
        `UPDATE users SET status = $1, updated_at = NOW() WHERE id = $2 RETURNING *`,
        [status, id]
    );
    return res.rows[0] ? toPublicUser(mapUser(res.rows[0], [])) : null;
}

async function findAllPublic() {
    const res = await query(
        `SELECT id, name, age, email, phone, avatar, role, status, created_at, updated_at
         FROM users
         ORDER BY created_at DESC`
    );
    return res.rows.map((r) => toPublicUser(mapUser(r, [])));
}

async function countCustomers() {
    const res = await query(`SELECT COUNT(*)::int AS count FROM users WHERE role = 'user'`);
    return res.rows[0]?.count || 0;
}

async function addAddress(userId, payload) {
    return withTransaction(async (client) => {
        const existing = await getAddresses(userId, client);
        const shouldBeDefault = Boolean(payload.isDefault) || existing.length === 0;

        if (shouldBeDefault) {
            await query(
                `UPDATE addresses SET is_default = FALSE, updated_at = NOW() WHERE user_id = $1`,
                [userId],
                client
            );
        }

        await query(
            `INSERT INTO addresses (
                user_id, label, full_name, phone, street, city, state, postal_code, country, is_default
             ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
            [
                userId,
                payload.label || 'Home',
                payload.fullName,
                payload.phone,
                payload.street,
                payload.city,
                payload.state,
                payload.postalCode,
                payload.country || 'India',
                shouldBeDefault
            ],
            client
        );

        const updated = await getAddresses(userId, client);
        return updated.map(mapAddress);
    });
}

async function updateAddress(userId, addressId, payload) {
    if (!isValidUuid(addressId)) return null;
    return withTransaction(async (client) => {
        const check = await query(
            `SELECT * FROM addresses WHERE id = $1 AND user_id = $2 LIMIT 1`,
            [addressId, userId],
            client
        );
        if (!check.rows[0]) return null;

        if (payload.isDefault) {
            await query(
                `UPDATE addresses SET is_default = FALSE, updated_at = NOW() WHERE user_id = $1`,
                [userId],
                client
            );
        }

        const current = check.rows[0];
        await query(
            `UPDATE addresses
             SET label = $1, full_name = $2, phone = $3, street = $4, city = $5,
                 state = $6, postal_code = $7, country = $8, is_default = $9, updated_at = NOW()
             WHERE id = $10 AND user_id = $11`,
            [
                payload.label ?? current.label,
                payload.fullName ?? current.full_name,
                payload.phone ?? current.phone,
                payload.street ?? current.street,
                payload.city ?? current.city,
                payload.state ?? current.state,
                payload.postalCode ?? current.postal_code,
                payload.country ?? current.country,
                payload.isDefault !== undefined ? Boolean(payload.isDefault) : current.is_default,
                addressId,
                userId
            ],
            client
        );

        const updated = await getAddresses(userId, client);
        return updated.map(mapAddress);
    });
}

async function deleteAddress(userId, addressId) {
    if (!isValidUuid(addressId)) return null;
    return withTransaction(async (client) => {
        const deleted = await query(
            `DELETE FROM addresses WHERE id = $1 AND user_id = $2 RETURNING *`,
            [addressId, userId],
            client
        );
        if (!deleted.rows[0]) return null;

        const remaining = await getAddresses(userId, client);
        if (deleted.rows[0].is_default && remaining.length > 0) {
            await query(
                `UPDATE addresses SET is_default = TRUE, updated_at = NOW() WHERE id = $1`,
                [remaining[0].id],
                client
            );
            remaining[0].is_default = true;
        }

        return remaining.map(mapAddress);
    });
}

module.exports = {
    toPublicUser,
    findByEmail,
    findById,
    createUser,
    updateProfile,
    updatePassword,
    setResetToken,
    findByValidResetToken,
    setRole,
    setRoleByEmail,
    setStatus,
    findAllPublic,
    countCustomers,
    getAddresses,
    addAddress,
    updateAddress,
    deleteAddress
};
