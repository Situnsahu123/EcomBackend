const { Pool, types } = require('pg');
const env = require('../config/env');

// Return PostgreSQL NUMERIC / DECIMAL (OID 1700) as JavaScript numbers
types.setTypeParser(1700, (value) => (value === null ? null : parseFloat(value)));

let pool = null;
let testSchema = null;

function prepareNeonConnectionString(rawUrl) {
    if (!rawUrl) {
        throw new Error('DATABASE_URL environment variable is required to connect to Neon PostgreSQL');
    }
    try {
        const parsed = new URL(rawUrl);
        if (
            parsed.searchParams.get('sslmode') === 'require' &&
            !parsed.searchParams.has('uselibpqcompat')
        ) {
            parsed.searchParams.set('sslmode', 'verify-full');
        }
        return parsed.toString();
    } catch {
        return rawUrl;
    }
}

function createNeonPool(rawUrl = env.databaseUrl) {
    const connectionString = prepareNeonConnectionString(rawUrl);
    const created = new Pool({
        connectionString,
        ssl: { rejectUnauthorized: false },
        max: 10,
        idleTimeoutMillis: 30000,
        connectionTimeoutMillis: 15000
    });

    created.on('error', (err) => {
        if (process.env.NODE_ENV !== 'test') {
            console.error('[Neon PostgreSQL Pool Error]', err.message);
        }
    });

    return created;
}

function getPool() {
    if (!pool) {
        pool = createNeonPool(env.databaseUrl);
    }
    return pool;
}

async function query(text, params = [], client = null) {
    if (client) {
        return client.query(text, params);
    }
    if (testSchema) {
        const scoped = await getPool().connect();
        try {
            await scoped.query(`SET search_path TO "${testSchema}", public`);
            return await scoped.query(text, params);
        } finally {
            scoped.release();
        }
    }
    return getPool().query(text, params);
}

async function withTransaction(callback) {
    const client = await getPool().connect();
    try {
        await client.query('BEGIN');
        if (testSchema) {
            await client.query(`SET LOCAL search_path TO "${testSchema}", public`);
        }
        const result = await callback(client);
        await client.query('COMMIT');
        return result;
    } catch (error) {
        await client.query('ROLLBACK');
        throw error;
    } finally {
        client.release();
    }
}

async function connectDB(customUrl, { schema = null } = {}) {
    testSchema = schema && /^[a-z_][a-z0-9_]*$/i.test(schema) && schema !== 'public'
        ? schema
        : null;

    if (customUrl) {
        if (pool) {
            await pool.end().catch(() => {});
        }
        pool = createNeonPool(customUrl);
    } else {
        getPool();
    }

    if (testSchema) {
        await pool.query(`CREATE SCHEMA IF NOT EXISTS "${testSchema}"`);
    } else {
        await pool.query('SELECT 1');
    }
    return pool;
}

async function dropSchemaIfTest(schema) {
    if (!schema || schema === 'public' || !/^[a-z_][a-z0-9_]*$/i.test(schema)) {
        throw new Error('Refusing to drop invalid or public schema');
    }
    await getPool().query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
}

async function checkDbHealth() {
    try {
        await getPool().query('SELECT 1');
        return true;
    } catch {
        return false;
    }
}

async function closeDB() {
    if (pool) {
        const closing = pool;
        pool = null;
        testSchema = null;
        await closing.end();
    }
}

module.exports = {
    getPool,
    query,
    withTransaction,
    connectDB,
    dropSchemaIfTest,
    checkDbHealth,
    closeDB
};
