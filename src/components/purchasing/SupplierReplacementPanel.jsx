import { useEffect, useState, useCallback, useRef } from "react";
import SupplierClaimSettlementPanel from "./SupplierClaimSettlementPanel";
import VoucherPrintButton from "../sales/VoucherPrintButton";
import api from "../../libs/api";
import { useLanguage } from "../../i18n/LanguageContext";

const my = {
  "Financially settled pairs":"ငွေစာရင်းရှင်းပြီး အရေအတွက်", "Settlement history":"ငွေစာရင်းရှင်းလင်းမှု မှတ်တမ်း", "Supplier debt reduction":"အကြွေးလျှော့ငွေ", "Refund received":"ပြန်ရငွေ",
  "Supplier replacements": "ပေးသွင်းသူထံမှ လဲပေးပစ္စည်းများ",
  "Dispatched": "ပြန်ပို့ပြီး အရေအတွက်", "Received": "ပြန်လက်ခံရရှိပြီး", "Outstanding": "ပြန်ရရန်ကျန်",
  "Awaiting replacement": "လဲပေးရန် စောင့်နေ", "Partially resolved": "တစ်ပိုင်း ရှင်းပြီး", "Completed": "ပြီးစီးပြီ",
  "Warehouse return": "ဂိုဒေါင်မှ ပြန်ပို့မှု", "Customer return": "ဖောက်သည်မှ ပြန်အပ်ပစ္စည်း",
  "Receive supplier replacement": "ပေးသွင်းသူထံမှ လဲပေးပစ္စည်း လက်ခံရန်",
  "Select dispatched return": "ပြန်ပို့ပြီးသော စာရင်းကို ရွေးပါ", "Receive location": "လက်ခံမည့် နေရာ", "Select location": "နေရာရွေးပါ",
  "Quantity received": "လက်ခံရရှိသည့် အရေအတွက်", "Delivery reference / notes": "ပို့ဆောင်မှုအမှတ် / မှတ်ချက်",
  "I physically received and inspected these saleable pairs of the exact dispatched SKU.": "ပြန်ပို့ခဲ့သည့် SKU နှင့် တူပြီး ပြန်ရောင်းနိုင်သည့် ဖိနပ်များ လက်ခံစစ်ဆေးပြီးပါပြီ။",
  "Confirm receipt & add stock": "လက်ခံပြီး လက်ကျန်ထည့်ရန်", "Receipt history": "လက်ခံရရှိမှု မှတ်တမ်း",
  "No confirmed dispatches for this purchase order.": "ဤကုန်မှာစာအတွက် အတည်ပြုပြန်ပို့ထားမှု မရှိပါ။",
  "Replacement receipts do not change purchase totals, supplier balances or sales.": "ပြန်လဲပစ္စည်း လက်ခံမှုသည် ဝယ်ယူငွေစုစုပေါင်း၊ ပေးရန်ကျန်ငွေ၊ အရောင်းစာရင်းတို့ကို မပြောင်းလဲပါ။",
  "Retry same receipt": "မူလတောင်းဆိုချက်ကို ပြန်ကြိုးစားရန်", "Reload history": "မှတ်တမ်း ပြန်ယူရန်", "Saving...": "သိမ်းဆည်းနေသည်...",
  "Receipt saved. Stock updated once.": "လက်ခံမှု သိမ်းပြီးပါပြီ။ လက်ကျန်ကို တစ်ကြိမ်သာ တိုးထားပါသည်။",
  "Pending receipt: do not enter the same delivery again. Retry with its original reference.": "လက်ခံမှု သိမ်းပြီးမပြီး မသေချာပါ။ ပစ္စည်း ထပ်မသွင်းပါနှင့်။ မူလတောင်းဆိုချက်ကို ပြန်ကြိုးစားပါ။",
  "Dismiss rejected request": "မအောင်မြင်သည့် တောင်းဆိုချက် ပယ်ဖျက်ရန်",
  "No further replacements outstanding.": "လဲပေးရန် ကျန်သည့်ပစ္စည်း မရှိပါ။",
  "Reconcile any replacements already entered manually before using this screen.": "ယခင်က ကိုယ်တိုင်စာရင်းသွင်းထားသော လဲပေးပစ္စည်းများကို ဤစာမျက်နှာ မသုံးမီ တိုက်ဆိုင်စစ်ဆေးပါ။",
};
const style = {
  panel: { display: "grid", gap: 14, padding: "16px 0" },
  grid: { display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(135px,1fr))", gap: 10 },
  card: { border: "1px solid #cbd5e1", borderRadius: 10, padding: 12, display: "grid", gap: 6 },
  form: { display: "grid", gap: 12, padding: 14, background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 10 },
  input: { width: "100%", boxSizing: "border-box", marginTop: 5, padding: 10, minHeight: 42, border: "1px solid #cbd5e1", borderRadius: 8, background: "white", color: "#0f172a", fontSize: 16 },
  button: { minHeight: 44, padding: "9px 13px", border: 0, borderRadius: 8, background: "#2563eb", color: "white", fontWeight: 600, cursor: "pointer" },
  secondary: { minHeight: 42, padding: "9px 13px", border: "1px solid #cbd5e1", borderRadius: 8, background: "white", color: "#334155", cursor: "pointer" },
  hint: { padding: 10, background: "#fffbeb", color: "#92400e", borderRadius: 8, fontSize: 13 },
};
const keyOf = source => `${source.source_type}:${source.source_id}`;
const errorText = err => {
  const data = err.response?.data;
  return data?.detail || (data ? JSON.stringify(data) : err.message) || "Unable to record receipt.";
};
const initial = { source: "", quantity: "1", location: "", notes: "", confirmed: false };
const statusLabels = { AWAITING: "Awaiting replacement", PARTIAL: "Partially resolved", COMPLETED: "Completed" };

