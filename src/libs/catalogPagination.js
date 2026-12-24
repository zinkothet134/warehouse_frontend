// Fetch every result page through the already authenticated tenant API.
// Never follow an absolute URL returned in "next", or silently present a
// partial catalog as complete. Only explicitly unpaginated endpoints may
// return an array.
export async function fetchAllRows(api, endpoint, {
  params = {}, signal, key = "id", allowArray = false,
} = {}) {
  const rows = [];
  const seen = new Set();
  let expected = null;

  const append = (items) => {
    if (!Array.isArray(items)) throw new Error("Invalid catalog response.");
    for (const item of items) {
      const id = item?.[key];
      if (!Number.isSafeInteger(id) || id <= 0 || seen.has(id)) {
        throw new Error("Duplicate or invalid catalog row. Retry.");
      }
      seen.add(id);
      rows.push(item);
    }
  };

  for (let page = 1; ; page += 1) {
    signal?.throwIfAborted();
    const { data } = await api.get(endpoint, {
      params: { ...params, page_size: 100, page },
      signal,
    });
    signal?.throwIfAborted();
    if (Array.isArray(data)) {
      if (!allowArray || page !== 1) throw new Error("Catalog pagination is unavailable.");
      append(data);
      return rows;
    }
    if (!data || !Number.isSafeInteger(data.count) || data.count < 0 ||
        !Array.isArray(data.results) || data.results.length > 100 ||
        !(data.next === null || (typeof data.next === "string" && data.next.length > 0))) {
      throw new Error("Invalid catalog pagination response.");
    }
    if (expected === null) expected = data.count;
    if (expected !== data.count) throw new Error("Catalog changed while loading. Retry.");
    append(data.results);
    if (rows.length > expected || (data.next === null && rows.length !== expected) ||
        (data.next !== null && (!data.results.length || rows.length >= expected))) {
      throw new Error("Incomplete catalog response. Retry.");
    }
    if (data.next === null) return rows;
  }
}

// A fuzzy-search result must never substitute a different item at checkout.
// Exact SKU takes precedence; a barcode is accepted only when unambiguous.
export function exactScannedVariant(rows, value) {
  const normalize = input => String(input ?? "").trim().toLowerCase();
  const code = normalize(value);
  if (!code) return null;
  const skus = rows.filter(row => normalize(row.sku) === code);
  if (skus.length) return skus.length === 1 ? skus[0] : null;
  const barcodes = rows.filter(row => normalize(row.barcode) === code);
  return barcodes.length === 1 ? barcodes[0] : null;
}
