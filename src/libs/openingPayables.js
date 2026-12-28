// Monetary strings from the API, never turn missing balances into zero.
export function openingCents(row) {
  const raw = row?.opening_balance_due;
  if (raw === null || raw === undefined || !/^\d+(?:\.\d{1,2})?$/.test(String(raw))) {
    throw new Error("Opening balance unavailable; verify the backend version.");
  }
  const [whole, fraction = ""] = String(raw).split(".");
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  if (!Number.isSafeInteger(cents)) throw new Error("Opening balance outside supported range.");
  return cents;
}

export function sumOpeningCents(rows) {
  const total = rows.reduce((sum, row) => sum + openingCents(row), 0);
  if (!Number.isSafeInteger(total)) throw new Error("Opening balance total outside supported range.");
  return total;
}

export function payableDisplay(value) {
  if (value === null || value === undefined || !/^\d+(?:\.\d{1,2})?$/.test(String(value))) return "—";
  const number = Number(value);
  if (!Number.isFinite(number) || !Number.isSafeInteger(Math.round(number * 100))) return "—";
  return `${number.toLocaleString("en-US", { maximumFractionDigits: 2 })} MMK`;
}

// Same tenant origin as the authenticated API, never embed credentials.
export function supplierAdminURL(baseURL, id) {
  if (!/^\d+$/.test(String(id))) return null;
  try {
    const url = new URL(baseURL);
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) return null;
    return new URL(`/admin/purchasing/supplier/${id}/opening-balance/`, url).href;
  } catch {
    return null;
  }
}
