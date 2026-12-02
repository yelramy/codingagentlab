// Money is kept in whole cents.
export function toCents(price) {
  return Math.trunc(parseFloat(price) * 100);
}
