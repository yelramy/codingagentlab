import assert from 'node:assert/strict';
import { test } from 'node:test';
import { invoice } from '../src/invoice.mjs';

test('adds up the items', () => {
  const result = invoice({ items: [{ name: 'Hose', price: '19.99', quantity: 2 }], taxRate: 0 }, '2026-03-01');
  assert.equal(result.subtotal, 3998);
  assert.equal(result.total, 3998);
});

test('takes a coupon off before tax', () => {
  const order = { items: [{ name: 'Mower', price: '200.00', quantity: 1 }], coupon: 'VIP25', taxRate: 0.1 };
  const result = invoice(order, '2026-06-01');
  assert.equal(result.discount, 5000);
  assert.equal(result.tax, 1500);
  assert.equal(result.total, 16500);
});
