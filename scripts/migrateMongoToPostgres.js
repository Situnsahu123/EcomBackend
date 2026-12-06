/**
 * Standalone import script: migrates exported MongoDB JSON collections into PostgreSQL.
 * Keeps original MongoDB untouched. Run only after exporting collections with `mongoexport`:
 *
 *   mongoexport --uri="$MONGO_URI" --collection=users --out=./mongo-export/users.json --jsonArray
 *   node scripts/migrateMongoToPostgres.js --from-dir ./mongo-export
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const { connectDB, closeDB, query, withTransaction } = require('../db/db');
const { runMigrations } = require('../db/migrate');

function readCollection(dir, name) {
    const file = path.join(dir, `${name}.json`);
    if (!fs.existsSync(file)) return [];
    const raw = fs.readFileSync(file, 'utf8').trim();
    if (!raw) return [];
    if (raw.startsWith('[')) return JSON.parse(raw);
    return raw
        .split(/\r?\n/)
        .filter(Boolean)
        .map((line) => JSON.parse(line));
}

function unwrapId(val) {
    if (!val) return null;
    if (typeof val === 'string') return val;
    if (typeof val === 'object' && val.$oid) return String(val.$oid);
    return String(val);
}

function unwrapDate(val) {
    if (!val) return new Date();
    if (typeof val === 'object' && val.$date) return new Date(val.$date);
    return new Date(val);
}

function deterministicUuid(source) {
    const hash = crypto.createHash('sha1').update(String(source)).digest('hex');
    return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-4${hash.slice(13, 16)}-a${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
}

async function run() {
    const dirFlagIdx = process.argv.indexOf('--from-dir');
    const exportDir =
        dirFlagIdx > -1 && process.argv[dirFlagIdx + 1]
            ? path.resolve(process.argv[dirFlagIdx + 1])
            : path.resolve(__dirname, '..', 'mongo-export');

    if (!fs.existsSync(exportDir)) {
        console.error(`Export directory not found: ${exportDir}`);
        console.error('Export MongoDB collections as JSON first using mongoexport, then pass --from-dir <path>.');
        process.exit(1);
    }

    await connectDB();
    await runMigrations();

    const users = readCollection(exportDir, 'users');
    const categories = readCollection(exportDir, 'categories');
    const brands = readCollection(exportDir, 'brands');
    const products = readCollection(exportDir, 'products');
    const coupons = readCollection(exportDir, 'coupons');
    const orders = readCollection(exportDir, 'orders');
    const reviews = readCollection(exportDir, 'reviews');

    const userIdMap = new Map();
    const productIdMap = new Map();

    await withTransaction(async (client) => {
        for (const u of users) {
            const oldId = unwrapId(u._id);
            const newId = deterministicUuid(`user:${oldId || u.email}`);
            userIdMap.set(oldId, newId);

            await query(
                `INSERT INTO users (id, name, age, email, password, phone, avatar, role, status, created_at)
                 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
                 ON CONFLICT (email) DO NOTHING`,
                [
                    newId,
                    u.name || 'Customer',
                    u.age ?? null,
                    String(u.email).toLowerCase().trim(),
                    u.password,
                    u.phone || '',
                    u.avatar || '',
                    u.role || 'user',
                    u.status || 'active',
                    unwrapDate(u.createdAt)
                ],
                client
            );

            for (const addr of u.addresses || []) {
                const addrId = deterministicUuid(`addr:${oldId}:${unwrapId(addr._id) || addr.street}`);
                await query(
                    `INSERT INTO addresses (id, user_id, label, full_name, phone, street, city, state, postal_code, country, is_default)
                     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
                     ON CONFLICT (id) DO NOTHING`,
                    [
                        addrId,
                        newId,
                        addr.label || 'Home',
                        addr.fullName || u.name || 'Customer',
                        addr.phone || u.phone || '0000000000',
                        addr.street || '',
                        addr.city || '',
                        addr.state || '',
                        addr.postalCode || '',
                        addr.country || 'India',
                        Boolean(addr.isDefault)
                    ],
                    client
                );
            }
        }

        for (const c of categories) {
            const newId = deterministicUuid(`cat:${unwrapId(c._id) || c.slug}`);
            await query(
                `INSERT INTO categories (id, name, slug, description, image, is_active)
                 VALUES ($1, $2, $3, $4, $5, $6)
                 ON CONFLICT (slug) DO NOTHING`,
                [newId, c.name, c.slug, c.description || '', c.image || '', c.isActive !== false],
                client
            );
        }

        for (const b of brands) {
            const newId = deterministicUuid(`brand:${unwrapId(b._id) || b.slug}`);
            await query(
                `INSERT INTO brands (id, name, slug, description, logo, is_active)
                 VALUES ($1, $2, $3, $4, $5, $6)
                 ON CONFLICT (slug) DO NOTHING`,
                [newId, b.name, b.slug, b.description || '', b.logo || '', b.isActive !== false],
                client
            );
        }

        for (const p of products) {
            const oldId = unwrapId(p._id);
            const newId = deterministicUuid(`prod:${oldId || p.sku || p.name}`);
            productIdMap.set(oldId, newId);

            await query(
                `INSERT INTO products (
                    id, name, slug, sku, description, image, images, price, original_price,
                    discount_percent, category, brand, company, sizes, colors, stock,
                    hsn_code, gst_rate, tag, featured_flags, status, rating_average, rating_count, popularity_score
                 ) VALUES (
                    $1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9,
                    $10, $11, $12, $13, $14::text[], $15::text[], $16,
                    $17, $18, $19, $20::jsonb, $21, $22, $23, $24
                 ) ON CONFLICT (sku) DO NOTHING`,
                [
                    newId,
                    p.name,
                    p.slug || `${String(p.name).toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
                    p.sku || `AUR-${newId.slice(0, 6).toUpperCase()}`,
                    p.description || '',
                    p.image || '',
                    JSON.stringify(Array.isArray(p.images) ? p.images : p.image ? [p.image] : []),
                    Number(p.price || 0),
                    Number(p.originalPrice || p.price || 0),
                    Number(p.discountPercent || 0),
                    p.category || 'Accessories',
                    p.brand || 'AURA Atelier',
                    p.company || p.brand || 'AURA Atelier',
                    Array.isArray(p.sizes) ? p.sizes : ['S', 'M', 'L'],
                    Array.isArray(p.colors) ? p.colors : ['Obsidian'],
                    Number(p.stock ?? 0),
                    p.hsnCode || '6203',
                    Number(p.gstRate ?? 12),
                    p.tag || 'New Arrival',
                    JSON.stringify(p.featuredFlags || {}),
                    p.status || 'active',
                    Number(p.ratingAverage ?? 4.7),
                    Number(p.ratingCount ?? 0),
                    Number(p.popularityScore ?? 50)
                ],
                client
            );
        }

        for (const cp of coupons) {
            await query(
                `INSERT INTO coupons (code, description, discount_type, discount_value, min_order_amount, max_discount, expires_at, usage_limit, used_count, is_active)
                 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
                 ON CONFLICT (code) DO NOTHING`,
                [
                    String(cp.code).toUpperCase().trim(),
                    cp.description || '',
                    cp.discountType || 'percentage',
                    Number(cp.discountValue || 10),
                    Number(cp.minOrderAmount || 0),
                    Number(cp.maxDiscount || 0),
                    unwrapDate(cp.expiresAt),
                    Number(cp.usageLimit || 100),
                    Number(cp.usedCount || 0),
                    cp.isActive !== false
                ],
                client
            );
        }

        for (const o of orders) {
            const mappedUser = userIdMap.get(unwrapId(o.user));
            if (!mappedUser) continue;
            const orderId = deterministicUuid(`order:${unwrapId(o._id) || o.orderNumber}`);

            await query(
                `INSERT INTO orders (
                    id, order_number, invoice_number, user_id, customer, seller,
                    coupon_code, discount_amount, subtotal, taxable_total,
                    cgst, sgst, igst, gst_amount, tax_type, shipping_fee, grand_total,
                    payment_status, status, status_history, created_at
                 ) VALUES (
                    $1, $2, $3, $4, $5::jsonb, $6::jsonb,
                    $7, $8, $9, $10,
                    $11, $12, $13, $14, $15, $16, $17,
                    $18, $19, $20::jsonb, $21
                 ) ON CONFLICT (order_number) DO NOTHING`,
                [
                    orderId,
                    o.orderNumber,
                    o.invoiceNumber,
                    mappedUser,
                    JSON.stringify(o.customer || {}),
                    JSON.stringify(o.seller || {}),
                    o.couponCode || null,
                    Number(o.discountAmount || 0),
                    Number(o.subtotal || 0),
                    Number(o.taxableTotal || 0),
                    Number(o.cgst || 0),
                    Number(o.sgst || 0),
                    Number(o.igst || 0),
                    Number(o.gstAmount || 0),
                    o.taxType || 'CGST+SGST',
                    Number(o.shippingFee || 0),
                    Number(o.grandTotal || 0),
                    o.paymentStatus || 'Pending',
                    o.status || 'Pending',
                    JSON.stringify(o.statusHistory || []),
                    unwrapDate(o.createdAt)
                ],
                client
            );

            for (const item of o.items || []) {
                const mappedProduct = productIdMap.get(unwrapId(item.product)) || null;
                await query(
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
                     )`,
                    [
                        orderId,
                        mappedProduct,
                        item.sku || '',
                        item.hsnCode || '6203',
                        item.name,
                        item.brand || 'AURA Atelier',
                        item.category || '',
                        item.image || '',
                        item.size || 'M',
                        item.color || 'Obsidian',
                        Number(item.price || 0),
                        Number(item.originalPrice || item.price || 0),
                        Number(item.gstRate || 12),
                        Number(item.qty || 1),
                        Number(item.lineSubtotal || 0),
                        Number(item.lineDiscount || 0),
                        Number(item.taxableAmount || 0),
                        Number(item.cgst || 0),
                        Number(item.sgst || 0),
                        Number(item.igst || 0),
                        Number(item.lineGst || 0),
                        Number(item.lineTotal || 0)
                    ],
                    client
                );
            }
        }

        for (const r of reviews) {
            const mappedUser = userIdMap.get(unwrapId(r.user));
            const mappedProd = productIdMap.get(unwrapId(r.product));
            if (!mappedUser || !mappedProd) continue;

            await query(
                `INSERT INTO reviews (product_id, user_id, rating, title, comment, verified_purchase, status)
                 VALUES ($1, $2, $3, $4, $5, $6, $7)
                 ON CONFLICT (product_id, user_id) DO NOTHING`,
                [
                    mappedProd,
                    mappedUser,
                    Number(r.rating || 5),
                    r.title || '',
                    r.comment || '',
                    Boolean(r.verifiedPurchase),
                    r.status || 'approved'
                ],
                client
            );
        }
    });

    console.log(
        `Migrated ${users.length} users, ${products.length} products, ${orders.length} orders, ${reviews.length} reviews into PostgreSQL.`
    );
    await closeDB();
}

run().catch((err) => {
    console.error('Migration import failed:', err.message);
    process.exit(1);
});
