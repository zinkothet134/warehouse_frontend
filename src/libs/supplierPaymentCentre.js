// Exact integer cents, no implicit rounding and no automatic PO allocation.
export const METHODS = ["CASH", "BANK", "KPAY", "AYA_PAY", "CARD", "OTHER"];
export const ZERO = "0.00";
export function parseMoney(value, maxWholeDigits = 16) {
  const raw = String(value ?? "").trim().replace(/[၀-၉]/g, c => String(c.charCodeAt(0) - 0x1040));
  if (!raw) return 0n;
  if (!/^(\d+)(\.\d{1,2})?$/.test(raw)) throw new Error("amount");
  const [whole, fraction = ""] = raw.split(".");
  if (whole.replace(/^0+/, "").length > maxWholeDigits) throw new Error("amount");
  return BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"));
}
export function decimal(n) {
  const neg = n < 0n;
  const digits = (neg ? -n : n).toString().padStart(3, "0");
  return (neg ? "-" : "") + digits.slice(0, -2) + "." + digits.slice(-2);
}
export function display(n) {
  const raw = typeof n === "bigint" ? decimal(n) : decimal(parseMoney(n, 18));
  const [whole, fraction] = raw.split(".");
  return whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",") + (fraction === "00" ? "" : "." + fraction) + " MMK";
}
export function validateCentre(data, supplierId) {
  if (data?.supplier_id !== supplierId || !/^\d{4}-\d{2}-\d{2}$/.test(data.today) ||
      !Array.isArray(data.orders) || !Array.isArray(data.history) || typeof data.has_next !== "boolean" ||
      typeof data.opening_due !== "string" || !Number.isInteger(data.unverified_count)) throw new Error("response");
  parseMoney(data.opening_due, 10);
  const ids = new Set();
  for (const po of data.orders) {
    if (!Number.isSafeInteger(po.id) || ids.has(po.id) || !Array.isArray(po.products) || typeof po.due !== "string" || parseMoney(po.due, 18) <= 0n) throw new Error("response");
    ids.add(po.id);
  }
  for (const h of data.history) {
    if (!Number.isSafeInteger(h.id) || !METHODS.includes(h.method) || !Array.isArray(h.po_allocations) || typeof h.proof_available !== "boolean") throw new Error("response");
    const sum = h.po_allocations.reduce((s, p) => s + parseMoney(p.amount, 12), parseMoney(h.opening_amount, 10));
    if (sum !== parseMoney(h.total_amount) || sum <= 0n) throw new Error("response");
  }
  return data;
}
export function allocationTotal(draft) {
  return Object.values(draft.allocations).reduce((s, value) => s + parseMoney(value, 12), parseMoney(draft.opening, 10));
}
export function buildPaymentRequest(snapshot, draft, requestId) {
  const total = parseMoney(draft.total);
  if (total <= 0n) throw new Error("total");
  if (!METHODS.includes(draft.method) || !/^\d{4}-\d{2}-\d{2}$/.test(draft.date) || draft.date > snapshot.today) throw new Error("date");
  const opening = parseMoney(draft.opening, 10);
  if (opening > parseMoney(snapshot.opening_due, 10)) throw new Error("over");
  if (opening > 0n && draft.date !== snapshot.today) throw new Error("opening_date");
  const rows = [];
  const byId = new Map(snapshot.orders.map(po => [String(po.id), po]));
  for (const [id, raw] of Object.entries(draft.allocations)) {
    const amount = parseMoney(raw, 12);
    if (!amount) continue;
    const po = byId.get(id);
    if (!po || amount > parseMoney(po.due, 18)) throw new Error("over");
    rows.push({po_id: po.id, amount: decimal(amount), expected_due: po.due});
  }
  if (rows.length > 500) throw new Error("limit");
  if (opening + rows.reduce((s, r) => s + parseMoney(r.amount, 12), 0n) !== total) throw new Error("mismatch");
  if (draft.reference.trim().length > 100 || draft.notes.trim().length > 1000) throw new Error("text");
  return {request_id:requestId, total_amount:decimal(total), method:draft.method, paid_on:draft.date,
    external_reference:draft.reference.trim(), notes:draft.notes.trim(), po_allocations:rows.sort((a,b)=>a.po_id-b.po_id),
    opening_amount:decimal(opening), expected_opening_due:snapshot.opening_due};
}
export function newRequestId(cryptoObject = globalThis.crypto) {
  if (cryptoObject?.randomUUID) return cryptoObject.randomUUID();
  const bytes = cryptoObject.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64; bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, n => n.toString(16).padStart(2,"0")).join("");
  return [hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join("-");
}
export function paymentForm(payload, file) {
  const form = new FormData();
  form.append("payload", JSON.stringify(payload));
  if (file) form.append("image", file);
  return form;
}
