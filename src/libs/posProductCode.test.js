import test from "node:test";
import assert from "node:assert/strict";
import { posSearchParams, productCodeForVariant, validatePosSearchRows } from "./posProductCode.js";

test("P-50 and convenient formats map to an exact product-code parameter", () => {
  for (const value of ["P-50", " p-050 ", "P50", "p 50", "P - 50", "P-၅၀"]) {
    assert.deepEqual(posSearchParams(value), { product_code:"P-50" });
  }
  assert.deepEqual(posSearchParams("P-500"), { product_code:"P-500" });
});
test("existing product, sku, barcode and attribute searches still use search", () => {
  for (const query of ["Top Sun", "ဖိနပ်", "IND-FOO-P-50", "1234567", "P-50 red", ""]) {
    assert.deepEqual(posSearchParams(query), { search:query });
  }
});
test("display parent product code, never variant ID", () => {
  assert.equal(productCodeForVariant({id:123,product:50}),"P-50");
  assert.equal(productCodeForVariant({id:123,product:{id:50}}),"P-50");
  assert.equal(productCodeForVariant({id:123,product:"50"}),"P-50");
  for(const product of [null, undefined, 0, -1, {}, "invalid", Number.MAX_SAFE_INTEGER+1]) {
    assert.equal(productCodeForVariant({id:123,product}),null);
  }
});
test("only variants from P-50 can populate the search, including multiple SKUs", () => {
  const rows=[{id:505,product:50,sku:"RED"},{id:506,product:50,sku:"BLUE"}];
  assert.deepEqual(validatePosSearchRows(rows,posSearchParams("P-50")),rows);
  assert.deepEqual(validatePosSearchRows([],posSearchParams("P-50")),[]);
  assert.throws(()=>validatePosSearchRows([...rows,{id:50,product:500}],posSearchParams("P-50")));
  assert.throws(()=>validatePosSearchRows([{id:50}],posSearchParams("P-50")));
  assert.deepEqual(validatePosSearchRows([{id:2,product:20}],posSearchParams("red")),[{id:2,product:20}]);
});
