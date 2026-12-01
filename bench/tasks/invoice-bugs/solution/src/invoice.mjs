import { discountFor } from './discount.mjs';
import { toCents } from './money.mjs';
import { taxFor } from './tax.mjs';

export function invoice(order, today) {
  const lines = order.items.map((item) => ({ name: item.name, amount: toCents(item.price) * item.quantity }));
  const subtotal = lines.reduce((sum, line) => sum + line.amount, 0);

  const result = { lines, subtotal, discount: 0 };
  if (order.coupon) {
    const discount = discountFor(order.coupon, subtotal, today);
    if (discount === null) result.ignoredCoupon = order.coupon;
    else result.discount = discount;
  }

  result.tax = taxFor(subtotal - result.discount, order.taxRate);
  result.total = subtotal - result.discount + result.tax;
  return result;
}
