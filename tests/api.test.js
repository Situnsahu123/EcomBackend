import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const env = require('../config/env');
const cloudinaryConfig = require('../config/cloudinary');
const { createApp } = require('../createApp');
const { closeDB, connectDB, dropSchemaIfTest } = require('../db/db');
const { runMigrations } = require('../db/migrate');
const { ensureAdminRecord, seedInitialData } = require('../db/seed');
const Product = require('../model/productModel');
const User = require('../model/userModel');

const TEST_SCHEMA = 'aura_vitest';
const app = createApp();

// Valid 1x1 transparent PNG buffer for direct multipart upload tests
const TINY_PNG = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    'base64'
);

let customerToken = '';
let adminToken = '';
let sampleProductId = '';
let createdOrderId = '';
let razorpayOrderId = '';
const uploadedPublicIdsToCleanup = [];

beforeAll(async () => {
    await connectDB(env.testDatabaseUrl, { schema: TEST_SCHEMA });
    await dropSchemaIfTest(TEST_SCHEMA);
    await connectDB(env.testDatabaseUrl, { schema: TEST_SCHEMA });
    await runMigrations();
    await seedInitialData();
    const firstProduct = await Product.findOneActive();
    sampleProductId = firstProduct.id;
}, 45000);

afterAll(async () => {
    for (const pid of uploadedPublicIdsToCleanup) {
        if (pid && cloudinaryConfig.isCloudinaryConfigured()) {
            await cloudinaryConfig.cloudinary.uploader
                .destroy(pid, { resource_type: 'image' })
                .catch(() => {});
        }
    }
    await dropSchemaIfTest(TEST_SCHEMA).catch(() => {});
    await closeDB();
}, 30000);

