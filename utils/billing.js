const env = require('../config/env');
const { SHIPPING_METHODS } = require('../constants');

function round2(value) {
    return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

function computeCouponDiscount(subtotal, coupon) {
    if (!coupon || subtotal <= 0) return 0;
    if (coupon.minOrderAmount && subtotal < coupon.minOrderAmount) return 0;

    let discount = 0;
    if (coupon.discountType === 'percentage') {
        discount = round2((subtotal * Number(coupon.discountValue || 0)) / 100);
        if (coupon.maxDiscount && coupon.maxDiscount > 0) {
            discount = Math.min(discount, Number(coupon.maxDiscount));
        }
    } else {
        discount = round2(Number(coupon.discountValue || 0));
    }
    return Math.min(subtotal, Math.max(0, round2(discount)));
}

function calculateBill(
    items = [],
    {
        customerState = env.seller.state,
        sellerState = env.seller.state,
        shippingMethod = 'standard',
        coupon = null
    } = {}
) {
    const rawSubtotal = round2(
        items.reduce(
            (sum, item) =>
                sum + (Number(item.price) || 0) * Math.max(1, Number(item.qty) || 1),
            0
        )
    );

    const discountAmount = computeCouponDiscount(rawSubtotal, coupon);
    const isIntraState =
        String(customerState || sellerState).trim().toLowerCase() ===
        String(sellerState).trim().toLowerCase();

    let taxableTotal = 0;
    let cgstTotal = 0;
    let sgstTotal = 0;
    let igstTotal = 0;
    let allocatedDiscount = 0;

    const lineItems = items.map((item, idx) => {
        const price = Number(item.price) || 0;
        const originalPrice = Number(item.originalPrice) || price;
        const qty = Math.max(1, Number(item.qty) || 1);
        const gstRate = item.gstRate != null ? Number(item.gstRate) : 12;
        const lineSubtotal = round2(price * qty);

        let lineDiscount = 0;
        if (discountAmount > 0 && rawSubtotal > 0) {
            if (idx === items.length - 1) {
                lineDiscount = round2(discountAmount - allocatedDiscount);
            } else {
                lineDiscount = round2((lineSubtotal / rawSubtotal) * discountAmount);
                allocatedDiscount = round2(allocatedDiscount + lineDiscount);
            }
        }

        const taxableAmount = Math.max(0, round2(lineSubtotal - lineDiscount));
        const lineGst = round2((taxableAmount * gstRate) / 100);

        let cgst = 0;
        let sgst = 0;
        let igst = 0;
        if (isIntraState) {
            cgst = round2(lineGst / 2);
            sgst = round2(lineGst - cgst);
        } else {
            igst = lineGst;
        }

        const lineTotal = round2(taxableAmount + lineGst);

        taxableTotal = round2(taxableTotal + taxableAmount);
        cgstTotal = round2(cgstTotal + cgst);
        sgstTotal = round2(sgstTotal + sgst);
        igstTotal = round2(igstTotal + igst);

        return {
            product: item.product || item.productId || item._id || item.id,
            sku: item.sku || '',
            hsnCode: item.hsnCode || '6203',
            name: item.name,
            brand: item.brand || item.company || 'AURA Atelier',
            category: item.category || '',
            image: item.image || '',
            size: item.size || 'M',
            color: item.color || 'Obsidian',
            price,
            originalPrice,
            gstRate,
            qty,
            lineSubtotal,
            lineDiscount,
            taxableAmount,
            cgst,
            sgst,
            igst,
            lineGst,
            lineTotal
        };
    });

    const gstAmount = round2(cgstTotal + sgstTotal + igstTotal);
    const shippingCfg =
        SHIPPING_METHODS[shippingMethod] || SHIPPING_METHODS.standard;
    const shippingFee =
        rawSubtotal === 0 || taxableTotal >= shippingCfg.freeAbove
            ? 0
            : shippingCfg.fee;
    const grandTotal = round2(taxableTotal + gstAmount + shippingFee);

    return {
        items: lineItems,
        itemCount: lineItems.reduce((sum, i) => sum + i.qty, 0),
        subtotal: rawSubtotal,
        discountAmount,
        taxableTotal,
        cgst: cgstTotal,
        sgst: sgstTotal,
        igst: igstTotal,
        gstAmount,
        taxType: isIntraState ? 'CGST+SGST' : 'IGST',
        shippingMethod: shippingCfg.id,
        shippingFee,
        grandTotal
    };
}

module.exports = {
    round2,
    computeCouponDiscount,
    calculateBill
};
