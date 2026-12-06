const Admin = require('../model/adminModel');
const Brand = require('../model/brandModel');
const Category = require('../model/categoryModel');
const Coupon = require('../model/couponModel');
const Product = require('../model/productModel');
const User = require('../model/userModel');
const env = require('../config/env');
const { connectDB, closeDB } = require('./db');
const { runMigrations } = require('./migrate');

const DEFAULT_CATEGORIES = [
    {
        name: 'Women',
        slug: 'women',
        description: 'Tailored coats, fluid silhouettes, and studio essentials.',
        image: 'https://images.unsplash.com/photo-1483985988355-763728e1935b?auto=format&fit=crop&w=1000&q=85'
    },
    {
        name: 'Men',
        slug: 'men',
        description: 'Structured outerwear, minimal knitwear, and city layers.',
        image: 'https://images.unsplash.com/photo-1507680434567-5739c80be1ac?auto=format&fit=crop&w=1000&q=85'
    },
    {
        name: 'Kids',
        slug: 'kids',
        description: 'Breathable organic cotton staples crafted for daily play.',
        image: 'https://images.unsplash.com/photo-1509631179647-0177331693ae?auto=format&fit=crop&w=1000&q=85'
    },
    {
        name: 'Footwear',
        slug: 'footwear',
        description: 'Lightweight knitted runners and architectural leather sneakers.',
        image: 'https://images.unsplash.com/photo-1542291026-7eec264c27ff?auto=format&fit=crop&w=1000&q=85'
    },
    {
        name: 'Accessories',
        slug: 'accessories',
        description: 'Minimalist timepieces, studio headphones, and carryalls.',
        image: 'https://images.unsplash.com/photo-1523275335684-37898b6baf30?auto=format&fit=crop&w=1000&q=85'
    }
];

const DEFAULT_BRANDS = [
    { name: 'AURA Atelier', slug: 'aura-atelier', description: 'Tailored modern ready-to-wear.' },
    { name: 'AURA Menswear', slug: 'aura-menswear', description: 'Crisp urban outerwear.' },
    { name: 'AURA Footwear', slug: 'aura-footwear', description: 'Performance knit & leather.' },
    { name: 'AURA Kids', slug: 'aura-kids', description: 'Soft organic essentials.' },
    { name: 'AURA Objects', slug: 'aura-objects', description: 'Design-led accessories.' }
];

