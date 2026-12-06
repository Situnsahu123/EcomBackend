const cloudinaryConfig = require('../config/cloudinary');
const { withTransaction } = require('../db/db');
const Admin = require('../model/adminModel');
const Brand = require('../model/brandModel');
const Category = require('../model/categoryModel');
const InventoryLog = require('../model/inventoryLogModel');
const Product = require('../model/productModel');
const Review = require('../model/reviewModel');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { sanitizeValue } = require('../utils/sanitize');

function parseListField(val, fallback) {
    if (Array.isArray(val)) return val.map((v) => String(v).trim()).filter(Boolean);
    if (typeof val === 'string') {
        const trimmed = val.trim();
        if (!trimmed) return fallback;
        if (trimmed.startsWith('[')) {
            try {
                const parsed = JSON.parse(trimmed);
                if (Array.isArray(parsed)) return parsed.map((v) => String(v).trim()).filter(Boolean);
            } catch {
                // fall through to CSV split
            }
        }
        return trimmed
            .split(',')
            .map((v) => v.trim())
            .filter(Boolean);
    }
    return fallback;
}

function parseJsonField(val, fallback) {
    if (!val) return fallback;
    if (typeof val === 'object') return val;
    if (typeof val === 'string') {
        try {
            return JSON.parse(val);
        } catch {
            return fallback;
        }
    }
    return fallback;
}

function collectUploadedFiles(req) {
    const list = [];
    if (req.file) list.push(req.file);
    if (req.files?.image?.length) list.push(...req.files.image);
    if (req.files?.images?.length) list.push(...req.files.images);
    return list;
}

const uploadProductImage = asyncHandler(async (req, res) => {
    if (!req.file) {
        throw new AppError('Please select an image file to upload', 400, 'VALIDATION_ERROR');
    }

    const result = await cloudinaryConfig.uploadBufferToCloudinary(req.file.buffer, {
        folder: 'products'
    });
    const uploaded = result;

    return res.status(200).json({
        success: true,
        message: 'Image uploaded to Cloudinary',
        data: {
            url: uploaded.secure_url,
            publicId: uploaded.public_id,
            width: uploaded.width,
            height: uploaded.height,
            format: uploaded.format
        }
    });
});

const getProducts = asyncHandler(async (req, res) => {
    const {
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
        includeArchived
    } = req.query;

    const [{ items, total, page: pageNum, limit: limitNum }, categories, brands] = await Promise.all([
        Product.findPaginated({
            category,
            brand,
            size,
            color,
            minPrice,
            maxPrice,
            minRating,
            search,
            flag,
            sort,
            page,
            limit,
            includeArchived: includeArchived === 'true'
        }),
        Category.findAll({ activeOnly: true }),
        Brand.findAll({ activeOnly: true })
    ]);

    return res.status(200).json({
        success: true,
        data: items,
        meta: {
            total,
            page: pageNum,
            limit: limitNum,
            pages: Math.max(1, Math.ceil(total / limitNum)),
            categories,
            brands
        }
    });
});

const getSearchSuggestions = asyncHandler(async (req, res) => {
    const items = await Product.findSuggestions(req.query.q, 6);
    return res.status(200).json({ success: true, data: items });
});

const getProductById = asyncHandler(async (req, res) => {
    const product = await Product.findById(req.params.id);
    if (!product) {
        throw new AppError('Product not found', 404, 'NOT_FOUND');
    }

    const [related, reviews] = await Promise.all([
        Product.findRelated(product.id, product.category, 4),
        Review.findByProductApproved(product.id)
    ]);

    return res.status(200).json({
        success: true,
        data: {
            product,
            related,
            reviews
        }
    });
});

