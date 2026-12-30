import { useEffect, useState } from "react";
import { jwtDecode } from "jwt-decode";
import { PT as T, usePT } from "./PurchaseTranslate";
import api from "../../libs/api";
import { useLanguage } from "../../i18n/LanguageContext";
import SupplierReplacementPanel from "./SupplierReplacementPanel";

const list = (payload) => Array.isArray(payload?.results) ? payload.results : Array.isArray(payload) ? payload : [];
const fmt = (value) => value === null || value === undefined ? "—" : `${Number(value).toLocaleString("en-US", {minimumFractionDigits: 2, maximumFractionDigits: 2})} MMK`;
const dateToday = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
};
const newReference = () => `SUP-${crypto.randomUUID()}`;
const validMoney = (raw, allowZero = false) => {
  if (!/^\d+(?:\.\d{1,2})?$/.test(String(raw).trim())) return false;
  const value = Number(raw);
  return Number.isFinite(value) && Number.isSafeInteger(Math.round(value * 100)) && (allowZero ? value >= 0 : value > 0);
};
const isAdminAccount = () => {
  try {
    const jwt = localStorage.getItem("access");
    return Boolean(jwt && jwtDecode(jwt).role === "ADMIN");
  } catch { return false; }
};
const extractError = (err) => {
  const data = err.response?.data;
  if (typeof data?.detail === "string") return data.detail;
  if (data && typeof data === "object") {
    return Object.entries(data).map(([key, value]) =>
      `${key}: ${Array.isArray(value) ? value.map(x => typeof x === "string" ? x : JSON.stringify(x)).join(", ") : String(value)}`
    ).join(" · ");
  }
  return err.message || "Request failed. Recheck the order before retrying.";
};

