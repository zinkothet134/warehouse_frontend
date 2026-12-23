export const MAX_STOCK_IMPORT_ROWS = 500;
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
  const merged = new Map([...selected, ...displayed].map(r => [r.id, r]));
  if (merged.size + pastedCount > MAX_STOCK_IMPORT_ROWS) throw new RangeError('Selection exceeds 500 SKUs.');
  return [...merged.values()];
}

export function normalizeCatalogPrice(value) {
  let text = String(value).trim().replace(/[၀-၉]/g, d => String(d.charCodeAt(0) - 0x1040));
  if (/^[0-9]{1,3}(?:,[0-9]{3})+(?:\.[0-9]{1,2})?$/.test(text)) text = text.replaceAll(',', '');
  return /^[0-9]{1,8}(?:\.[0-9]{1,2})?$/.test(text) ? text : null;
}
