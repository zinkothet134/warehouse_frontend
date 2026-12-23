import test from "node:test";
import assert from "node:assert/strict";
import { supplierPageData, supplierLoadHint, supplierDisplayCount } from "./supplierList.js";
import { my } from "../i18n/my.js";

test("accepts empty, populated, paginated and flat supplier lists", () => {
  assert.deepEqual(supplierPageData({results: [], count: 0}), {rows: [], total: 0, next: false, previous: false});
  const rows = [{id: 1, name: "Example"}];
  assert.deepEqual(supplierPageData({results: rows, count: 12, next: "next", previous: null}), {rows, total: 12, next: true, previous: false});
  assert.equal(supplierPageData(rows).total, 1);
});
test("malformed successful responses cannot be mistaken for zero suppliers", () => {
  for (const data of [null, "<html>Proxy error</html>", {}, {results: {}}, {results: [], count: -1}, {results:[{}], count:0}]) {
    assert.throws(() => supplierPageData(data));
  }
});
test("load errors are differentiated without exposing backend detail", () => {
  const cases = [
    [{code:"ERR_NETWORK"}, false, "No internet connection."],
    [{code:"ECONNABORTED"}, true, "The request timed out."],
    [{response:{status:502,data:{detail:"internal details"}}}, true, "The server is temporarily unavailable."],
    [{response:{status:403}}, true, "You do not have permission"],
    [{response:{status:401}}, true, "Your session may have expired."],
    [{response:{status:429}}, true, "Too many requests."],
    [{code:"ERR_NETWORK"}, true, "Check your internet connection."],
    [new Error("invalid data"), true, "Please retry loading."],
  ];
  for (const [err, online, prefix] of cases) {
    const hint = supplierLoadHint(err, online);
    assert.ok(hint.startsWith(prefix));
    assert.ok(my[hint], "Missing Myanmar translation: " + hint);
    assert.match(my[hint], /[\u1000-\u109f]/);
    assert.ok(!hint.includes("internal details"));
  }
});
test("unknown count is a dash; actual zero stays zero", () => {
  assert.equal(supplierDisplayCount(0, true, null), "—");
  assert.equal(supplierDisplayCount(14, false, "error"), "—");
  assert.equal(supplierDisplayCount(0, false, null), 0);
  assert.equal(supplierDisplayCount(14, false, null), 14);
});
test("built-in load failure strings have Burmese translations", () => {
  for (const key of ["Unable to load suppliers.", "Retry loading", "Failed to load customers. Please try again.",
    "Failed to load warehouse locations.", "Failed to load product details.", "Failed to load order history.",
    "Failed to load purchase orders. Please try again.", "Failed to load staff list. Please confirm the staff API endpoint is available.",
    "Failed to load data for the form.", "Failed to load location details. It may have been deleted.",
    "Could not load product import history.", "Could not load import history.", "Could not load warehouses.",
    "Unable to load post history.", "Unable to load Viber settings.", "Unable to load products.", "Unable to load selected product."]) {
      assert.ok(my[key], "Missing Myanmar translation: " + key);
      assert.match(my[key], /[\u1000-\u109f]/);
  }
});
