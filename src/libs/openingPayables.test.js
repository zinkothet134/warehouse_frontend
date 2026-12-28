import { test } from "node:test";
import assert from "node:assert/strict";
import { openingCents, sumOpeningCents, payableDisplay } from "./openingPayables.js";

test("opening balance sums exact cents separately from PO totals", () => {
  assert.equal(sumOpeningCents([{ opening_balance_due: "100000.01", po_balance_due: "50000.00", total_payable: "150000.01" }, { opening_balance_due: "200000.09" }]), 30000010);
});
test("missing or malformed opening balances never display as zero", () => {
  for (const value of [undefined, null, "", "bad", "-1", "1.001", "1e3"]) {
    assert.throws(() => openingCents({ opening_balance_due: value }));
    assert.equal(payableDisplay(value), "—");
  }
  assert.equal(openingCents({ opening_balance_due: "0.00" }), 0);
  assert.equal(payableDisplay("0.00"), "0 MMK");
});
test("paper balance display preserves decimals and thousands", () => {
  assert.equal(payableDisplay("1250000.50"), "1,250,000.5 MMK");
  assert.equal(openingCents({ opening_balance_due: "9999999999.99" }), 999999999999);
});

test("admin route uses the same tenant API origin and no credentials", async () => {
  const { supplierAdminURL } = await import("./openingPayables.js");
  assert.equal(supplierAdminURL("https://api-machawsu.chuefamily.online/api/", 11), "https://api-machawsu.chuefamily.online/admin/purchasing/supplier/11/opening-balance/");
  assert.equal(supplierAdminURL("http://storea.localhost:8000/api/", 3), "http://storea.localhost:8000/admin/purchasing/supplier/3/opening-balance/");
  assert.equal(supplierAdminURL("https://api.chuefamily.online/api/", "../other"), null);
  assert.equal(supplierAdminURL("https://secret:pass@example.test/api/", 1), null);
});
