import test from 'node:test';
import assert from 'node:assert/strict';
import { toggleDisplayedSelection, mergeStockSelection, catalogPage, allCatalogRows, normalizeCatalogPrice, MAX_STOCK_IMPORT_ROWS } from './bulkStockSelection.js';

test('select displayed rows without losing selections from previous searches', () => {
  const untouched = {id:1}, a = {id:2}, b = {id:3};
  assert.deepEqual(toggleDisplayedSelection([untouched,a],[a,b]),[untouched,a,b]);
  assert.deepEqual(toggleDisplayedSelection([untouched,a,b],[a,b]),[untouched]);
  assert.deepEqual(toggleDisplayedSelection([untouched],[]),[untouched]);
});

test('selection does not duplicate rows or exceed the server limit', () => {
  const existing = Array.from({length:MAX_STOCK_IMPORT_ROWS-1},(_,i)=>({id:i}));
  assert.throws(()=>toggleDisplayedSelection(existing,[{id:MAX_STOCK_IMPORT_ROWS},{id:MAX_STOCK_IMPORT_ROWS+1}]),RangeError);
  assert.throws(()=>toggleDisplayedSelection(existing,[{id:MAX_STOCK_IMPORT_ROWS}],1),RangeError);
  assert.equal(toggleDisplayedSelection(existing,[{id:0},{id:MAX_STOCK_IMPORT_ROWS}]).length,MAX_STOCK_IMPORT_ROWS);
  assert.equal(toggleDisplayedSelection(existing,[{id:0}],100).length,MAX_STOCK_IMPORT_ROWS-2);
});

test('price input supports Myanmar digits, comma groups, zero, and exact decimal cents', () => {
  for (const [input,expected] of [['၀','0'],['၁၀,၀၀၀.၅၀','10000.50'],[' 6500 ','6500'],['99,999,999.99','99999999.99']]) {
    assert.equal(normalizeCatalogPrice(input),expected);
  }
  for (const input of ['', '1e4', '2.345', '100000000', '-1', 'NaN', '1,00', '12abc', '=2+3']) {
    assert.equal(normalizeCatalogPrice(input),null);
  }
});

test('select all 501 catalog matches across six pages, and keep other selections', () => {
  const rows = Array.from({length:501}, (_, i) => ({id: i + 1, sku: 'SKU-' + (i + 1)}));
  const first = catalogPage({results: rows.slice(0, 100), count: 501, page: 1, page_size: 100}, 1);
  const last = catalogPage({results: rows.slice(500), count: 501, page: 6, page_size: 100}, 6);
  assert.equal(first.results.length, 100);
  assert.equal(last.results.length, 1);
  const previous = [{id: 9999, sku: 'OTHER'}, ...first.results];
  const all = allCatalogRows({results: rows, count: 501});
  const selected = mergeStockSelection(previous, all);
  assert.equal(selected.length, 502);
  assert.equal(mergeStockSelection(selected, all).length, 502);
  assert.equal(toggleDisplayedSelection(selected, last.results).length, 501);
});

test('reject legacy, truncated, duplicate, malformed and overflowing all-results responses', () => {
  const rows = [{id:1, sku:'A'}, {id:2, sku:'B'}];
  assert.throws(() => catalogPage(rows, 1));
  assert.throws(() => catalogPage({results:rows, count:101, page:1, page_size:100}, 1));
  assert.throws(() => allCatalogRows(rows));
  assert.throws(() => allCatalogRows({results:rows, count:101}));
  assert.throws(() => allCatalogRows({results:[rows[0],rows[0]], count:2}));
  assert.throws(() => allCatalogRows({results:[null], count:1}));
  const full = Array.from({length:MAX_STOCK_IMPORT_ROWS}, (_, i) => ({id:i+1, sku:'S-'+i}));
  assert.equal(mergeStockSelection([], allCatalogRows({results:full, count:full.length})).length, MAX_STOCK_IMPORT_ROWS);
  assert.throws(() => mergeStockSelection(full, [{id:MAX_STOCK_IMPORT_ROWS+1, sku:'EXTRA'}]), RangeError);
  assert.throws(() => allCatalogRows({results:[...full,{id:MAX_STOCK_IMPORT_ROWS+1, sku:'EXTRA'}], count:full.length+1}));
});
