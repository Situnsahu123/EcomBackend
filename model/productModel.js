const { query } = require('../db/db');
const { isValidUuid } = require('../utils/uuid');

function mapProduct(row) {
    if (!row) return null;
    const images = Array.isArray(row.images) ? row.images : [];
    const gallery = Array.isArray(row.gallery) ? row.gallery : [];
    const featuredFlags = row.featured_flags || {
        trending: false,
        newArrival: true,
        bestseller: false,
        recommended: false
    };

    return {
        id: row.id,
        name: row.name,
        slug: row.slug,
        sku: row.sku,
        description: row.description || '',
        image: row.image || images[0] || '',
        imagePublicId: row.image_public_id || '',
        images: images.length > 0 ? images : row.image ? [row.image] : [],
        gallery,
        price: Number(row.price),
        originalPrice: row.original_price != null ? Number(row.original_price) : Number(row.price),
        discountPercent: Number(row.discount_percent || 0),
        category: row.category,
        categoryId: row.category_id,
        brand: row.brand,
        company: row.company,
        brandId: row.brand_id,
        adminId: row.admin_id,
        sizes: Array.isArray(row.sizes) ? row.sizes : ['S', 'M', 'L', 'XL'],
        colors: Array.isArray(row.colors) ? row.colors : ['Obsidian', 'Ivory'],
        variants: Array.isArray(row.variants) ? row.variants : [],
        stock: Number(row.stock ?? 0),
        hsnCode: row.hsn_code || '6203',
        gstRate: Number(row.gst_rate ?? 12),
        tag: row.tag || 'New Arrival',
        featuredFlags,
        status: row.status || 'active',
        ratingAverage: Number(row.rating_average ?? 4.7),
        ratingCount: Number(row.rating_count ?? 0),
        popularityScore: Number(row.popularity_score ?? 50),
        createdAt: row.created_at,
        updatedAt: row.updated_at
    };
}