export default function PurchaseOrderFinanceModal({ orderId, onClose, onUpdated, initialTab = "payments" }) {
  const t = usePT();
  const { language } = useLanguage();
  const isAdmin = isAdminAccount(); // The backend also checks the authenticated role.
  const [order, setOrder] = useState(null);
  const [locations, setLocations] = useState([]);
  const [activeTab, setActiveTab] = useState(initialTab);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [payment, setPayment] = useState({ amount: "", method: "CASH", paid_on: dateToday(), reference: newReference(), notes: "" });
  const [opening, setOpening] = useState({ previously_paid: "0", notes: "", confirmed: false });
  const [returnForm, setReturnForm] = useState({ purchase_order_item: "", quantity: "1", reason: "DAMAGED", notes: "" });
  const [dispatchFor, setDispatchFor] = useState(null);
  const [dispatchForm, setDispatchForm] = useState({ location: "", confirm_stock_from_order: false, confirm_goods_dispatched: false, notes: "" });

  const refresh = async () => {
    const response = await api.get(`purchasing/purchase-orders/${orderId}/`);
    setOrder(response.data);
    onUpdated?.(response.data);
  };

  useEffect(() => {
    if (!orderId) return undefined;
    let active = true;
    setLoading(true);
    Promise.all([
      api.get(`purchasing/purchase-orders/${orderId}/`),
      api.get("inventory/locations/"),
    ]).then(([detail, inventory]) => {
      if (!active) return;
      setOrder(detail.data);
      setLocations(list(inventory.data).filter(x => x.is_active !== false));
    }).catch((err) => { if (active) setError(extractError(err)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [orderId]);

  const createPayment = async (e) => {
    e.preventDefault();
    setError(""); setNotice("");
    if (!isAdmin) return setError("Only Admin users may record supplier payments.");
    if (!order.payment_tracking_verified) return setError("Verify the opening balance first.");
    if (!validMoney(payment.amount) || Number(payment.amount) > Number(order.balance_due)) {
      return setError("Enter a payment greater than zero and not exceeding the balance due.");
    }
    setSaving(true);
    try {
      const payload = { ...payment, amount: Number(payment.amount).toFixed(2) };
      await api.post(`purchasing/purchase-orders/${orderId}/payments/`, payload);
      await refresh();
      setPayment({ amount: "", method: "CASH", paid_on: dateToday(), reference: newReference(), notes: "" });
      setNotice("Supplier payment saved.");
    } catch (err) {
      setError(`${extractError(err)} Check payment history before retrying. The same reference will be reused.`);
    } finally { setSaving(false); }
  };

  const verifyOpening = async (e) => {
    e.preventDefault();
    setError(""); setNotice("");
    if (!isAdmin || !opening.confirmed) return setError("An Admin must confirm the historical amount.");
    if (!validMoney(opening.previously_paid, true) || Number(opening.previously_paid) > Number(order.total_amount)) {
      return setError("Previously paid amount cannot exceed the purchase total.");
    }
    setSaving(true);
    try {
      await api.post(`purchasing/purchase-orders/${orderId}/verify-opening/`, {
        confirmed: true,
        previously_paid: Number(opening.previously_paid).toFixed(2),
        notes: opening.notes,
      });
      await refresh();
      setNotice("Historical payment balance verified.");
    } catch (err) { setError(extractError(err)); }
    finally { setSaving(false); }
  };

  const createReturn = async (e) => {
    e.preventDefault();
    setError(""); setNotice("");
    if (!isAdmin) return setError("Only Admin users may request supplier returns.");
    const item = order.items?.find(x => String(x.id) === String(returnForm.purchase_order_item));
    const qty = Number(returnForm.quantity);
    const previouslyRequested = (order.return_requests || []).filter(x =>
      String(x.purchase_order_item) === String(item?.id) && x.status !== "CANCELLED"
    ).reduce((sum, x) => sum + Number(x.quantity), 0);
    if (!item || !Number.isSafeInteger(qty) || qty < 1 || qty > Number(item.quantity) - previouslyRequested) {
      return setError("Select an item and enter a return quantity within the remaining quantity.");
    }
    setSaving(true);
    try {
      await api.post(`purchasing/purchase-orders/${orderId}/returns/`, {
        purchase_order_item: Number(item.id),
        quantity: qty,
        reason: returnForm.reason,
        notes: returnForm.notes,
      });
      await refresh();
      setReturnForm({ purchase_order_item: "", quantity: "1", reason: "DAMAGED", notes: "" });
      setNotice("Return request saved. Stock has not been deducted yet.");
    } catch (err) { setError(extractError(err)); }
    finally { setSaving(false); }
  };

  const dispatchReturn = async (e) => {
    e.preventDefault();
    setError(""); setNotice("");
    if (!isAdmin) return setError("Only Admin users may dispatch supplier returns.");
    if (!dispatchForm.location || !dispatchForm.confirm_stock_from_order || !dispatchForm.confirm_goods_dispatched) {
      return setError("Select the source warehouse and confirm both stock provenance and physical dispatch.");
    }
    setSaving(true);
    try {
      await api.post(`purchasing/purchase-orders/${orderId}/returns/${dispatchFor.id}/dispatch/`, {
        location: Number(dispatchForm.location),
        confirm_stock_from_order: true,
        confirm_goods_dispatched: true,
        notes: dispatchForm.notes,
      });
      await refresh();
      setDispatchFor(null);
      setDispatchForm({ location: "", confirm_stock_from_order: false, confirm_goods_dispatched: false, notes: "" });
      setNotice("Return dispatched. Inventory deducted once; supplier balance is unchanged.");
    } catch (err) { setError(`${extractError(err)} Confirm dispatch history before retrying.`); }
    finally { setSaving(false); }
  };

  if (!orderId) return null;

  return (
    <div style={s.backdrop} role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget && !saving) onClose(); }}>
      <section role="dialog" aria-modal="true" aria-label={t("Supplier Payments & Returns")} style={s.modal}>
        <header style={s.header}>
          <div>
            <h2 style={s.title}><T text="Supplier Payments & Returns" /> · PO #{orderId}</h2>
            <p style={s.muted}>{order?.supplier_name || ""}</p>
          </div>
          <button type="button" style={s.close} onClick={onClose} disabled={saving} aria-label={t("Close")}>×</button>
        </header>
        {loading ? <p style={s.section}><T text="Loading order details..." /></p> : !order ? (
          <div style={s.section} role="alert">{error || "Unable to load purchase order."}</div>
        ) : (
          <div style={s.body}>
            <div style={s.summary}>
              <div><small><T text="Total Purchase Amount" /></small><strong>{fmt(order.total_amount)}</strong></div>
              <div><small><T text="Amount Paid" /></small><strong>{order.payment_tracking_verified ? fmt(order.amount_paid) : "—"}</strong></div>
              {Number(order.return_allowance)>0&&<><div><small>{language === "my" ? "ပြန်အပ်ပစ္စည်းတန်ဖိုး (ကျပ်)" : "Return allowance (MMK)"}</small><strong>{fmt(order.return_allowance)}</strong></div><div><small>{language === "my" ? "ပြင်ဆင်ပြီး စုစုပေါင်းငွေ" : "Adjusted total"}</small><strong>{fmt(order.adjusted_total)}</strong></div><div><small>{language === "my" ? "ပြန်ရငွေ" : "Refund received"}</small><strong>{fmt(order.refund_received)}</strong></div><div><small>{language === "my" ? "အသားတင် ပေးချေငွေ" : "Net paid"}</small><strong>{fmt(order.net_paid)}</strong></div></>}
              <div><small><T text="Outstanding Balance" /></small><strong style={{color: "#b91c1c"}}>{fmt(order.balance_due)}</strong></div>
              <div><small><T text="Payment Status" /></small><strong><T text={order.payment_status || "UNVERIFIED"} /></strong></div>
            </div>
            {order.payment_due_date && <p style={s.muted}><T text="Payment Due Date" />: {order.payment_due_date}</p>}
            {notice && <div style={s.success} role="status">{notice}</div>}
            {error && <div style={s.error} role="alert">{error}</div>}
            {!isAdmin && <p style={s.hint}><T text="Only Admin users can record payments and returns." /></p>}
            <nav style={s.tabs}>
              <button type="button" style={activeTab === "payments" ? s.activeTab : s.tab} disabled={saving} onClick={() => setActiveTab("payments")}><T text="Supplier Payments" /></button>
              <button type="button" style={activeTab === "returns" ? s.activeTab : s.tab} disabled={saving} onClick={() => setActiveTab("returns")}><T text="Supplier Returns" /></button>
              {isAdmin && <button type="button" disabled={saving} style={activeTab === "replacements" ? s.activeTab : s.tab} onClick={() => setActiveTab("replacements")}>{language === "my" ? "လဲပေးပစ္စည်း လက်ခံရန်" : "Supplier Replacements"}</button>}
            </nav>
            {activeTab === "replacements" && isAdmin && <SupplierReplacementPanel key={orderId} orderId={orderId} saving={saving} setSaving={setSaving} onUpdated={refresh} />}
            {activeTab === "payments" && (
              <div style={s.section}>
                {!order.payment_tracking_verified ? (
                  <form onSubmit={verifyOpening} style={s.form}>
                    <strong><T text="Verify Old Purchase Order" /></strong>
                    <p style={s.hint}><T text="Old purchase orders need an administrator to confirm how much was already paid. This is not a new transfer." /></p>
                    <label><T text="Previously Paid (MMK)" />
                      <input style={s.input} type="number" min="0" step="0.01" required disabled={saving || !isAdmin} value={opening.previously_paid}
                        onChange={(e) => setOpening(prev => ({ ...prev, previously_paid: e.target.value }))} />
                    </label>
                    <label><T text="Notes" />
                      <textarea style={s.input} disabled={saving || !isAdmin} value={opening.notes} onChange={e => setOpening(prev => ({ ...prev, notes: e.target.value }))}/>
                    </label>
                    <label style={s.checkbox}><input type="checkbox" checked={opening.confirmed} disabled={saving || !isAdmin}
                      onChange={e => setOpening(prev => ({ ...prev, confirmed: e.target.checked }))} />
                      <T text="I verified previous supplier payments against records." />
                    </label>
                    <button style={s.primary} disabled={saving || !isAdmin || !opening.confirmed} type="submit"><T text="Confirm Opening Balance" /></button>
                  </form>
                ) : (
                  <>
                    {Number(order.balance_due) > 0 && order.status !== "CANCELLED" && isAdmin && (
                      <form onSubmit={createPayment} style={s.form}>
                        <strong><T text="Record Supplier Payment" /></strong>
                        <div style={s.grid}>
                          <label><T text="Payment Amount (MMK)" />
                            <input style={s.input} type="number" min="0.01" step="0.01" required disabled={saving} value={payment.amount} onChange={e => setPayment(prev => ({ ...prev, amount: e.target.value }))}/>
                          </label>
                          <label><T text="Payment Method" />
                            <select style={s.input} value={payment.method} disabled={saving} onChange={e => setPayment(prev => ({ ...prev, method: e.target.value }))}>
                              <option value="CASH"><T text="Cash" /></option><option value="BANK"><T text="Bank Transfer" /></option><option value="KPAY">KPay</option><option value="AYA_PAY">AYA Pay</option>
                              <option value="CARD"><T text="Card" /></option><option value="OTHER"><T text="Other" /></option>
                            </select>
                          </label>
                          <label><T text="Payment Date" />
                            <input style={s.input} type="date" value={payment.paid_on} disabled={saving} required onChange={e => setPayment(prev => ({ ...prev, paid_on: e.target.value }))}/>
                          </label>
                          <label><T text="Payment Reference" />
                            <input style={s.input} value={payment.reference} disabled={saving} onChange={e => setPayment(prev => ({ ...prev, reference: e.target.value }))} required />
                          </label>
                        </div>
                        <label><T text="Notes" /><textarea style={s.input} value={payment.notes} disabled={saving} onChange={e => setPayment(prev => ({ ...prev, notes: e.target.value }))}/></label>
                        <button style={s.primary} disabled={saving} type="submit">{saving ? t("Saving...") : t("Record Supplier Payment")}</button>
                        <p style={s.hint}><T text="Keep the same payment reference if the network fails. Check history before retrying." /></p>
                      </form>
                    )}
                  </>
                )}
                <h3 style={s.subheading}><T text="Payment History" /></h3>
                {(order.payments || []).length === 0 ? <p style={s.muted}><T text="No supplier payments recorded." /></p> : (
                  <div style={s.tableScroll}><table style={s.table}><thead><tr>
                    <th><T text="Date" /></th><th><T text="Amount" /></th><th><T text="Payment Method" /></th><th><T text="Payment Reference" /></th>
                  </tr></thead><tbody>{order.payments.map(p => <tr key={p.id}>
                    <td>{p.paid_on}</td><td>{fmt(p.amount)}{p.is_opening_record ? " (opening)" : ""}</td><td>{p.method}</td><td>{p.reference}</td>
                  </tr>)}</tbody></table></div>
                )}
              </div>
            )}
            {activeTab === "returns" && (
              <div style={s.section}>
                <p style={s.hint}><T text="A return request does not affect stock or supplier balance. Dispatch deducts stock once. Supplier credit/refund settlement is not yet supported." /></p>
                {isAdmin && ["ORDERED", "RECEIVED"].includes(order.status) && (
                  <form onSubmit={createReturn} style={s.form}>
                    <strong><T text="Request Return to Supplier" /></strong>
                    <div style={s.grid}>
                      <label><T text="Footwear Item" />
                        <select style={s.input} required disabled={saving} value={returnForm.purchase_order_item} onChange={e => setReturnForm(prev => ({ ...prev, purchase_order_item: e.target.value }))}>
                          <option value=""><T text="Select footwear item" /></option>
                          {(order.items || []).map(item => <option key={item.id} value={item.id}>{item.variant_sku || `Item #${item.id}`} · ID {item.id} · {item.quantity} pcs</option>)}
                        </select>
                      </label>
                      <label><T text="Return Quantity" />
                        <input style={s.input} type="number" min="1" step="1" required disabled={saving} value={returnForm.quantity} onChange={e => setReturnForm(prev => ({ ...prev, quantity: e.target.value }))}/>
                      </label>
                      <label><T text="Return Reason" />
                        <select style={s.input} value={returnForm.reason} disabled={saving} onChange={e => setReturnForm(prev => ({ ...prev, reason: e.target.value }))}>
                          <option value="DAMAGED"><T text="Damaged or Defective" /></option><option value="WRONG_SIZE"><T text="Wrong Size" /></option>
                          <option value="WRONG_PRODUCT"><T text="Wrong Product" /></option><option value="OTHER"><T text="Other" /></option>
                        </select>
                      </label>
                    </div>
                    <label><T text="Notes" /><textarea style={s.input} value={returnForm.notes} disabled={saving} onChange={e => setReturnForm(prev => ({ ...prev, notes: e.target.value }))}/></label>
                    <button type="submit" style={s.primary} disabled={saving}><T text="Save Return Request" /></button>
                  </form>
                )}
                <h3 style={s.subheading}><T text="Return History" /></h3>
                {(order.return_requests || []).length === 0 ? <p style={s.muted}><T text="No supplier returns recorded." /></p> :
                  (order.return_requests || []).map(claim => {
                    const item = (order.items || []).find(x => x.id === claim.purchase_order_item);
                    return <div key={claim.id} style={s.returnCard}>
                      <div><strong>#{claim.id} · {item?.variant_sku || `Item #${claim.purchase_order_item}`}</strong> — {claim.quantity} pcs</div>
                      <div style={s.muted}><T text={claim.reason} /> · <T text={claim.status} /> · {fmt(claim.estimated_value)}</div>
                      {claim.notes && <p style={s.muted}>{claim.notes}</p>}
                      {claim.dispatch && <p style={s.muted}><T text="Dispatched from" />: {claim.dispatch.location_name || claim.dispatch.location} · {claim.dispatch.processed_at?.slice(0, 10)}</p>}
                      {isAdmin && order.status === "RECEIVED" && claim.status === "REQUESTED" && !claim.dispatch && (
                        <button type="button" style={s.secondary} disabled={saving} onClick={() => {setDispatchFor(claim); setError(""); setDispatchForm({location: "",confirm_stock_from_order: false,confirm_goods_dispatched: false,notes: ""});}}><T text="Confirm Return Dispatch" /></button>
                      )}
                    </div>;
                  })}
                {dispatchFor && <form onSubmit={dispatchReturn} style={s.form}>
                  <strong><T text="Confirm Physical Return" /> #{dispatchFor.id}</strong>
                  <p style={s.hint}><T text="Verify the chosen stock location contains goods from this purchase order before deducting stock." /></p>
                  <label><T text="Warehouse Location" />
                    <select style={s.input} required value={dispatchForm.location} disabled={saving} onChange={e => setDispatchForm(prev => ({...prev, location: e.target.value}))}>
                      <option value=""><T text="Select warehouse location" /></option>
                      {locations.map(x => <option value={x.id} key={x.id}>{x.name}</option>)}
                    </select>
                  </label>
                  <label style={s.checkbox}><input type="checkbox" checked={dispatchForm.confirm_stock_from_order} disabled={saving} onChange={e => setDispatchForm(prev => ({...prev, confirm_stock_from_order: e.target.checked}))}/><T text="I verified this stock belongs to the selected purchase order." /></label>
                  <label style={s.checkbox}><input type="checkbox" checked={dispatchForm.confirm_goods_dispatched} disabled={saving} onChange={e => setDispatchForm(prev => ({...prev, confirm_goods_dispatched: e.target.checked}))}/><T text="These goods have physically been sent to the supplier." /></label>
                  <label><T text="Dispatch Notes" /><textarea style={s.input} value={dispatchForm.notes} disabled={saving} onChange={e => setDispatchForm(prev => ({...prev, notes: e.target.value}))}/></label>
                  <div style={{display:"flex",gap:8}}><button type="submit" style={s.primary} disabled={saving || !dispatchForm.location || !dispatchForm.confirm_stock_from_order || !dispatchForm.confirm_goods_dispatched}><T text="Dispatch & Deduct Stock" /></button><button type="button" style={s.secondary} onClick={() => setDispatchFor(null)} disabled={saving}><T text="Cancel" /></button></div>
                </form>}
              </div>
            )}
          </div>
        )}
        <footer style={s.footer}><button type="button" onClick={onClose} disabled={saving} style={s.secondary}><T text="Close" /></button></footer>
      </section>
    </div>
  );
}

const s = {
  backdrop: { position: "fixed", inset: 0, zIndex: 1200, background: "rgba(15,23,42,0.55)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 },
  modal: { background: "white", width: "min(900px, 100%)", maxHeight: "92vh", overflowY: "auto", borderRadius: 16, boxShadow: "0 18px 80px rgba(0,0,0,.25)", color: "#0f172a" },
  header: { display: "flex", justifyContent: "space-between", alignItems: "start", gap: 12, padding: "20px 24px", borderBottom: "1px solid #e2e8f0" },
  title: { margin: 0, fontSize: 20 }, muted: { color: "#64748b", fontSize: 13, margin: "4px 0" },
  close: { background: "transparent", border: "none", color: "#64748b", fontSize: 28, cursor: "pointer" },
  body: { padding: "18px 24px" }, section: { display: "grid", gap: 14, padding: "16px 0" },
  summary: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(155px, 1fr))", gap: 8 },
  tabs: { display: "flex", flexWrap: "wrap", gap: 8, borderBottom: "1px solid #cbd5e1", marginTop: 12 },
  tab: { padding: "12px", border: "none", background: "none", cursor: "pointer", fontWeight: 600, color: "#64748b" },
  activeTab: { padding: "12px", border: "none", borderBottom: "3px solid #2563eb", background: "none", cursor: "pointer", fontWeight: 700, color: "#2563eb" },
  form: { background: "#f8fafc", borderRadius: 12, border: "1px solid #e2e8f0", padding: 16, display: "grid", gap: 12 },
  grid: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 12 },
  input: { display: "block", width: "100%", boxSizing: "border-box", padding: 10, marginTop: 5, border: "1px solid #cbd5e1", borderRadius: 8, background: "white", fontSize: 14, color: "#0f172a" },
  checkbox: { display: "flex", alignItems: "center", gap: 8, fontSize: 13 },
  primary: { border: "none", borderRadius: 8, background: "#2563eb", color: "white", padding: "10px 14px", cursor: "pointer", fontWeight: 600 },
  secondary: { border: "1px solid #cbd5e1", borderRadius: 8, background: "white", color: "#334155", padding: "9px 13px", cursor: "pointer" },
  hint: { background: "#fffbeb", padding: 10, borderRadius: 8, color: "#92400e", margin: 0, fontSize: 13 },
  returnCard: { border: "1px solid #e2e8f0", borderRadius: 10, padding: 12, display: "grid", gap: 5 },
  subheading: { margin: "8px 0 0", fontSize: 16 },
  tableScroll: { overflowX: "auto" },
  table: { width: "100%", borderCollapse: "collapse", fontSize: 13 },
  success: { background: "#f0fdf4", color: "#166534", padding: 10, borderRadius: 8 },
  error: { background: "#fef2f2", color: "#b91c1c", padding: 10, borderRadius: 8 },
  footer: { borderTop: "1px solid #e2e8f0", padding: "12px 24px", textAlign: "right" },
};
