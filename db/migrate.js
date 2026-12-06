const fs = require('fs');
const path = require('path');
const { connectDB, closeDB, query } = require('./db');

const MIGRATIONS_DIR = path.join(__dirname, '..', 'migrations');

async function runMigrations({ client = null } = {}) {
    await query(
        `CREATE TABLE IF NOT EXISTS schema_migrations (
            id SERIAL PRIMARY KEY,
            filename VARCHAR(255) UNIQUE NOT NULL,
            applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )`,
        [],
        client
    );

    const files = fs
        .readdirSync(MIGRATIONS_DIR)
        .filter((f) => f.endsWith('.sql'))
        .sort();

    const appliedRes = await query(
        'SELECT filename FROM schema_migrations',
        [],
        client
    );
    const applied = new Set(appliedRes.rows.map((r) => r.filename));

    const executed = [];
    for (const file of files) {
        if (applied.has(file)) continue;
        const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8');
        await query(sql, [], client);
        await query(
            'INSERT INTO schema_migrations (filename) VALUES ($1) ON CONFLICT (filename) DO NOTHING',
            [file],
            client
        );
        executed.push(file);
    }

    return executed;
}

if (require.main === module) {
    (async () => {
        try {
            await connectDB();
            const ran = await runMigrations();
            console.log(
                ran.length
                    ? `Applied PostgreSQL migrations: ${ran.join(', ')}`
                    : 'All PostgreSQL migrations already applied'
            );
            await closeDB();
        } catch (err) {
            console.error('Migration failed:', err.message);
            process.exit(1);
        }
    })();
}

module.exports = { runMigrations };