const createProduct = asyncHandler(async (req, res) => {
    const body = sanitizeValue(req.body || {});
    const uploadedFiles = collectUploadedFiles(req);
    const uploadedCloudinaryAssets = [];

    if (uploadedFiles.length > 0) {
        for (const file of uploadedFiles) {
            const result = await cloudinaryConfig.uploadBufferToCloudinary(file.buffer, { folder: 'products' });
            uploadedCloudinaryAssets.push({
                url: result.secure_url,
                publicId: result.public_id
            });
        }
    }

    try {
        const primaryUrl =
            uploadedCloudinaryAssets[0]?.url ||
            body.image ||
            (Array.isArray(body.images) ? body.images[0] : '');
        const primaryPublicId =
            uploadedCloudinaryAssets[0]?.publicId || body.imagePublicId || '';

        const galleryUrls =
            uploadedCloudinaryAssets.length > 0
                ? uploadedCloudinaryAssets.map((a) => a.url)
                : parseListField(body.images, primaryUrl ? [primaryUrl] : []);

        const galleryMeta =
            uploadedCloudinaryAssets.length > 0
                ? uploadedCloudinaryAssets
                : parseJsonField(body.gallery, []);

        const resolvedBrandInput = String(body.brand || body.company || 'AURA Atelier').trim();

        const [catRow, adminRow] = await Promise.all([
            Category.findByName(body.category),
            Admin.findByUserId(req.user.id)
        ]);

        let brandRow = null;
        if (body.brandId) {
            brandRow = await Brand.findById(String(body.brandId));
        }
        if (!brandRow && resolvedBrandInput) {
            brandRow = await Brand.findOrCreateByName(resolvedBrandInput, {
                adminId: adminRow?.id || null
            });
        }
        const resolvedBrand = brandRow?.name || resolvedBrandInput || 'AURA Atelier';

        const product = await withTransaction(async (client) => {
            const created = await Product.createProduct(
                {
                    name: String(body.name || '').trim(),
                    sku: body.sku?.trim() || undefined,
                    brand: resolvedBrand,
                    company: resolvedBrand,
                    category: body.category,
                    categoryId: catRow?.id || null,
                    brandId: brandRow?.id || null,
                    adminId: adminRow?.id || null,
                    tag: body.tag || 'New Arrival',
                    price: Number(body.price),
                    originalPrice:
                        body.originalPrice != null && body.originalPrice !== ''
                            ? Number(body.originalPrice)
                            : Number(body.price),
                    gstRate:
                        body.gstRate != null && body.gstRate !== '' ? Number(body.gstRate) : 12,
                    hsnCode: body.hsnCode || '6203',
                    stock: body.stock != null && body.stock !== '' ? Number(body.stock) : 25,
                    sizes: parseListField(body.sizes, ['S', 'M', 'L', 'XL']),
                    colors: parseListField(body.colors, ['Obsidian', 'Ivory']),
                    image: primaryUrl,
                    imagePublicId: primaryPublicId,
                    images: galleryUrls,
                    gallery: galleryMeta,
                    description: body.description || '',
                    featuredFlags: parseJsonField(body.featuredFlags, { newArrival: true }),
                    status: body.status || 'active'
                },
                client
            );

            await InventoryLog.createLog(
                {
                    product: created.id,
                    change: created.stock,
                    previousStock: 0,
                    newStock: created.stock,
                    reason: 'restock',
                    updatedBy: req.user.id
                },
                client
            );

            return created;
        });

        return res.status(201).json({
            success: true,
            message: 'Product created successfully',
            data: product
        });
    } catch (err) {
        // Rollback newly uploaded Cloudinary assets if PostgreSQL insert fails
        await Promise.all(
            uploadedCloudinaryAssets.map((a) => cloudinaryConfig.deleteFromCloudinary(a.publicId))
        );
        throw err;
    }
});

const updateProduct = asyncHandler(async (req, res) => {
    const { id } = req.params;
    const existing = await Product.findById(id);
    if (!existing) {
        throw new AppError('Product not found', 404, 'NOT_FOUND');
    }

    const body = sanitizeValue(req.body || {});
    const uploadedFiles = collectUploadedFiles(req);
    const newlyUploaded = [];

    if (uploadedFiles.length > 0) {
        for (const file of uploadedFiles) {
            const result = await cloudinaryConfig.uploadBufferToCloudinary(file.buffer, { folder: 'products' });
            newlyUploaded.push({
                url: result.secure_url,
                publicId: result.public_id
            });
        }
    }

    const oldPublicIds = new Set(
        [
            existing.imagePublicId,
            ...(Array.isArray(existing.gallery) ? existing.gallery.map((g) => g?.publicId) : [])
        ].filter(Boolean)
    );

    const prevStock = existing.stock;
    const updates = { ...body };

    if (updates.price != null && updates.price !== '') updates.price = Number(updates.price);
    if (updates.originalPrice != null && updates.originalPrice !== '') {
        updates.originalPrice = Number(updates.originalPrice);
    }
    if (updates.gstRate != null && updates.gstRate !== '') updates.gstRate = Number(updates.gstRate);
    if (updates.stock != null && updates.stock !== '') updates.stock = Number(updates.stock);
    if (updates.brand) updates.company = updates.brand;
    if (updates.company && !updates.brand) updates.brand = updates.company;
    if (updates.brandId || updates.brand) {
        const linkedBrand = updates.brandId
            ? await Brand.findById(String(updates.brandId))
            : await Brand.findOrCreateByName(updates.brand);
        if (linkedBrand) {
            updates.brandId = linkedBrand.id;
            updates.brand = linkedBrand.name;
            updates.company = linkedBrand.name;
        }
    }
    if (updates.sizes !== undefined) {
        updates.sizes = parseListField(updates.sizes, existing.sizes);
    }
    if (updates.colors !== undefined) {
        updates.colors = parseListField(updates.colors, existing.colors);
    }
    if (updates.featuredFlags !== undefined) {
        updates.featuredFlags = parseJsonField(updates.featuredFlags, existing.featuredFlags);
    }

    let imageReplaced = false;
    if (newlyUploaded.length > 0) {
        updates.image = newlyUploaded[0].url;
        updates.imagePublicId = newlyUploaded[0].publicId;
        updates.images = newlyUploaded.map((a) => a.url);
        updates.gallery = newlyUploaded;
        imageReplaced = true;
    } else if (
        updates.imagePublicId !== undefined &&
        updates.imagePublicId !== existing.imagePublicId
    ) {
        imageReplaced = true;
    }

    let updated;
    try {
        updated = await withTransaction(async (client) => {
            const saved = await Product.updateProduct(id, updates, client);
            if (updates.stock != null && updates.stock !== prevStock) {
                await InventoryLog.createLog(
                    {
                        product: saved.id,
                        change: saved.stock - prevStock,
                        previousStock: prevStock,
                        newStock: saved.stock,
                        reason: 'manual',
                        updatedBy: req.user.id
                    },
                    client
                );
            }
            return saved;
        });
    } catch (err) {
        await Promise.all(newlyUploaded.map((a) => cloudinaryConfig.deleteFromCloudinary(a.publicId)));
        throw err;
    }

    // Delete replaced Cloudinary assets only AFTER PostgreSQL commit succeeds
    if (imageReplaced && oldPublicIds.size > 0) {
        const keep = new Set(
            [
                updated.imagePublicId,
                ...(Array.isArray(updated.gallery) ? updated.gallery.map((g) => g?.publicId) : [])
            ].filter(Boolean)
        );
        const toDelete = [...oldPublicIds].filter((pid) => !keep.has(pid));
        await Promise.all(toDelete.map((pid) => cloudinaryConfig.deleteFromCloudinary(pid)));
    }

    return res.status(200).json({
        success: true,
        message: 'Product updated successfully',
        data: updated
    });
});

