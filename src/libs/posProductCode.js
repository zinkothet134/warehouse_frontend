// P-code is derived from the parent product ID, not the sellable variant ID.
// Keep generic SKU, barcode, name and attribute search independent.
const MY_DIGITS = "၀၁၂၃၄၅၆၇၈၉";
const normalizeDigits = value => value.replace(/[၀-၉]/g, digit => String(MY_DIGITS.indexOf(digit)));

export function posSearchParams(value) {
  const query = String(value ?? "").trim();
  const code = /^p\s*(?:-\s*)?([0-9]+)$/i.exec(normalizeDigits(query));
  if (!code) return { search: query };
  return { product_code: `P-${code[1].replace(/^0+(?=\d)/, "")}` };
}

export function productCodeForVariant(variant) {
  const product = variant?.product;
  const id = typeof product === "object" ? product?.id : product;
  if (typeof id === "number" && (!Number.isSafeInteger(id) || id <= 0)) return null;
  if (typeof id !== "number" && typeof id !== "string") return null;
  const text = String(id);
  return /^[1-9][0-9]*$/.test(text) ? `P-${text}` : null;
}

// An older backend may ignore the product_code parameter. Never present a
// different product as a matching P-code (e.g. during a staged deployment).
export function validatePosSearchRows(rows, params) {
  if (!Array.isArray(rows)) throw new Error("Invalid product search response.");
  if (params.product_code && rows.some(row => productCodeForVariant(row) !== params.product_code)) {
    throw new Error("Unexpected product code in search results.");
  }
  return rows;
}
