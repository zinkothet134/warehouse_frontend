import test from "node:test";
import assert from "node:assert/strict";
import { requestPriceList, priceListFilename, priceListError } from "./priceListDownload.js";

test("requests one full tenant export in the chosen language", async () => {
  const data = new Blob([new Uint8Array([80, 75, 3, 4, 1, 2])], {type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"});
  const api = {get: async (path, options) => {
    assert.equal(path, "products/price-list/export/");
    assert.deepEqual(options.params, {lang: "my"});
    assert.equal(options.responseType, "blob");
    assert.equal(options.timeout, 60000);
    return {data};
  }};
  assert.equal(await requestPriceList(api, "my"), data);
});

test("does not download HTML or invalid ZIP data as Excel", async () => {
  for (const data of [
    new Blob(["<html>Error</html>"], {type: "text/html"}),
    new Blob(["Error"], {type: "application/octet-stream"}),
    new Blob([]),
  ]) await assert.rejects(requestPriceList({get: async () => ({data})}, "en"), /Invalid price workbook/);
});

test("descriptive error categories and file name", () => {
  assert.equal(priceListError({response:{status:403}}), "permission");
  assert.equal(priceListError({response:{status:404}}), "unavailable");
  assert.equal(priceListError({response:{status:502}}), "connection");
  assert.equal(priceListError({code:"ERR_NETWORK"}), "connection");
  assert.equal(priceListError(new Error("bad response")), "failed");
  assert.equal(priceListFilename(new Date(2026, 11, 23)), "chue-price-list-2026-12-23.xlsx");
});
