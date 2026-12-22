// Quantities must be explicit. Never assume a wholesale pack size.
export const normalizeQuantity = value => String(value ?? '').replace(/[၀-၉]/g, d => String('၀၁၂၃၄၅၆၇၈၉'.indexOf(d)));
export function wholeQuantity(value) {
  const s = normalizeQuantity(value).trim();
  if (!/^\d{1,6}$/.test(s)) return null;
  const n = Number(s);
  return n > 0 && n <= 100000 ? n : null;
}
export function pairQuantity(row) {
  const count = wholeQuantity(row.quantity);
  const pack = row.unit === 'bundles' ? wholeQuantity(row.bundleSize) : 1;
  return count && pack && count * pack <= 100000 ? count * pack : null;
}
