// Currency is kept in integer cents; never use floating-point money arithmetic.
export function cents(value) {
  if (typeof value !== "string" || !/^-?\d+\.\d{2}$/.test(value)) throw new Error("Invalid amount");
  return BigInt(value.replace(".", ""));
}
export function money(value) {
  const n = cents(value);
  const digits = (n < 0n ? -n : n).toString().padStart(3, "0");
  return (n < 0n ? "−" : "") + digits.slice(0, -2).replace(/\B(?=(\d{3})+(?!\d))/g, ",") +
    (digits.endsWith("00") ? "" : "." + digits.slice(-2)) + " MMK";
}
export function todayMyanmar(now = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", {timeZone:"Asia/Yangon",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(now).map(x => [x.type,x.value]));
  return p.year + "-" + p.month + "-" + p.day;
}
export function dateRange(days, now = new Date()) {
  const end = todayMyanmar(now);
  const start = new Date(end + "T00:00:00Z");
  start.setUTCDate(start.getUTCDate() - days + 1);
  return { start: start.toISOString().slice(0,10), end };
}
export const eventKinds = ["PURCHASE","PO_PAYMENT","OPENING_PAYMENT","LEGACY_PO_PAYMENT","PAPER_ADJUSTMENT","RETURN_ALLOWANCE","SUPPLIER_REFUND"];
export function validateStatement(data, supplierId, start, end) {
  if (!data || data.supplier?.id !== supplierId || typeof data.supplier.name !== "string" ||
      typeof data.business_name !== "string" || typeof data.generated_at !== "string" ||
      data.start !== start || data.end !== end || !Array.isArray(data.orders) ||
      !Array.isArray(data.events) || !Array.isArray(data.unverified) ||
      !Array.isArray(data.excluded_payments) || typeof data.balance_mismatch !== "boolean" ||
      !Number.isInteger(data.future_event_count)) throw new Error("Invalid statement");
  const s = data.summary;
  const n = Object.fromEntries(["opening","purchases","payments","po_payments","paper_payments","legacy_paid","paper_adjustments","allowances","refunds","closing","current_due","current_po_due","current_opening_due"].map(k => [k,cents(s[k])]));
  if (n.opening+n.purchases-n.payments-n.legacy_paid+n.paper_adjustments-n.allowances+n.refunds !== n.closing ||
      n.current_po_due+n.current_opening_due !== n.current_due || n.po_payments+n.paper_payments !== n.payments) throw new Error("Unbalanced statement");
  const totals = Object.fromEntries(eventKinds.map(k => [k,0n]));
  for (const e of data.events) {
    if (!eventKinds.includes(e.kind) || e.date < start || e.date > end) throw new Error("Invalid event");
    totals[e.kind] += cents(e.delta);
    if (["PO_PAYMENT","OPENING_PAYMENT"].includes(e.kind) &&
        (!Number.isInteger(e.payment_id) || e.proof_kind !== (e.kind === "PO_PAYMENT" ? "po" : "opening") ||
        typeof e.proof_available !== "boolean")) throw new Error("Invalid payment");
  }
  if (totals.PURCHASE !== n.purchases || -totals.PO_PAYMENT !== n.po_payments ||
      -totals.OPENING_PAYMENT !== n.paper_payments || -totals.LEGACY_PO_PAYMENT !== n.legacy_paid ||
      totals.PAPER_ADJUSTMENT !== n.paper_adjustments || -totals.RETURN_ALLOWANCE !== n.allowances ||
      totals.SUPPLIER_REFUND !== n.refunds) throw new Error("Movement does not match summary");
  for (const po of data.orders) {
    for (const k of ["total","paid","allowance","refund","current_due"]) cents(po[k]);
    if (!Array.isArray(po.items)) throw new Error("Invalid order");
    for (const i of po.items) { cents(i.unit_cost); cents(i.line_total); if (!Number.isInteger(i.quantity)) throw new Error("Invalid quantity"); }
  }
  for (const po of data.unverified) cents(po.total);
  return data;
}