const DEFAULT_PRODUCTS = [
    {
        name: 'Monochrome Utility Jacket',
        sku: 'AUR-M-101',
        brand: 'AURA Menswear',
        company: 'AURA Menswear',
        category: 'Men',
        tag: 'Bestseller',
        price: 3499,
        originalPrice: 4499,
        gstRate: 12,
        hsnCode: '6201',
        stock: 22,
        sizes: ['S', 'M', 'L', 'XL'],
        colors: ['Obsidian', 'Slate', 'Olive'],
        image: 'https://images.unsplash.com/photo-1552374196-1ab2a1c593e8?auto=format&fit=crop&w=1000&q=85',
        images: [
            'https://images.unsplash.com/photo-1552374196-1ab2a1c593e8?auto=format&fit=crop&w=1000&q=85',
            'https://images.unsplash.com/photo-1507680434567-5739c80be1ac?auto=format&fit=crop&w=1000&q=85'
        ],
        description: 'Structured cotton-twill utility overshirt cut with concealed placket and dual chest pockets.',
        featuredFlags: { trending: true, newArrival: false, bestseller: true, recommended: true },
        ratingAverage: 4.8,
        ratingCount: 24,
        popularityScore: 95
    },
    {
        name: 'Structured Trench Coat',
        sku: 'AUR-M-102',
        brand: 'AURA Menswear',
        company: 'AURA Menswear',
        category: 'Men',
        tag: 'New Arrival',
        price: 5899,
        originalPrice: 6999,
        gstRate: 12,
        hsnCode: '6201',
        stock: 14,
        sizes: ['M', 'L', 'XL'],
        colors: ['Camel', 'Charcoal'],
        image: 'https://images.unsplash.com/photo-1507680434567-5739c80be1ac?auto=format&fit=crop&w=1000&q=85',
        images: [
            'https://images.unsplash.com/photo-1507680434567-5739c80be1ac?auto=format&fit=crop&w=1000&q=85',
            'https://images.unsplash.com/photo-1552374196-1ab2a1c593e8?auto=format&fit=crop&w=1000&q=85'
        ],
        description: 'Water-repellent longline gabardine trench tailored for effortless layering across seasons.',
        featuredFlags: { trending: true, newArrival: true, bestseller: false, recommended: true },
        ratingAverage: 4.9,
        ratingCount: 18,
        popularityScore: 88
    },
    {
        name: 'Oversized Wool Overcoat',
        sku: 'AUR-W-201',
        brand: 'AURA Atelier',
        company: 'AURA Atelier',
        category: 'Women',
        tag: 'Runway Edit',
        price: 6499,
        originalPrice: 7999,
        gstRate: 12,
        hsnCode: '6202',
        stock: 16,
        sizes: ['XS', 'S', 'M', 'L'],
        colors: ['Stone', 'Oatmeal', 'Obsidian'],
        image: 'https://images.unsplash.com/photo-1539109136881-3be0616acf4b?auto=format&fit=crop&w=1000&q=85',
        images: [
            'https://images.unsplash.com/photo-1539109136881-3be0616acf4b?auto=format&fit=crop&w=1000&q=85',
            'https://images.unsplash.com/photo-1483985988355-763728e1935b?auto=format&fit=crop&w=1000&q=85'
        ],
        description: 'Double-faced brushed wool blend overcoat with dropped shoulders and clean horn buttons.',
        featuredFlags: { trending: true, newArrival: true, bestseller: true, recommended: true },
        ratingAverage: 4.9,
        ratingCount: 41,
        popularityScore: 98
    },
    {
        name: 'Noir Runway Coat & Satin Set',
        sku: 'AUR-W-202',
        brand: 'AURA Atelier',
        company: 'AURA Atelier',
        category: 'Women',
        tag: 'Bestseller',
        price: 7299,
        originalPrice: 8999,
        gstRate: 12,
        hsnCode: '6204',
        stock: 10,
        sizes: ['XS', 'S', 'M', 'L'],
        colors: ['Noir', 'Champagne'],
        image: 'https://images.unsplash.com/photo-1483985988355-763728e1935b?auto=format&fit=crop&w=1400&q=85',
        images: [
            'https://images.unsplash.com/photo-1483985988355-763728e1935b?auto=format&fit=crop&w=1400&q=85',
            'https://images.unsplash.com/photo-1539109136881-3be0616acf4b?auto=format&fit=crop&w=1000&q=85'
        ],
        description: 'Editorial two-piece coat layered over fluid cupro satin knitwear for day-to-evening drape.',
        featuredFlags: { trending: false, newArrival: true, bestseller: true, recommended: true },
        ratingAverage: 4.8,
        ratingCount: 33,
        popularityScore: 92
    },
    {
        name: 'Urban Editorial Hoodie',
        sku: 'AUR-W-203',
        brand: 'AURA Atelier',
        company: 'AURA Atelier',
        category: 'Women',
        tag: 'New Arrival',
        price: 2599,
        originalPrice: 3199,
        gstRate: 12,
        hsnCode: '6110',
        stock: 28,
        sizes: ['XS', 'S', 'M', 'L', 'XL'],
        colors: ['Ivory', 'Sage', 'Charcoal'],
        image: 'https://images.unsplash.com/photo-1515886657613-9f3515b0c78f?auto=format&fit=crop&w=1000&q=85',
        images: [
            'https://images.unsplash.com/photo-1515886657613-9f3515b0c78f?auto=format&fit=crop&w=1000&q=85',
            'https://images.unsplash.com/photo-1529139574466-a303027c1d8b?auto=format&fit=crop&w=1000&q=85'
        ],
        description: '420 GSM organic loop-back cotton hoodie with structured hood and clean tonal ribbing.',
        featuredFlags: { trending: true, newArrival: true, bestseller: false, recommended: false },
        ratingAverage: 4.7,
        ratingCount: 19,
        popularityScore: 84
    },
    {
        name: 'Junior Cozy Street Set',
        sku: 'AUR-K-301',
        brand: 'AURA Kids',
        company: 'AURA Kids',
        category: 'Kids',
        tag: 'Soft Cotton',
        price: 1499,
        originalPrice: 1899,
        gstRate: 12,
        hsnCode: '6111',
        stock: 35,
        sizes: ['4Y', '6Y', '8Y', '10Y'],
        colors: ['Sand', 'Sky', 'Ivory'],
        image: 'https://images.unsplash.com/photo-1509631179647-0177331693ae?auto=format&fit=crop&w=1000&q=85',
        images: [
            'https://images.unsplash.com/photo-1509631179647-0177331693ae?auto=format&fit=crop&w=1000&q=85'
        ],
        description: 'Combed organic cotton co-ord crafted with soft flatlock seams for all-day movement.',
        featuredFlags: { trending: false, newArrival: true, bestseller: true, recommended: true },
        ratingAverage: 4.8,
        ratingCount: 15,
        popularityScore: 79
    },
    {
        name: 'Aero Knit Runners',
        sku: 'AUR-F-401',
        brand: 'AURA Footwear',
        company: 'AURA Footwear',
        category: 'Footwear',
        tag: 'Limited Drop',
        price: 4299,
        originalPrice: 4999,
        gstRate: 18,
        hsnCode: '6404',
        stock: 30,
        sizes: ['UK 7', 'UK 8', 'UK 9', 'UK 10'],
        colors: ['Crimson', 'Graphite', 'Chalk'],
        image: 'https://images.unsplash.com/photo-1542291026-7eec264c27ff?auto=format&fit=crop&w=1000&q=85',
        images: [
            'https://images.unsplash.com/photo-1542291026-7eec264c27ff?auto=format&fit=crop&w=1000&q=85'
        ],
        description: 'Engineered mono-knit upper paired with dual-density EVA midsole for featherlight stride.',
        featuredFlags: { trending: true, newArrival: false, bestseller: true, recommended: true },
        ratingAverage: 4.9,
        ratingCount: 52,
        popularityScore: 99
    },
    {
        name: 'Titanium Minimal Watch',
        sku: 'AUR-A-501',
        brand: 'AURA Objects',
        company: 'AURA Objects',
        category: 'Accessories',
        tag: 'Bestseller',
        price: 4999,
        originalPrice: 5999,
        gstRate: 18,
        hsnCode: '9102',
        stock: 19,
        sizes: ['38mm', '42mm'],
        colors: ['Brushed Silver', 'Matte Black'],
        image: 'https://images.unsplash.com/photo-1523275335684-37898b6baf30?auto=format&fit=crop&w=1000&q=85',
        images: [
            'https://images.unsplash.com/photo-1523275335684-37898b6baf30?auto=format&fit=crop&w=1000&q=85'
        ],
        description: 'Sapphire-crystal 40mm case with Japanese quartz movement and Italian calfskin strap.',
        featuredFlags: { trending: true, newArrival: true, bestseller: true, recommended: false },
        ratingAverage: 4.9,
        ratingCount: 37,
        popularityScore: 94
    },
    {
        name: 'Studio ANC Headphones',
        sku: 'AUR-A-502',
        brand: 'AURA Objects',
        company: 'AURA Objects',
        category: 'Accessories',
        tag: 'Studio Gear',
        price: 7999,
        originalPrice: 9499,
        gstRate: 18,
        hsnCode: '8518',
        stock: 4,
        sizes: ['One Size'],
        colors: ['Matte Black', 'Silver'],
        image: 'https://images.unsplash.com/photo-1505740420928-5e560c06d30e?auto=format&fit=crop&w=1000&q=85',
        images: [
            'https://images.unsplash.com/photo-1505740420928-5e560c06d30e?auto=format&fit=crop&w=1000&q=85'
        ],
        description: 'Adaptive noise-cancelling acoustic architecture with memory-foam lambskin ear cushions.',
        featuredFlags: { trending: false, newArrival: true, bestseller: false, recommended: true },
        ratingAverage: 4.8,
        ratingCount: 29,
        popularityScore: 86
    }
];

