// Returns the tax in cents.
export function taxFor(amount, rate) {
  return Math.round(amount * rate);
}
