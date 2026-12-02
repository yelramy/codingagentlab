// A known good answer, used only by the tests of the check. It is not in the kit download.
export function slugify(text, options = {}) {
  const slug = String(text)
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (!('maxLength' in options)) return slug;
  const { maxLength } = options;
  if (!Number.isInteger(maxLength) || maxLength < 1) throw new RangeError('maxLength must be a whole number of at least 1');
  if (slug.length <= maxLength) return slug;
  const cut = slug.slice(0, maxLength + 1);
  const end = cut.lastIndexOf('-');
  return end > 0 ? slug.slice(0, end) : slug.slice(0, maxLength);
}