function normalizeProductInput(input, existing = null) {
    const name = input.name !== undefined ? String(input.name).trim() : existing?.name || '';
    const slug =
        input.slug ||
        existing?.slug ||
        `${name
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/(^-|-$)/g, '')}-${Math.random().toString(36).slice(2, 6)}`;

    const sku =
        (input.sku && String(input.sku).trim()) ||
        existing?.sku ||
        `AUR-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;

    const resolvedBrand =
        (input.brand || input.company || existing?.brand || 'AURA Atelier').trim();

    const price = input.price != null ? Number(input.price) : Number(existing?.price ?? 0);
    let originalPrice =
        input.originalPrice != null
            ? Number(input.originalPrice)
            : Number(existing?.originalPrice ?? price);
    if (!Number.isFinite(originalPrice) || originalPrice < price) {
        originalPrice = price;
    }

    const discountPercent =
        originalPrice > price
            ? Math.round(((originalPrice - price) / originalPrice) * 100)
            : 0;

    let image =
        input.image !== undefined
            ? String(input.image || '').trim()
            : existing?.image || '';

    let images = Array.isArray(input.images)
        ? input.images.filter(Boolean)
        : existing?.images || [];

    if (!image && images.length > 0) image = images[0];
    if (images.length === 0 && image) images = [image];

    const gallery = Array.isArray(input.gallery)
        ? input.gallery
        : existing?.gallery || [];

    const imagePublicId =
        input.imagePublicId !== undefined
            ? String(input.imagePublicId || '')
            : existing?.imagePublicId || '';

    return {
        name,
        slug,
        sku,
        description:
            input.description !== undefined
                ? String(input.description || '').trim()
                : existing?.description || '',
        image,
        imagePublicId,
        images,
        gallery,
        price,
        originalPrice,
        discountPercent,
        category: input.category ?? existing?.category,
        categoryId: input.categoryId !== undefined ? input.categoryId : existing?.categoryId || null,
        brand: resolvedBrand,
        company: resolvedBrand,
        brandId: input.brandId !== undefined ? input.brandId : existing?.brandId || null,
        adminId: input.adminId !== undefined ? input.adminId : existing?.adminId || null,
        sizes:
            Array.isArray(input.sizes) && input.sizes.length > 0
                ? input.sizes
                : existing?.sizes || ['S', 'M', 'L', 'XL'],
        colors:
            Array.isArray(input.colors) && input.colors.length > 0
                ? input.colors
                : existing?.colors || ['Obsidian', 'Ivory'],
        variants: Array.isArray(input.variants) ? input.variants : existing?.variants || [],
        stock: input.stock != null ? Math.max(0, Number(input.stock)) : existing?.stock ?? 25,
        hsnCode: (input.hsnCode ?? existing?.hsnCode ?? '6203').trim(),
        gstRate: input.gstRate != null ? Number(input.gstRate) : existing?.gstRate ?? 12,
        tag: (input.tag ?? existing?.tag ?? 'New Arrival').trim(),
        featuredFlags: input.featuredFlags
            ? {
                  trending: Boolean(input.featuredFlags.trending),
                  newArrival: Boolean(input.featuredFlags.newArrival),
                  bestseller: Boolean(input.featuredFlags.bestseller),
                  recommended: Boolean(input.featuredFlags.recommended)
              }
            : existing?.featuredFlags || {
                  trending: false,
                  newArrival: true,
                  bestseller: false,
                  recommended: false
              },
        status: input.status ?? existing?.status ?? 'active',
        ratingAverage:
            input.ratingAverage != null ? Number(input.ratingAverage) : existing?.ratingAverage ?? 4.7,
        ratingCount:
            input.ratingCount != null ? Number(input.ratingCount) : existing?.ratingCount ?? 0,
        popularityScore:
            input.popularityScore != null
                ? Number(input.popularityScore)
                : existing?.popularityScore ?? 50
    };
}

async function findPaginated({
    category,
    brand,
    size,
    color,
    minPrice,
    maxPrice,
    minRating,
    search,
    flag,
    sort = 'newest',
    page = 1,
    limit = 24,
    includeArchived = false
} = {}) {
    const conditions = [];
    const params = [];
    let idx = 1;

    if (!includeArchived) {
        conditions.push(`status = $${idx++}`);
        params.push('active');
    }
    if (category && category !== 'All') {
        conditions.push(`category = $${idx++}`);
        params.push(category);
    }
    if (brand && brand !== 'All') {
        conditions.push(`brand = $${idx++}`);
        params.push(brand);
    }
    if (size) {
        conditions.push(`$${idx++} = ANY(sizes)`);
        params.push(size);
    }
    if (color) {
        conditions.push(`$${idx++} = ANY(colors)`);
        params.push(color);
    }
    if (minPrice != null && minPrice !== '') {
        conditions.push(`price >= $${idx++}`);
        params.push(Number(minPrice));
    }
    if (maxPrice != null && maxPrice !== '') {
        conditions.push(`price <= $${idx++}`);
        params.push(Number(maxPrice));
    }
    if (minRating != null && minRating !== '') {
        conditions.push(`rating_average >= $${idx++}`);
        params.push(Number(minRating));
    }
    if (flag && ['trending', 'newArrival', 'bestseller', 'recommended'].includes(flag)) {
        conditions.push(`(featured_flags ->> $${idx++})::boolean = TRUE`);
        params.push(flag);
    }
    if (search && String(search).trim()) {
        const pattern = `%${String(search).trim()}%`;
        conditions.push(
            `(name ILIKE $${idx} OR brand ILIKE $${idx} OR company ILIKE $${idx} OR category ILIKE $${idx} OR tag ILIKE $${idx} OR sku ILIKE $${idx})`
        );
        params.push(pattern);
        idx++;
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const sortSqlMap = {
        newest: 'created_at DESC',
        price_asc: 'price ASC',
        price_desc: 'price DESC',
        popularity: 'popularity_score DESC, rating_count DESC',
        rating: 'rating_average DESC'
    };
    const orderBy = sortSqlMap[sort] || sortSqlMap.newest;

    const pageNum = Math.max(1, Number(page) || 1);
    const limitNum = Math.min(100, Math.max(1, Number(limit) || 24));
    const offset = (pageNum - 1) * limitNum;

    const countRes = await query(`SELECT COUNT(*)::int AS total FROM products ${whereClause}`, params);
    const total = countRes.rows[0]?.total || 0;

    const dataParams = [...params, limitNum, offset];
    const itemsRes = await query(
        `SELECT * FROM products ${whereClause} ORDER BY ${orderBy} LIMIT $${idx} OFFSET $${idx + 1}`,
        dataParams
    );

    return {
        items: itemsRes.rows.map(mapProduct),
        total,
        page: pageNum,
        limit: limitNum
    };
}

async function findSuggestions(q, limit = 6) {
    const trimmed = String(q || '').trim();
    if (!trimmed) return [];
    const pattern = `%${trimmed}%`;
    const res = await query(
        `SELECT id, name, category, brand, price, image
         FROM products
         WHERE status = 'active'
           AND (name ILIKE $1 OR brand ILIKE $1 OR category ILIKE $1)
         ORDER BY popularity_score DESC
         LIMIT $2`,
        [pattern, limit]
    );
    return res.rows.map((r) => ({
        id: r.id,
        name: r.name,
        category: r.category,
        brand: r.brand,
        price: Number(r.price),
        image: r.image
    }));
}

async function findById(id, client = null) {
    if (!isValidUuid(id)) return null;
    const res = await query('SELECT * FROM products WHERE id = $1 LIMIT 1', [id], client);
    return mapProduct(res.rows[0]);
}

async function findOneActive() {
    const res = await query(
        `SELECT * FROM products WHERE status = 'active' ORDER BY created_at ASC LIMIT 1`
    );
    return mapProduct(res.rows[0]);
}

async function findByIds(ids, client = null) {
    const validIds = [...new Set(ids.map((v) => String(v || '')).filter(isValidUuid))];
    if (validIds.length === 0) return [];
    const res = await query(
        'SELECT * FROM products WHERE id = ANY($1::uuid[])',
        [validIds],
        client
    );
    return res.rows.map(mapProduct);
}

async function findRelated(id, category, limit = 4) {
    if (!isValidUuid(id)) return [];
    const res = await query(
        `SELECT * FROM products
         WHERE id <> $1 AND category = $2 AND status = 'active'
         ORDER BY popularity_score DESC
         LIMIT $3`,
        [id, category, limit]
    );
    return res.rows.map(mapProduct);
}

async function findLowStock(threshold = 5) {
    const res = await query(
        `SELECT id, name, category, stock, price, sku
         FROM products
         WHERE stock <= $1 AND status = 'active'
         ORDER BY stock ASC`,
        [threshold]
    );
    return res.rows.map((r) => ({
        id: r.id,
        name: r.name,
        category: r.category,
        stock: Number(r.stock),
        price: Number(r.price),
        sku: r.sku
    }));
}

async function countActive() {
    const res = await query(`SELECT COUNT(*)::int AS count FROM products WHERE status = 'active'`);
    return res.rows[0]?.count || 0;
}

async function countAll() {
    const res = await query('SELECT COUNT(*)::int AS count FROM products');
    return res.rows[0]?.count || 0;
}

async function createProduct(input, client = null) {
    const p = normalizeProductInput(input);
    const res = await query(
        `INSERT INTO products (
            name, slug, sku, description, image, image_public_id, images, gallery,
            price, original_price, discount_percent, category, category_id,
            brand, company, brand_id, admin_id, sizes, colors, variants,
            stock, hsn_code, gst_rate, tag, featured_flags, status,
            rating_average, rating_count, popularity_score
        ) VALUES (
            $1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb,
            $9, $10, $11, $12, $13,
            $14, $15, $16, $17, $18::text[], $19::text[], $20::jsonb,
            $21, $22, $23, $24, $25::jsonb, $26,
            $27, $28, $29
        ) RETURNING *`,
        [
            p.name,
            p.slug,
            p.sku,
            p.description,
            p.image,
            p.imagePublicId,
            JSON.stringify(p.images),
            JSON.stringify(p.gallery),
            p.price,
            p.originalPrice,
            p.discountPercent,
            p.category,
            p.categoryId,
            p.brand,
            p.company,
            p.brandId,
            p.adminId,
            p.sizes,
            p.colors,
            JSON.stringify(p.variants),
            p.stock,
            p.hsnCode,
            p.gstRate,
            p.tag,
            JSON.stringify(p.featuredFlags),
            p.status,
            p.ratingAverage,
            p.ratingCount,
            p.popularityScore
        ],
        client
    );
    return mapProduct(res.rows[0]);
}

async function updateProduct(id, input, client = null) {
    const existing = await findById(id, client);
    if (!existing) return null;

    const p = normalizeProductInput(input, existing);
    const res = await query(
        `UPDATE products SET
            name = $1, slug = $2, sku = $3, description = $4,
            image = $5, image_public_id = $6, images = $7::jsonb, gallery = $8::jsonb,
            price = $9, original_price = $10, discount_percent = $11,
            category = $12, category_id = $13, brand = $14, company = $15,
            brand_id = $16, sizes = $17::text[], colors = $18::text[],
            variants = $19::jsonb, stock = $20, hsn_code = $21, gst_rate = $22,
            tag = $23, featured_flags = $24::jsonb, status = $25, updated_at = NOW()
         WHERE id = $26
         RETURNING *`,
        [
            p.name,
            p.slug,
            p.sku,
            p.description,
            p.image,
            p.imagePublicId,
            JSON.stringify(p.images),
            JSON.stringify(p.gallery),
            p.price,
            p.originalPrice,
            p.discountPercent,
            p.category,
            p.categoryId,
            p.brand,
            p.company,
            p.brandId,
            p.sizes,
            p.colors,
            JSON.stringify(p.variants),
            p.stock,
            p.hsnCode,
            p.gstRate,
            p.tag,
            JSON.stringify(p.featuredFlags),
            p.status,
            id
        ],
        client
    );
    return mapProduct(res.rows[0]);
}

async function deleteProduct(id, client = null) {
    if (!isValidUuid(id)) return null;
    const res = await query('DELETE FROM products WHERE id = $1 RETURNING *', [id], client);
    return mapProduct(res.rows[0]);
}

async function adjustStock(id, delta, { popularityIncrement = 0 } = {}, client = null) {
    if (!isValidUuid(id)) return null;
    const res = await query(
        `UPDATE products
         SET stock = GREATEST(0, stock + $1),
             popularity_score = popularity_score + $2,
             updated_at = NOW()
         WHERE id = $3
         RETURNING *`,
        [delta, popularityIncrement, id],
        client
    );
    return mapProduct(res.rows[0]);
}

async function updateRating(productId, { ratingAverage, ratingCount }) {
    if (!isValidUuid(productId)) return;
    await query(
        `UPDATE products SET rating_average = $1, rating_count = $2, updated_at = NOW() WHERE id = $3`,
        [ratingAverage, ratingCount, productId]
    );
}

module.exports = {
    mapProduct,
    findPaginated,
    findSuggestions,
    findById,
    findOneActive,
    findByIds,
    findRelated,
    findLowStock,
    countActive,
    countAll,
    createProduct,
    updateProduct,
    deleteProduct,
    adjustStock,
    updateRating
};
