import test from 'node:test';
import assert from 'node:assert/strict';
import { toggleDisplayedSelection, normalizeCatalogPrice, MAX_STOCK_IMPORT_ROWS } from './bulkStockSelection.js';

test('select displayed rows without losing selections from previous searches', () => {
  const untouched = {id:1}, a = {id:2}, b = {id:3};
  assert.deepEqual(toggleDisplayedSelection([untouched,a],[a,b]),[untouched,a,b]);
  assert.deepEqual(toggleDisplayedSelection([untouched,a,b],[a,b]),[untouched]);
  assert.deepEqual(toggleDisplayedSelection([untouched],[]),[untouched]);
});

test('selection does not duplicate rows or exceed the server limit', () => {
  const existing = Array.from({length:MAX_STOCK_IMPORT_ROWS-1},(_,i)=>({id:i}));
  assert.throws(()=>toggleDisplayedSelection(existing,[{id:999},{id:1000}]),RangeError);
  assert.throws(()=>toggleDisplayedSelection(existing,[{id:999}],1),RangeError);
  assert.equal(toggleDisplayedSelection(existing,[{id:0},{id:999}]).length,500);
  assert.equal(toggleDisplayedSelection(existing,[{id:0}],100).length,498);
});

test('price input supports Myanmar digits, comma groups, zero, and exact decimal cents', () => {
  for (const [input,expected] of [['၀','0'],['၁၀,၀၀၀.၅၀','10000.50'],[' 6500 ','6500'],['99,999,999.99','99999999.99']]) {
    assert.equal(normalizeCatalogPrice(input),expected);
  }
  for (const input of ['', '1e4', '2.345', '100000000', '-1', 'NaN', '1,00', '12abc', '=2+3']) {
    assert.equal(normalizeCatalogPrice(input),null);
  }
});