export default function SupplierReplacementPanel({ orderId, saving, setSaving, onUpdated }) {
  const { language, t } = useLanguage();
  const tr = text => language === "my" && my[text] ? my[text] : t(text);
  const endpoint = `purchasing/purchase-orders/${orderId}/replacements/`;
  // Tenant hostname + PO key; store only an unresolved receipt, not auth credentials.
  const pendingKey = `chue-supplier-replacement:${location.hostname}:${orderId}`;
  const [data, setData] = useState(null);
  const [form, setForm] = useState(initial);
  const [pending, setPending] = useState(() => {
    try { return JSON.parse(localStorage.getItem(pendingKey) || "null"); } catch { return null; }
  });
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [rejected, setRejected] = useState(false);
  const [loading, setLoading] = useState(true);
  const alive = useRef(true);
  const inFlight = useRef(false);
  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const response = await api.get(endpoint);
      if (alive.current) setData(response.data);
    } catch (err) {
      if (alive.current) setError(errorText(err));
    } finally { if (alive.current) setLoading(false); }
  }, [endpoint]);
  useEffect(() => { alive.current = true; refresh(); return () => { alive.current = false; }; }, [refresh]);
  const clearPending = () => {
    try { localStorage.removeItem(pendingKey); } catch { /* server still rejects duplicate request IDs */ }
    setPending(null); setRejected(false);
  };
  // If history confirms an earlier uncertain request, it is safe to clear it.
  useEffect(() => {
    if (pending && data?.sources?.some(s => s.receipts.some(r => r.request_id === pending.request_id))) {
      try { localStorage.removeItem(pendingKey); } catch { /* harmless */ }
      setPending(null); setRejected(false); setForm(initial);
      setNotice("Receipt saved. Stock updated once."); setError("");
    }
  }, [data, pending, pendingKey]);
  const selected = data?.sources?.find(s => keyOf(s) === form.source);
  const outstanding = data?.sources?.filter(s => s.quantity_outstanding > 0) || [];
  const qty = Number(form.quantity);
  const valid = Boolean(selected && form.location && form.confirmed && Number.isSafeInteger(qty) && qty > 0 && qty <= selected.quantity_outstanding);
  const field = (name, value) => setForm(old => ({ ...old, [name]: value }));
  const submit = async payload => {
    if (saving || inFlight.current) return;
    inFlight.current = true;
    setSaving(true); setError(""); setNotice(""); setRejected(false);
    try {
      // Save before sending: a reload after a lost response must retry the SAME reference.
      localStorage.setItem(pendingKey, JSON.stringify(payload));
      setPending(payload);
    } catch {
      setError("Browser storage is unavailable. No receipt was submitted. Enable storage and retry.");
      inFlight.current = false; setSaving(false); return;
    }
    try {
      await api.post(endpoint, payload);
      clearPending(); setForm(initial); setNotice("Receipt saved. Stock updated once.");
    } catch (err) {
      setError(errorText(err));
      // Validation rejection can be dismissed after reviewing refreshed history.
      setRejected(err.response?.status === 400 || err.response?.status === 404);
    } finally {
      await refresh(); inFlight.current = false; setSaving(false);
    }
  };
  const handleSubmit = e => {
    e.preventDefault();
    if (!valid || pending || saving || loading) return;
    if (!globalThis.crypto?.randomUUID) { setError("Secure browser context required (HTTPS or localhost)."); return; }
    submit({ request_id: crypto.randomUUID(), source_type: selected.source_type, source_id: selected.source_id,
      location: Number(form.location), quantity: qty, notes: form.notes, confirmed: true });
  };
  return <section style={style.panel}>
    <h3 style={{margin:0}}>{tr("Supplier replacements")}</h3>
    <div style={style.hint}>{tr("Reconcile any replacements already entered manually before using this screen.")}</div>
    <p style={{margin:0,fontSize:13}}>{tr("Replacement receipts do not change purchase totals, supplier balances or sales.")}</p>
    <button type="button" style={style.secondary} disabled={saving || loading} onClick={refresh}>{tr("Reload history")}</button>
    {error && <div role="alert" style={{color:"#b91c1c",overflowWrap:"anywhere"}}>{error}</div>}
    {notice && <div role="status" style={{color:"#166534"}}>{tr(notice)}</div>}
    {pending && <div style={style.form}>
      <strong>{tr("Pending receipt: do not enter the same delivery again. Retry with its original reference.")}</strong>
      <small>{pending.source_type} #{pending.source_id} · {pending.quantity} · {pending.request_id}</small>
      <button type="button" style={style.button} disabled={saving || loading} onClick={() => submit(pending)}>{tr("Retry same receipt")}</button>
      {rejected && <button type="button" style={style.secondary} disabled={saving || loading} onClick={() => {
        // Never allow clearing a request solely because of a network failure.
        if (window.confirm("Verify the receipt is not in history and no stock was added. Dismiss this rejected request?")) clearPending();
      }}>{tr("Dismiss rejected request")}</button>}
    </div>}
    {data && <>
      <div style={style.grid}>{[["Dispatched",data.summary.dispatched],["Received",data.summary.received],["Financially settled pairs",data.summary.settled],["Outstanding",data.summary.outstanding]].map(([label,value]) =>
        <div key={label} style={style.card}><small>{tr(label)}</small><strong style={{fontSize:22}}>{value}</strong></div>)}</div>
      {!data.sources.length && <p>{tr("No confirmed dispatches for this purchase order.")}</p>}
      {data.sources.map(source => <article key={keyOf(source)} style={style.card}>
        <strong>{source.reference} · {source.product_name} · {source.sku}</strong>
        <small>{tr(source.source_type === "WAREHOUSE" ? "Warehouse return" : "Customer return")} · {new Date(source.dispatched_at).toLocaleString()}</small>
        <div>{tr("Dispatched")}: {source.quantity_dispatched} · {tr("Received")}: {source.quantity_received} · {tr("Financially settled pairs")}: {source.quantity_settled} · {tr("Outstanding")}: {source.quantity_outstanding}</div>
        <strong style={{color:source.status === "COMPLETED" ? "#166534" : "#92400e"}}>{tr(statusLabels[source.status])}</strong>
        {!!source.settlements?.length && <details><summary>{tr("Settlement history")} ({source.settlements.length})</summary>{source.settlements.map(s=><div key={s.id} style={{padding:8,overflowWrap:'anywhere'}}><strong>SCS-{String(s.id).padStart(6,'0')} · {s.quantity}</strong><br/>{tr('Supplier debt reduction')}: {s.credit} MMK · {tr('Refund received')}: {s.refund} MMK {s.refund_method}<br/><small>{new Date(s.created_at).toLocaleString()} · {s.recorded_by} · {s.notes}</small><br/><small>{s.request_id}</small></div>)}</details>}
        {!!source.receipts.length && <details><summary>{tr("Receipt history")} ({source.receipts.length})</summary>
          {source.receipts.map(r => <div key={r.id} style={{padding:"8px 0",borderTop:"1px solid #e2e8f0",overflowWrap:"anywhere"}}>
            <strong>SRR-{String(r.id).padStart(6,"0")} · {r.quantity} · {r.location_name}</strong><br/>
            <small>{new Date(r.received_at).toLocaleString()} · {r.received_by}</small><br/>
            {r.notes && <small>{r.notes}<br/></small>}<small>{r.request_id}</small><VoucherPrintButton kind="supplier-receipt" recordId={r.id} disabled={saving}/>
          </div>)}
        </details>}
      </article>)}
      <SupplierClaimSettlementPanel key={orderId} orderId={orderId} data={data} saving={saving} setSaving={setSaving} refresh={refresh} onUpdated={onUpdated} blocked={!!pending || loading}/>
      {outstanding.length > 0 ? <form onSubmit={handleSubmit} style={style.form}>
        <strong>{tr("Receive supplier replacement")}</strong>
        <label>{tr("Select dispatched return")}<select style={style.input} required disabled={!!pending || saving || loading} value={form.source} onChange={e=>setForm(old=>({...old,source:e.target.value,quantity:"1",confirmed:false}))}>
          <option value="">{tr("Select dispatched return")}</option>{outstanding.map(s=><option key={keyOf(s)} value={keyOf(s)}>{s.reference} · {s.sku} · {s.quantity_outstanding}</option>)}
        </select></label>
        <div style={style.grid}>
          <label>{tr("Receive location")}<select style={style.input} required disabled={!!pending || saving || loading} value={form.location} onChange={e=>field("location",e.target.value)}>
            <option value="">{tr("Select location")}</option>{data.locations.map(l=><option key={l.id} value={l.id}>{l.name}{l.zone ? ` — ${l.zone}` : ""}</option>)}
          </select></label>
          <label>{tr("Quantity received")}<input style={style.input} type="number" inputMode="numeric" min="1" max={selected?.quantity_outstanding || 1} step="1" required disabled={!!pending || saving || loading} value={form.quantity} onChange={e=>setForm(old=>({...old,quantity:e.target.value,confirmed:false}))}/></label>
        </div>
        <label>{tr("Delivery reference / notes")}<textarea style={style.input} rows={2} maxLength={2000} value={form.notes} disabled={!!pending || saving || loading} onChange={e=>field("notes",e.target.value)}/></label>
        <label style={{display:"flex",gap:8,alignItems:"center"}}><input type="checkbox" checked={form.confirmed} disabled={!!pending || saving || loading} onChange={e=>field("confirmed",e.target.checked)}/>{tr("I physically received and inspected these saleable pairs of the exact dispatched SKU.")}</label>
        <button style={{...style.button,opacity:valid&&!pending&&!saving&&!loading?1:.5}} disabled={!valid || !!pending || saving || loading} type="submit">{tr(saving ? "Saving..." : "Confirm receipt & add stock")}</button>
      </form> : <p>{tr("No further replacements outstanding.")}</p>}
    </>}
  </section>;
}