// Verify the response belongs to precisely the requested selection before
// enabling either export. Paper entries are separate and opt-in.
export function validateChoices(data, supplierId) {
  if (data?.supplier_id !== supplierId || !Array.isArray(data.orders)) throw new Error("Invalid choices");
  const ids = new Set();
  for (const po of data.orders) {
    if (!Number.isSafeInteger(po.id) || po.id < 1 || ids.has(po.id) ||
        typeof po.verified !== "boolean" || typeof po.selectable !== "boolean" ||
        po.selectable !== (po.verified && ["ORDERED","RECEIVED"].includes(po.status)) ||
        typeof po.date !== "string" || !Array.isArray(po.products) ||
        po.products.some(p=>typeof p!=="string")) throw new Error("Invalid PO");
    ids.add(po.id);
    cents(po.total);
    if (po.selectable) cents(po.current_due);
    else if (po.current_due !== null) throw new Error("Unverified balance");
  }
  return data.orders;
}
export function filterChoices(orders, search) {
  const q=search.trim().toLowerCase();
  return orders.filter(po=>!q || ["PO #"+po.id, String(po.id), po.date, ...po.products].some(v=>v.toLowerCase().includes(q)));
}
export function validateSelectedStatement(data, supplierId, selectedIds, includeOpening) {
  if (!Array.isArray(selectedIds) || !selectedIds.length || new Set(selectedIds).size!==selectedIds.length ||
      data?.scope !== "selected" || data.includes_paper_balance !== includeOpening ||
      !Array.isArray(data.selected_po_ids) || !Array.isArray(data.orders) ||
      typeof data.start!=="string" || typeof data.end!=="string" || data.start>data.end) throw new Error("Invalid selection");
  const expected = new Set(selectedIds);
  const sameIds = ids => ids.length===expected.size && new Set(ids).size===expected.size && ids.every(id=>expected.has(id));
  if (!sameIds(data.selected_po_ids) || !sameIds(data.orders.map(po=>po.id))) throw new Error("Wrong selected POs");
  validateStatement(data,supplierId,data.start,data.end);
  if (data.unverified.length || data.excluded_payments.length || cents(data.summary.opening)!==0n ||
      data.orders.some(po=>!["ORDERED","RECEIVED"].includes(po.status))) throw new Error("Ineligible PO");
  for (const e of data.events) {
    if (["OPENING_PAYMENT","PAPER_ADJUSTMENT"].includes(e.kind)) {
      if (!includeOpening || e.po_id!=null) throw new Error("Unexpected paper balance");
    } else if (!expected.has(e.po_id)) throw new Error("Unexpected PO event");
  }
  if (!includeOpening && ["current_opening_due","paper_adjustments","paper_payments"].some(k=>cents(data.summary[k])!==0n)) throw new Error("Unexpected paper balance");
  if (data.orders.reduce((n,po)=>n+cents(po.current_due),0n)!==cents(data.summary.current_po_due)) throw new Error("Wrong selected balance");
  const byPO=new Map(data.orders.map(po=>[po.id,{purchase:0n,paid:0n,allowance:0n,refund:0n,purchaseCount:0}]));
  for (const e of data.events) {
    const m=byPO.get(e.po_id);
    if (!m) continue;
    const delta=cents(e.delta);
    if (e.kind==="PURCHASE") {m.purchase+=delta;m.purchaseCount++;}
    else if (e.kind==="PO_PAYMENT"||e.kind==="LEGACY_PO_PAYMENT") m.paid-=delta;
    else if (e.kind==="RETURN_ALLOWANCE") m.allowance-=delta;
    else if (e.kind==="SUPPLIER_REFUND") m.refund+=delta;
  }
  for (const po of data.orders) {
    const m=byPO.get(po.id);
    const due=m.purchase-m.paid-m.allowance+m.refund;
    if (m.purchaseCount!==1 || m.purchase!==cents(po.total) || m.paid!==cents(po.paid) ||
        m.allowance!==cents(po.allowance)||m.refund!==cents(po.refund) ||
        (due<0n?0n:due)!==cents(po.current_due)) throw new Error("PO details do not match movement");
  }
  return data;
}
