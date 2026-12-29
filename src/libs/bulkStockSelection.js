export const MAX_STOCK_IMPORT_ROWS = 2000;
export const MAX_STOCK_IMPORT_FILE = 8 * 1024 * 1024;
export const PRICE_FIELDS = ['cost_price', 'wholesale_price', 'retail_price'];

// Select or deselect only the rows in this result set, retaining choices from
// other searches. Do not silently truncate a selection.
export function toggleDisplayedSelection(selected, displayed, pastedCount = 0) {
  if (!displayed.length) return selected;
  const displayedIds = new Set(displayed.map(r => r.id));
  const previousIds = new Set(selected.map(r => r.id));
  if (displayed.every(r => previousIds.has(r.id))) {
    return selected.filter(r => !displayedIds.has(r.id));
  }
  return mergeStockSelection(selected, displayed, pastedCount);
}

// Add all matches, even when the current visible page is already selected.
export function mergeStockSelection(selected, rows, pastedCount = 0) {
  const merged = new Map([...selected, ...rows].map(r => [r.id, r]));
  if (merged.size + pastedCount > MAX_STOCK_IMPORT_ROWS) throw new RangeError('Selection exceeds the batch limit.');
  return [...merged.values()];
}

function validRows(rows) {
  return Array.isArray(rows) && rows.every(r => r && Number.isSafeInteger(r.id) && r.id > 0 && typeof r.sku === 'string')
    && new Set(rows.map(r => r.id)).size === rows.length;
}

// Fail closed on legacy, partial or malformed API responses. A 100-row
// response must never be interpreted as the whole catalog.
export function catalogPage(data, page) {
  if (!data || !validRows(data.results) || !Number.isSafeInteger(data.count) || data.count < 0
      || data.page !== page || data.page_size !== 100
      || (page > 1 && (page - 1) * data.page_size >= data.count)
      || data.results.length !== Math.max(0, Math.min(data.page_size, data.count - (page - 1) * data.page_size))) {
    throw new Error('Invalid or incomplete catalog page.');
  }
  return data;
}

export function allCatalogRows(data) {
  if (!data || !validRows(data.results) || data.count !== data.results.length
      || data.count > MAX_STOCK_IMPORT_ROWS) throw new Error('Invalid or incomplete catalog results.');
  return data.results;
}

export function normalizeCatalogPrice(value) {
  let text = String(value).trim().replace(/[၀-၉]/g, d => String(d.charCodeAt(0) - 0x1040));
  if (/^[0-9]{1,3}(?:,[0-9]{3})+(?:\.[0-9]{1,2})?$/.test(text)) text = text.replaceAll(',', '');
  return /^[0-9]{1,8}(?:\.[0-9]{1,2})?$/.test(text) ? text : null;
}

export const WHOLESALE_PACK_FIELD = 'online_wholesale_pack_size';
export const WHOLESALE_PACK_SIZES = [0, 3, 4, 5, 6, 7, 8, 9, 10];
export function validPackSize(value) {
  return WHOLESALE_PACK_SIZES.includes(value);
}

export function bundleEditPayload(rows, size) {
  if (!validPackSize(size) || !validRows(rows) || !rows.length || rows.length > MAX_STOCK_IMPORT_ROWS ||
      rows.some(r => !validPackSize(r[WHOLESALE_PACK_FIELD]) || !r.sku)) {
    throw new Error('Refresh the selected SKUs before changing bundle sizes.');
  }
  return { confirmed: true, pack_size: size, rows: rows.map(r => ({
    id: r.id, expected_sku: r.sku, expected_pack_size: r[WHOLESALE_PACK_FIELD],
  })) };
}