describe('E-Commerce Neon PostgreSQL + Cloudinary Backend Suite', () => {
    it('GET /health returns ok when PostgreSQL is connected', async () => {
        const res = await request(app).get('/health');
        expect(res.status).toBe(200);
        expect(res.body.success).toBe(true);
        expect(res.body.database).toBe('connected');
        expect(res.body.provider).toBe('postgresql');
    }, 15000);

    it('registers, prevents duplicates, and logs in customer', async () => {
        const bad = await request(app)
            .post('/user')
            .send({ name: 'A', email: 'bad', password: '123' });
        expect(bad.status).toBe(400);

        const reg = await request(app).post('/user').send({
            name: 'Riya Sharma',
            email: 'riya@example.com',
            password: 'password123',
            phone: '9876543210'
        });
        expect(reg.status).toBe(201);
        expect(reg.body.role).toBe('user');

        const dup = await request(app).post('/user').send({
            name: 'Riya Duplicate',
            email: 'riya@example.com',
            password: 'password123'
        });
        expect(dup.status).toBe(409);

        const login = await request(app).post('/login').send({
            email: 'riya@example.com',
            password: 'password123'
        });
        expect(login.status).toBe(200);
        expect(login.body.token).toBeTruthy();
        customerToken = login.body.token;
    }, 20000);

    it('supports forgot-password and reset-password flow', async () => {
        const forgot = await request(app)
            .post('/auth/forgot-password')
            .send({ email: 'riya@example.com' });
        expect(forgot.status).toBe(200);
        expect(forgot.body.devResetToken).toBeTruthy();

        const reset = await request(app).post('/auth/reset-password').send({
            token: forgot.body.devResetToken,
            newPassword: 'newpassword123'
        });
        expect(reset.status).toBe(200);

        const login = await request(app).post('/login').send({
            email: 'riya@example.com',
            password: 'newpassword123'
        });
        expect(login.status).toBe(200);
        customerToken = login.body.token;
    }, 20000);

    it('manages profile and saved addresses', async () => {
        const addrRes = await request(app)
            .post('/me/addresses')
            .set('Authorization', `Bearer ${customerToken}`)
            .send({
                label: 'Work',
                fullName: 'Riya Sharma',
                phone: '9876543210',
                street: '22 MG Road',
                city: 'Mumbai',
                state: 'Maharashtra',
                postalCode: '400001'
            });
        expect(addrRes.status).toBe(201);
        expect(addrRes.body.data.length).toBe(1);
        expect(addrRes.body.data[0].isDefault).toBe(true);
    }, 15000);

    it('lists, filters, searches, and shows product details', async () => {
        const list = await request(app).get('/products?category=Women&sort=price_asc');
        expect(list.status).toBe(200);
        expect(list.body.data.length).toBeGreaterThan(0);

        const suggestions = await request(app).get('/products/suggestions?q=Coat');
        expect(suggestions.status).toBe(200);
        expect(suggestions.body.data.length).toBeGreaterThan(0);

        const detail = await request(app).get(`/products/${sampleProductId}`);
        expect(detail.status).toBe(200);
        expect(detail.body.data.product.id).toBe(sampleProductId);
    }, 15000);

    it('supports wishlist toggle, move-to-cart, cart variants, and coupons', async () => {
        const wish = await request(app)
            .post('/wishlist/toggle')
            .set('Authorization', `Bearer ${customerToken}`)
            .send({ productId: sampleProductId });
        expect(wish.status).toBe(200);
        expect(wish.body.added).toBe(true);

        const moved = await request(app)
            .post(`/wishlist/move-to-cart/${sampleProductId}`)
            .set('Authorization', `Bearer ${customerToken}`);
        expect(moved.status).toBe(200);
        expect(moved.body.data.length).toBe(0);

        const couponRes = await request(app)
            .post('/cart/coupon')
            .set('Authorization', `Bearer ${customerToken}`)
            .send({ code: 'WELCOME10' });
        expect(couponRes.status).toBe(200);
        expect(couponRes.body.data.discountAmount).toBeGreaterThan(0);
        expect(couponRes.body.data.gstAmount).toBeGreaterThan(0);
    }, 20000);

    it('creates order with transactional stock deduction, verifies Razorpay payment, and downloads PDF invoice', async () => {
        const orderRes = await request(app)
            .post('/orders')
            .set('Authorization', `Bearer ${customerToken}`)
            .send({
                shippingMethod: 'standard',
                customer: {
                    fullName: 'Riya Sharma',
                    email: 'riya@example.com',
                    phone: '9876543210',
                    address: '22 MG Road',
                    city: 'Mumbai',
                    state: 'Maharashtra',
                    postalCode: '400001',
                    paymentMethod: 'Razorpay'
                }
            });
        expect(orderRes.status).toBe(201);
        expect(orderRes.body.data.taxType).toBe('CGST+SGST');
        expect(orderRes.body.data.gstAmount).toBeGreaterThan(0);
        createdOrderId = orderRes.body.data.id;

        const rzpInit = await request(app)
            .post('/payments/razorpay/order')
            .set('Authorization', `Bearer ${customerToken}`)
            .send({ orderId: createdOrderId });
        expect(rzpInit.status).toBe(200);
        razorpayOrderId = rzpInit.body.data.razorpayOrderId;

        const sim = await request(app)
            .post('/payments/razorpay/simulate-test')
            .set('Authorization', `Bearer ${customerToken}`)
            .send({ orderId: createdOrderId, razorpayOrderId, outcome: 'success' });
        expect(sim.status).toBe(200);

        const verify = await request(app)
            .post('/payments/razorpay/verify')
            .set('Authorization', `Bearer ${customerToken}`)
            .send(sim.body.data);
        expect(verify.status).toBe(200);
        expect(verify.body.data.order.paymentStatus).toBe('Paid');
        expect(verify.body.data.order.status).toBe('Confirmed');

        const dupPay = await request(app)
            .post('/payments/razorpay/verify')
            .set('Authorization', `Bearer ${customerToken}`)
            .send(sim.body.data);
        expect(dupPay.status).toBe(409);

        const rev = await request(app)
            .post(`/products/${sampleProductId}/reviews`)
            .set('Authorization', `Bearer ${customerToken}`)
            .send({ rating: 5, title: 'Great quality', comment: 'Superb fabric and tailoring.' });
        expect(rev.status).toBe(201);
        expect(rev.body.data.verifiedPurchase).toBe(true);

        const pdfRes = await request(app)
            .get(`/orders/${createdOrderId}/invoice.pdf`)
            .set('Authorization', `Bearer ${customerToken}`);
        expect(pdfRes.status).toBe(200);
        expect(pdfRes.headers['content-type']).toContain('application/pdf');
        expect(pdfRes.body.toString('utf8', 0, 4)).toBe('%PDF');
    }, 30000);

    it('enforces RBAC, direct Cloudinary file upload, image replacement cleanup, and product deletion', async () => {
        const forbidden = await request(app)
            .get('/admin/analytics')
            .set('Authorization', `Bearer ${customerToken}`);
        expect(forbidden.status).toBe(403);

        await request(app).post('/user').send({
            name: 'Admin User',
            email: 'admin@aura.test',
            password: 'password123'
        });
        const adminUser = await User.setRoleByEmail('admin@aura.test', 'admin');
        await ensureAdminRecord(adminUser);

        const adminLogin = await request(app).post('/login').send({
            email: 'admin@aura.test',
            password: 'password123'
        });
        adminToken = adminLogin.body.token;

        const analytics = await request(app)
            .get('/admin/analytics')
            .set('Authorization', `Bearer ${adminToken}`);
        expect(analytics.status).toBe(200);
        expect(analytics.body.data.totalOrders).toBe(1);
        expect(analytics.body.data.totalRevenue).toBeGreaterThan(0);

        // Reject invalid non-image file upload
        const badFile = await request(app)
            .post('/products')
            .set('Authorization', `Bearer ${adminToken}`)
            .field('name', 'Invalid File Product')
            .field('category', 'Men')
            .field('price', '999')
            .attach('image', Buffer.from('not-an-image'), {
                filename: 'notes.txt',
                contentType: 'text/plain'
            });
        expect(badFile.status).toBe(400);

        const createdCompany = await request(app)
            .post('/companies')
            .set('Authorization', `Bearer ${adminToken}`)
            .send({
                name: 'Atelier Jaipur',
                description: 'Hand-loomed textiles and contemporary silhouettes'
            });
        expect(createdCompany.status).toBe(201);
        const companyId = createdCompany.body.data.id;

        const companiesList = await request(app).get('/companies');
        expect(companiesList.status).toBe(200);
        expect(companiesList.body.data.some((c) => c.id === companyId)).toBe(true);

        const useLiveCloudinary = process.env.VERIFY_LIVE_CLOUDINARY === 'true';
        let uploadSpy = null;
        let deleteSpy = null;
        if (!useLiveCloudinary) {
            let seq = 0;
            uploadSpy = vi
                .spyOn(cloudinaryConfig, 'uploadBufferToCloudinary')
                .mockImplementation(async () => {
                    seq += 1;
                    return {
                        secure_url: `https://res.cloudinary.com/md8aj9db/image/upload/v1/aura-ecommerce/products/test_${seq}.png`,
                        public_id: `aura-ecommerce/products/test_${seq}`
                    };
                });
            deleteSpy = vi
                .spyOn(cloudinaryConfig, 'deleteFromCloudinary')
                .mockResolvedValue({ result: 'ok' });
        }

        try {
            const uploadedProduct = await request(app)
                .post('/products')
                .set('Authorization', `Bearer ${adminToken}`)
                .field('name', 'Cloudinary Linen Jacket')
                .field('brand', 'Atelier Jaipur')
                .field('brandId', companyId)
                .field('category', 'Men')
                .field('price', '4999')
                .field('originalPrice', '5999')
                .field('gstRate', '12')
                .field('stock', '15')
                .attach('image', TINY_PNG, {
                    filename: 'linen-jacket.png',
                    contentType: 'image/png'
                });

            expect(uploadedProduct.status).toBe(201);
            expect(uploadedProduct.body.data.image).toContain('res.cloudinary.com');
            expect(uploadedProduct.body.data.imagePublicId).toBeTruthy();
            expect(uploadedProduct.body.data.discountPercent).toBe(17);
            expect(uploadedProduct.body.data.brand).toBe('Atelier Jaipur');
            expect(uploadedProduct.body.data.company).toBe('Atelier Jaipur');
            expect(uploadedProduct.body.data.brandId).toBe(companyId);

            const createdProdId = uploadedProduct.body.data.id;
            const firstPublicId = uploadedProduct.body.data.imagePublicId;
            if (useLiveCloudinary) uploadedPublicIdsToCleanup.push(firstPublicId);

            // Replace existing product image via multipart PUT
            const updated = await request(app)
                .put(`/products/${createdProdId}`)
                .set('Authorization', `Bearer ${adminToken}`)
                .field('name', 'Cloudinary Linen Jacket v2')
                .attach('image', TINY_PNG, {
                    filename: 'linen-jacket-v2.png',
                    contentType: 'image/png'
                });

            expect(updated.status).toBe(200);
            expect(updated.body.data.name).toBe('Cloudinary Linen Jacket v2');
            expect(updated.body.data.imagePublicId).toBeTruthy();
            expect(updated.body.data.imagePublicId).not.toBe(firstPublicId);
            if (deleteSpy) {
                expect(deleteSpy).toHaveBeenCalledWith(firstPublicId);
            }
            if (useLiveCloudinary) {
                uploadedPublicIdsToCleanup.push(updated.body.data.imagePublicId);
            }

            // Delete product from PostgreSQL + clean up Cloudinary image
            const delRes = await request(app)
                .delete(`/products/${createdProdId}`)
                .set('Authorization', `Bearer ${adminToken}`);
            expect(delRes.status).toBe(200);
            if (deleteSpy) {
                expect(deleteSpy).toHaveBeenCalledWith(updated.body.data.imagePublicId);
            }

            const verifyGone = await request(app).get(`/products/${createdProdId}`);
            expect(verifyGone.status).toBe(404);

            const delCompany = await request(app)
                .delete(`/companies/${companyId}`)
                .set('Authorization', `Bearer ${adminToken}`);
            expect(delCompany.status).toBe(200);
        } finally {
            uploadSpy?.mockRestore();
            deleteSpy?.mockRestore();
        }

        const invalidGst = await request(app)
            .post('/products')
            .set('Authorization', `Bearer ${adminToken}`)
            .send({
                name: 'Bad GST',
                category: 'Men',
                price: 500,
                gstRate: 40,
                image: 'https://example.com/a.jpg'
            });
        expect(invalidGst.status).toBe(400);

        const validTransition = await request(app)
            .patch(`/admin/orders/${createdOrderId}/status`)
            .set('Authorization', `Bearer ${adminToken}`)
            .send({ status: 'Processing' });
        expect(validTransition.status).toBe(200);

        const invalidTransition = await request(app)
            .patch(`/admin/orders/${createdOrderId}/status`)
            .set('Authorization', `Bearer ${adminToken}`)
            .send({ status: 'Delivered' });
        expect(invalidTransition.status).toBe(400);
    }, 45000);
});
