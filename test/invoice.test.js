'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const invoice = require('../lib/invoice');
const pricing = require('../lib/pricing');
const reports = require('../lib/reports');
const tax = require('../lib/tax');

// All fixtures are in memory. Do not import lib/store or touch data/db.json.
function riceItem() {
  return {
    id: 1,
    sku: 'RICE-1',
    name: 'Rice',
    hsn: '1006',
    price: 600,
    qty: 1
  };
}

function discountedOrder() {
  return {
    id: 1001,
    date: '29/11/2026',
    customer: 'Test Customer',
    paymentMode: 'cash',
    status: 'completed',
    items: [riceItem()],
    coupon: 'SAVE10',
    subtotal: 600,
    discount: 60,
    tax: 27,
    total: 567
  };
}

test('invoice uses the HSN GST rate and matches the billed tax breakdown', function () {
  const item = riceItem();
  const ledger = pricing.computeTotals([item], '');
  const figures = invoice.computeInvoiceFigures({
    items: [item],
    coupon: '',
    subtotal: ledger.subtotal,
    discount: ledger.discount,
    tax: ledger.tax,
    total: ledger.total
  });

  assert.equal(tax.getRateForItem(item), 0.05);
  assert.equal(ledger.tax, 30);
  assert.equal(ledger.cgst, 15);
  assert.equal(ledger.sgst, 15);
  assert.equal(ledger.total, 630);
  assert.equal(figures.rows[0].gstPercent, 5);
  assert.equal(figures.rows[0].lineTax, 30);
  assert.equal(figures.tax, ledger.tax);
  assert.equal(figures.cgst, ledger.cgst);
  assert.equal(figures.sgst, ledger.sgst);
  assert.equal(figures.total, ledger.total);
});

test('invoice allocates SAVE10 before GST and matches the billed totals', function () {
  const item = riceItem();
  const ledger = pricing.computeTotals([item], 'SAVE10');
  const figures = invoice.computeInvoiceFigures({
    items: [item],
    coupon: 'SAVE10',
    subtotal: ledger.subtotal,
    discount: ledger.discount,
    tax: ledger.tax,
    total: ledger.total
  });

  assert.equal(ledger.discount, 60);
  assert.equal(ledger.tax, 27);
  assert.equal(ledger.total, 567);
  assert.equal(figures.rows[0].lineDiscount, 60);
  assert.equal(figures.rows[0].taxable, 540);
  assert.equal(figures.rows[0].lineTax, 27);
  assert.equal(figures.discount, ledger.discount);
  assert.equal(figures.tax, ledger.tax);
  assert.equal(figures.cgst, ledger.cgst);
  assert.equal(figures.sgst, ledger.sgst);
  assert.equal(figures.total, ledger.total);
});

test('invoice preserves saved totals if the current coupon configuration no longer has the code', function () {
  const order = discountedOrder();
  order.coupon = 'OLDPROMO';

  const figures = invoice.computeInvoiceFigures(order);

  assert.equal(figures.discount, 60);
  assert.equal(figures.tax, 27);
  assert.equal(figures.total, 567);
});

test('GST reconciliation matches the invoice to the order totals billed', function () {
  const result = reports.getGstReconciliation({ orders: [discountedOrder()] });

  assert.equal(result.totalChecked, 1);
  assert.equal(result.mismatchCount, 0);
  assert.equal(result.totalDelta, 0);
  assert.equal(result.rows[0].ledgerTotal, 567);
  assert.equal(result.rows[0].invoiceTax, 27);
  assert.equal(result.rows[0].invoiceTotal, 567);
  assert.equal(result.rows[0].matched, true);
});

test('rendered invoice shows the billed GST and total without a mismatch warning', function () {
  const html = invoice.render(discountedOrder());

  assert.doesNotMatch(html, /Accountant Reconciliation Notice:/);
  assert.match(html, /Coupon Discount \(SAVE10\)<\/td><td class="r" style="color:#16a34a">-₹60\.00/);
  assert.match(html, /CGST \+ SGST \(Total GST\)<\/td><td class="r">₹27\.00/);
  assert.match(html, /Invoice Total<\/td><td class="r">₹567\.00/);
});
