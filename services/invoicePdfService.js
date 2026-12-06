const PDFDocument = require('pdfkit');

function formatINR(amount) {
    return `INR ${Number(amount || 0).toFixed(2)}`;
}

function generateInvoicePdfBuffer(order) {
    return new Promise((resolve, reject) => {
        const doc = new PDFDocument({ margin: 40, size: 'A4' });
        const chunks = [];

        doc.on('data', (chunk) => chunks.push(chunk));
        doc.on('end', () => resolve(Buffer.concat(chunks)));
        doc.on('error', reject);

        doc.fontSize(18).font('Helvetica-Bold').text('TAX INVOICE (GST)', { align: 'left' });
        doc.fontSize(9)
            .font('Helvetica')
            .fillColor('#555555')
            .text(`Invoice No: ${order.invoiceNumber}`, 40, 68)
            .text(`Order No: ${order.orderNumber}`, 40, 82)
            .text(`Date: ${new Date(order.createdAt).toLocaleDateString('en-IN')}`, 40, 96);

        doc.fontSize(11)
            .font('Helvetica-Bold')
            .fillColor('#111111')
            .text(order.seller?.name || 'Situn Collation Retail Pvt. Ltd.', 320, 42, {
                align: 'right'
            });
        doc.fontSize(9)
            .font('Helvetica')
            .fillColor('#444444')
            .text(order.seller?.address || '', 320, 58, { align: 'right', width: 235 })
            .text(`GSTIN: ${order.seller?.gstin || '27AABCA1234F1Z5'}`, 320, 94, {
                align: 'right'
            })
            .text(`State: ${order.seller?.state || 'Maharashtra'}`, 320, 108, {
                align: 'right'
            });

        doc.moveTo(40, 128).lineTo(555, 128).strokeColor('#DDDDDD').stroke();

        doc.fontSize(10).font('Helvetica-Bold').fillColor('#111111').text('Billed & Shipped To:', 40, 142);
        doc.fontSize(9)
            .font('Helvetica')
            .fillColor('#333333')
            .text(order.customer.fullName, 40, 158)
            .text(`${order.customer.email} | ${order.customer.phone}`, 40, 172)
            .text(
                `${order.customer.address}, ${order.customer.city}, ${order.customer.state} - ${order.customer.postalCode}`,
                40,
                186,
                { width: 280 }
            );
        if (order.customer.customerGstin) {
            doc.text(`Customer GSTIN: ${order.customer.customerGstin}`, 40, 214);
        }

        doc.fontSize(9)
            .font('Helvetica')
            .text(`Payment Method: ${order.customer.paymentMethod}`, 340, 158, { align: 'right' })
            .text(`Payment Status: ${order.paymentStatus}`, 340, 172, { align: 'right' })
            .text(`Tax Regime: ${order.taxType}`, 340, 186, { align: 'right' })
            .text(`Order Status: ${order.status}`, 340, 200, { align: 'right' });

        let y = 240;
        doc.rect(40, y, 515, 22).fill('#F3F4F6');
        doc.fillColor('#111111')
            .font('Helvetica-Bold')
            .fontSize(8)
            .text('Item & Variant', 46, y + 7)
            .text('HSN', 220, y + 7)
            .text('Qty', 260, y + 7)
            .text('Rate', 295, y + 7)
            .text('Taxable', 360, y + 7)
            .text('GST', 430, y + 7)
            .text('Total', 495, y + 7, { width: 55, align: 'right' });

        y += 28;
        doc.font('Helvetica').fontSize(8.5).fillColor('#222222');

        for (const item of order.items) {
            if (y > 700) {
                doc.addPage();
                y = 48;
            }
            const label = `${item.name} (${item.size}/${item.color})`;
            doc.text(label, 46, y, { width: 168 })
                .text(item.hsnCode || '6203', 220, y)
                .text(String(item.qty), 260, y)
                .text(Number(item.price).toFixed(2), 295, y)
                .text(Number(item.taxableAmount).toFixed(2), 360, y)
                .text(`${item.gstRate}% (${Number(item.lineGst).toFixed(2)})`, 430, y)
                .text(Number(item.lineTotal).toFixed(2), 495, y, {
                    width: 55,
                    align: 'right'
                });
            y += 24;
            doc.moveTo(40, y - 4).lineTo(555, y - 4).strokeColor('#EEEEEE').stroke();
        }

        y += 12;
        const summaryX = 350;
        const valX = 465;

        const addRow = (label, value, bold = false) => {
            doc.font(bold ? 'Helvetica-Bold' : 'Helvetica')
                .fontSize(bold ? 10 : 9)
                .fillColor('#111111')
                .text(label, summaryX, y)
                .text(value, valX, y, { width: 90, align: 'right' });
            y += 16;
        };

        addRow('Subtotal:', formatINR(order.subtotal));
        if (order.discountAmount > 0) {
            addRow(`Discount (${order.couponCode || 'PROMO'}):`, `- ${formatINR(order.discountAmount)}`);
        }
        addRow('Taxable Value:', formatINR(order.taxableTotal));
        if (order.taxType === 'IGST') {
            addRow('IGST:', formatINR(order.igst));
        } else {
            addRow('CGST:', formatINR(order.cgst));
            addRow('SGST:', formatINR(order.sgst));
        }
        addRow('Total GST:', formatINR(order.gstAmount));
        addRow('Shipping:', order.shippingFee === 0 ? 'FREE' : formatINR(order.shippingFee));
        doc.moveTo(summaryX, y).lineTo(555, y).strokeColor('#CCCCCC').stroke();
        y += 6;
        addRow('Grand Total:', formatINR(order.grandTotal), true);

        doc.fontSize(8)
            .font('Helvetica')
            .fillColor('#777777')
            .text(
                'This is a computer-generated GST tax invoice. Historical item pricing and taxes are preserved.',
                40,
                770,
                { align: 'center', width: 515 }
            );

        doc.end();
    });
}

module.exports = { generateInvoicePdfBuffer };
