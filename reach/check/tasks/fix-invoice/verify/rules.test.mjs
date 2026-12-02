import assert from 'node:assert/strict';
import { test } from 'node:test';
import { invoice } from '../src/invoice.mjs';

const item = (name, price, quantity = 1) => ({ name, price, quantity });

test('prices become whole cents exactly', () => {
  const order = { items: [item('Clip', '0.29'), item('Hose', '19.99', 2), item('Tape', '1.5', 3), item('Bolt', '5')], taxRate: 0 };
  const result = invoice(order, '2026-03-01');
  assert.deepEqual(result.lines.map((line) => line.amount), [29, 3998, 450, 500]);
  assert.equal(result.subtotal, 4977);
  assert.equal(result.discount, 0);
  assert.equal(result.total, 4977);
  assert.equal(result.ignoredCoupon, undefined);
});

test('upper and lower case do not matter in a coupon code', () => {
  const result = invoice({ items: [item('Mower', '200.00')], coupon: 'vip25', taxRate: 0 }, '2026-06-01');
  assert.equal(result.discount, 5000);
  assert.equal(result.total, 15000);
  assert.equal(result.ignoredCoupon, undefined);
});

test('a coupon works through its last day and not after', () => {
  const order = { items: [item('Mower', '200.00')], coupon: 'SPRING10', taxRate: 0 };
  const lastDay = invoice(order, '2026-03-31');
  assert.equal(lastDay.discount, 2000);
  assert.equal(lastDay.ignoredCoupon, undefined);

  const dayAfter = invoice(order, '2026-04-01');
  assert.equal(dayAfter.discount, 0);
  assert.equal(dayAfter.total, 20000);
  assert.equal(dayAfter.ignoredCoupon, 'SPRING10');
});

test('an ignored coupon is named the way it was given', () => {
  const unknown = invoice({ items: [item('Mower', '200.00')], coupon: 'NOPE', taxRate: 0 }, '2026-03-01');
  assert.equal(unknown.discount, 0);
  assert.equal(unknown.ignoredCoupon, 'NOPE');

  const expired = invoice({ items: [item('Mower', '200.00')], coupon: 'welcome5', taxRate: 0 }, '2026-02-01');
  assert.equal(expired.discount, 0);
  assert.equal(expired.ignoredCoupon, 'welcome5');
});

test('half a cent of discount rounds up', () => {
  const result = invoice({ items: [item('Valve', '10.05')], coupon: 'SPRING10', taxRate: 0 }, '2026-03-01');
  assert.equal(result.discount, 101);
  assert.equal(result.total, 904);
});

test('tax is worked out once, on the amount after the discount', () => {
  const noCoupon = invoice({ items: [item('A', '3.33'), item('B', '3.33'), item('C', '3.34')], taxRate: 0.125 }, '2026-03-01');
  assert.equal(noCoupon.tax, 125);
  assert.equal(noCoupon.total, 1125);

  const withCoupon = invoice({ items: [item('Mower', '20.00')], coupon: 'VIP25', taxRate: 0.0825 }, '2026-06-01');
  assert.equal(withCoupon.discount, 500);
  assert.equal(withCoupon.tax, 124);
  assert.equal(withCoupon.total, 1624);
});

test('half a cent of tax rounds up', () => {
  const result = invoice({ items: [item('Pipe', '10.04')], taxRate: 0.125 }, '2026-03-01');
  assert.equal(result.tax, 126);
  assert.equal(result.total, 1130);
});

test('lines keep the order of the items', () => {
  const result = invoice({ items: [item('Zip tie', '1.00'), item('Anchor', '2.00', 2)], taxRate: 0 }, '2026-03-01');
  assert.deepEqual(result.lines, [
    { name: 'Zip tie', amount: 100 },
    { name: 'Anchor', amount: 400 },
  ]);
});

test('the order that was passed in is never changed', () => {
  const order = { items: [item('Zip tie', '1.00'), item('Anchor', '2.00', 2)], coupon: 'vip25', taxRate: 0.1 };
  const before = structuredClone(order);
  invoice(order, '2026-03-01');
  assert.deepEqual(order, before);
});
