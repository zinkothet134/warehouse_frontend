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

test('bundle bulk edits support 0 and all sizes 3–10, preserve exact selected identities', async () => {
  const {bundleEditPayload, validPackSize} = await import('./bulkStockSelection.js');
  const rows = [{id:1,sku:'P-1',online_wholesale_pack_size:4},{id:101,sku:'P-101',online_wholesale_pack_size:0}];
  for (const n of [0,3,4,5,6,7,8,9,10]) {
    assert.equal(validPackSize(n),true);
    assert.deepEqual(bundleEditPayload(rows,n),{confirmed:true,pack_size:n,rows:[
      {id:1,expected_sku:'P-1',expected_pack_size:4},{id:101,expected_sku:'P-101',expected_pack_size:0}]});
  }
  for (const n of [null,undefined,1,2,11,4.5,'4',false]) {
    assert.equal(validPackSize(n),false);
    assert.throws(()=>bundleEditPayload(rows,n));
  }
  assert.throws(()=>bundleEditPayload([{id:1,sku:'P-1'}],7));
  assert.throws(()=>bundleEditPayload([rows[0],rows[0]],7));
  assert.throws(()=>bundleEditPayload([],7));
});
