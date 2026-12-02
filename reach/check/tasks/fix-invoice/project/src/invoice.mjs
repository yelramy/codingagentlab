import { discountFor } from './discount.mjs';
import { toCents } from './money.mjs';
import { taxFor } from './tax.mjs';

export function invoice(order, today) {
  const items = order.items.sort((a, b) => a.name.localeCompare(b.name));
  const lines = items.map((item) => ({ name: item.name, amount: toCents(item.price) * item.quantity }));
  const subtotal = lines.reduce((sum, line) => sum + line.amount, 0);

  const result = { lines, subtotal, discount: 0 };
  if (order.coupon) {
    const discount = discountFor(order.coupon, subtotal, today);
    if (discount === null) result.ignoredCoupon = order.coupon;
    else result.discount = discount;
  }

  result.tax = lines.reduce((sum, line) => sum + taxFor(line.amount, order.taxRate), 0);
  result.total = subtotal - result.discount + result.tax;
  return result;
}
