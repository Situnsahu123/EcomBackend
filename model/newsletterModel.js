const { query } = require('../db/db');

async function subscribe(email) {
    const normalized = String(email || '').toLowerCase().trim();
    const res = await query(
        `INSERT INTO newsletter_subscribers (email)
         VALUES ($1)
         ON CONFLICT (email) DO NOTHING
         RETURNING *`,
        [normalized]
    );
    return res.rows[0] || { email: normalized };
}

module.exports = {
    subscribe
};