const DEFAULT_COUPONS = [
    {
        code: 'WELCOME10',
        description: '10% off on orders above INR 1,499 (max INR 1,000)',
        discountType: 'percentage',
        discountValue: 10,
        minOrderAmount: 1499,
        maxDiscount: 1000,
        expiresAt: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000),
        usageLimit: 1000,
        isActive: true
    },
    {
        code: 'AURA300',
        description: 'Flat INR 300 off on orders above INR 2,500',
        discountType: 'fixed',
        discountValue: 300,
        minOrderAmount: 2500,
        maxDiscount: 300,
        expiresAt: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000),
        usageLimit: 500,
        isActive: true
    }
];

async function ensureAdminRecord(user) {
    return Admin.ensureForUser(user, env.seller.name);
}

async function seedInitialData() {
    if ((await Category.count()) === 0) {
        await Category.seedMany(DEFAULT_CATEGORIES);
    }
    if ((await Brand.count()) === 0) {
        await Brand.seedMany(DEFAULT_BRANDS);
    }

    const categories = await Category.findAll();
    const brands = await Brand.findAll();
    const catMap = new Map(categories.map((c) => [c.name.toLowerCase(), c.id]));
    const brandMap = new Map(brands.map((b) => [b.name.toLowerCase(), b.id]));

    if ((await Product.countAll()) === 0) {
        for (const item of DEFAULT_PRODUCTS) {
            await Product.createProduct({
                ...item,
                categoryId: catMap.get(item.category.toLowerCase()) || null,
                brandId: brandMap.get((item.brand || '').toLowerCase()) || null
            });
        }
        if (process.env.NODE_ENV !== 'test') {
            console.log(`Seeded ${DEFAULT_PRODUCTS.length} default products`);
        }
    }

    if ((await Coupon.count()) === 0) {
        await Coupon.seedMany(DEFAULT_COUPONS);
    }

    if (env.adminEmail) {
        const adminEmail = env.adminEmail.toLowerCase().trim();
        const user = await User.setRoleByEmail(adminEmail, 'admin');
        if (user) {
            await ensureAdminRecord(user);
            if (process.env.NODE_ENV !== 'test') {
                console.log(`Admin ready for ${adminEmail}`);
            }
        }
    }
}

if (require.main === module) {
    (async () => {
        try {
            await connectDB();
            await runMigrations();
            await seedInitialData();
            console.log('Seed completed cleanly');
            await closeDB();
        } catch (err) {
            console.error('Seed failed:', err.message);
            process.exit(1);
        }
    })();
}

module.exports = {
    DEFAULT_PRODUCTS,
    DEFAULT_COUPONS,
    ensureAdminRecord,
    seedInitialData
};
