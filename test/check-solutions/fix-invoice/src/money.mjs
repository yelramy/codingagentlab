// Money is kept in whole cents.
export function toCents(price) {
  const [whole, decimals = ''] = String(price).split('.');
  return Number(whole) * 100 + Number(decimals.padEnd(2, '0'));
}