const deleteProduct = asyncHandler(async (req, res) => {
    const deleted = await Product.deleteProduct(req.params.id);
    if (!deleted) {
        throw new AppError('Product not found', 404, 'NOT_FOUND');
    }

    const publicIds = new Set(
        [
            deleted.imagePublicId,
            ...(Array.isArray(deleted.gallery) ? deleted.gallery.map((g) => g?.publicId) : [])
        ].filter(Boolean)
    );

    if (publicIds.size > 0) {
        await Promise.all([...publicIds].map((pid) => cloudinaryConfig.deleteFromCloudinary(pid)));
    }

    return res.status(200).json({
        success: true,
        message: 'Product deleted successfully'
    });
});

const getCategoriesAndBrands = asyncHandler(async (req, res) => {
    const [categories, brands] = await Promise.all([
        Category.findAll(),
        Brand.findAll({ withCounts: true })
    ]);
    return res.status(200).json({ success: true, data: { categories, brands } });
});

const getCompanies = asyncHandler(async (req, res) => {
    const companies = await Brand.findAll({ withCounts: true });
    return res.status(200).json({ success: true, data: companies });
});

const createCategory = asyncHandler(async (req, res) => {
    const { name, description, image } = req.body;
    if (!name) throw new AppError('Category name is required', 400, 'VALIDATION_ERROR');

    let imageUrl = image || '';
    let imagePublicId = '';
    if (req.file) {
        const uploaded = await cloudinaryConfig.uploadBufferToCloudinary(req.file.buffer, { folder: 'categories' });
        imageUrl = uploaded.secure_url;
        imagePublicId = uploaded.public_id;
    }

    const cat = await Category.createCategory({
        name,
        description,
        image: imageUrl,
        imagePublicId
    });
    return res.status(201).json({ success: true, data: cat });
});

const createBrand = asyncHandler(async (req, res) => {
    const body = sanitizeValue(req.body || {});
    const name = String(body.name || '').trim();
    if (!name) throw new AppError('Company name is required', 400, 'VALIDATION_ERROR');

    const existing = await Brand.findByName(name);
    if (existing) {
        throw new AppError(`Company "${existing.name}" already exists`, 409, 'DUPLICATE_KEY');
    }

    const uploadedFile = collectUploadedFiles(req)[0] || null;
    let logoUrl = body.logo || '';
    let logoPublicId = '';

    if (uploadedFile) {
        const uploaded = await cloudinaryConfig.uploadBufferToCloudinary(uploadedFile.buffer, {
            folder: 'companies'
        });
        logoUrl = uploaded.secure_url;
        logoPublicId = uploaded.public_id;
    }

    try {
        const adminRow = await Admin.findByUserId(req.user.id);
        const brand = await Brand.createBrand({
            name,
            description: body.description || '',
            logo: logoUrl,
            logoPublicId,
            adminId: adminRow?.id || null
        });
        return res.status(201).json({
            success: true,
            message: `Company "${brand.name}" created`,
            data: brand
        });
    } catch (err) {
        if (logoPublicId) {
            await cloudinaryConfig.deleteFromCloudinary(logoPublicId);
        }
        throw err;
    }
});

const deleteBrand = asyncHandler(async (req, res) => {
    const deleted = await Brand.deleteById(req.params.id);
    if (!deleted) {
        throw new AppError('Company not found', 404, 'NOT_FOUND');
    }
    if (deleted.logoPublicId) {
        await cloudinaryConfig.deleteFromCloudinary(deleted.logoPublicId);
    }
    return res.status(200).json({
        success: true,
        message: 'Company removed'
    });
});

module.exports = {
    uploadProductImage,
    getProducts,
    getSearchSuggestions,
    getProductById,
    createProduct,
    updateProduct,
    deleteProduct,
    getCategoriesAndBrands,
    getCompanies,
    createCategory,
    createBrand,
    deleteBrand
};
