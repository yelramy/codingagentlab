import { coupons } from './coupons.mjs';

// Returns the discount in cents, or null when the coupon cannot be used.
export function discountFor(code, subtotal, today) {
  const coupon = coupons[code];
  if (!coupon || today >= coupon.lastDay) return null;
  return Math.floor((subtotal * coupon.percent) / 100);
}
