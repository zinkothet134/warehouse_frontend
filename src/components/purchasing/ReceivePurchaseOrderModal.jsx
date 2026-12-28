import { useEffect, useState } from "react";
import api from "../../libs/api";
import { useLanguage } from "../../i18n/LanguageContext";

export default function ReceivePurchaseOrderModal({ orderId, onClose, onUpdated }) {
  const { language } = useLanguage();
  const tr = (en, my) => language === "my" ? my : en;
  const [order, setOrder] = useState(null);
  const [receipt, setReceipt] = useState(null);
  const [locations, setLocations] = useState([]);
  const [location, setLocation] = useState("");
  const [mode, setMode] = useState("");
  const [notes, setNotes] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const endpoint = `purchasing/purchase-orders/${orderId}/receive/`;
  const message = err => typeof err.response?.data?.detail === "string"
    ? err.response.data.detail : err.response?.data ? JSON.stringify(err.response.data) : err.message;
  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const [detail, record] = await Promise.all([
          api.get(`purchasing/purchase-orders/${orderId}/`), api.get(endpoint),
        ]);
        const all = [];
        let page = 1;
        while (true) {
          const { data } = await api.get("inventory/locations/", { params: { page } });
          all.push(...(Array.isArray(data) ? data : data.results || []));
          if (!data.next) break;
          page += 1;
        }
        if (active) {
          setOrder(detail.data); setReceipt(record.data.receipt);
          setLocations(all.filter(x => x.is_active !== false));
        }
      } catch (err) { if (active) setError(message(err)); }
      finally { if (active) setLoading(false); }
    }
    load();
    return () => { active = false; };
  }, [orderId]);
  const submit = async e => {
    e.preventDefault();
    if (saving) return;
    if (!location || !mode || !confirmed || (mode === "ALREADY_STOCKED" && !notes.trim())) {
      setError(tr("Select a warehouse and receipt mode, confirm all goods, and provide reconciliation notes if required.", "ဂိုဒေါင်၊ လက်ခံမှုအမျိုးအစား၊ အတည်ပြုချက်နှင့် လိုအပ်သော မှတ်ချက်ကို ဖြည့်ပါ။"));
      return;
    }
    setSaving(true); setError("");
    try {
      const { data } = await api.post(endpoint, { location: Number(location), mode, confirmed, notes: notes.trim() });
      setReceipt(data); setOrder(o => ({ ...o, status: "RECEIVED" })); onUpdated?.();
    } catch (err) { setError(`${message(err)} — ${tr("Check receipt history before retrying.", "ထပ်မလုပ်မီ လက်ခံမှတ်တမ်းကို စစ်ဆေးပါ။")}`); }
    finally { setSaving(false); }
  };
  const field = { padding: 10, border: "1px solid #cbd5e1", borderRadius: 8, width: "100%", boxSizing: "border-box" };
  const row = { display: "grid", gap: 6, margin: "12px 0" };
  return <div style={{ position: "fixed", inset: 0, background: "#0007", zIndex: 1000, display: "grid", placeItems: "center", padding: 12 }}>
    <section role="dialog" aria-modal="true" aria-label={tr("Purchase order receipt", "ကုန်မှာစာ လက်ခံမှတ်တမ်း")} style={{ width: "min(640px, 100%)", maxHeight: "90vh", overflowY: "auto", padding: 20, borderRadius: 12, background: "white", color: "#0f172a", boxSizing: "border-box" }}>
      <header style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
        <h2 style={{ margin: 0 }}>{tr("Receive Purchase Order", "မှာထားသော ပစ္စည်းလက်ခံရန်")} #{orderId}</h2>
        <button type="button" disabled={saving} onClick={onClose} aria-label={tr("Close", "ပိတ်ရန်")}>×</button>
      </header>
      {loading && <p>{tr("Loading…", "ရယူနေသည်…")}</p>}
      {order && <>
        <p>{order.supplier_name} · {order.status}</p>
        <div style={{ maxHeight: 160, overflowY: "auto", border: "1px solid #e2e8f0", borderRadius: 8, padding: 10 }}>
          {(order.items || []).map(item => <div key={item.id} style={{ display: "flex", justifyContent: "space-between", gap: 8, padding: "6px 0" }}><div style={{ minWidth: 0, flex: 1, overflowWrap: "anywhere" }}>
  <strong style={{ display: "block", fontSize: 16, lineHeight: 1.6 }}>
    {item.product_name || tr("Product name unavailable", "ပစ္စည်းအမည် မရရှိသေးပါ")}
  </strong>
  <span style={{ display: "block", fontSize: 13, color: "#64748b", lineHeight: 1.5 }}>
    {item.variant_sku || `SKU #${item.product_variant}`}
  </span>
</div>
<strong style={{ flexShrink: 0, alignSelf: "center" }}>× {item.quantity}</strong></div>)}
        </div>
        <p>{tr("Total pairs", "စုစုပေါင်း အရေအတွက်")}: <strong>{(order.items || []).reduce((n, item) => n + Number(item.quantity), 0)}</strong></p>
        {receipt ? <div style={{ padding: 12, background: "#f0fdf4", borderRadius: 8 }}>
          <strong>{tr("Receipt recorded", "လက်ခံမှု မှတ်တမ်းတင်ပြီးပါပြီ")} #{receipt.id}</strong>
          <p>{receipt.location_name} · {receipt.mode === "ADD_STOCK" ? tr("Stock added", "ကုန်လက်ကျန် ထည့်ပြီး") : tr("Existing stock reconciled; no stock added", "ယခင်သွင်းထားသော လက်ကျန်ကို အတည်ပြုပြီး — လက်ကျန်မတိုးပါ")}</p>
          <p>{new Date(receipt.received_at).toLocaleString()} · {receipt.recorded_by}</p><p>{receipt.notes}</p>
        </div> : order.status === "RECEIVED" ? <p>{tr("Previously received order. Do not add its stock again. No receipt log exists from the older version.", "ယခင်က လက်ခံပြီးသား ကုန်မှာစာဖြစ်သည်။ လက်ကျန် ထပ်မထည့်ပါနှင့်။ စနစ်ဟောင်း၏ လက်ခံမှတ်တမ်း မရှိပါ။")}</p> : ["DRAFT", "ORDERED"].includes(order.status) && <form onSubmit={submit}>
          <p style={{ color: "#92400e" }}>{tr("Only full, inspected deliveries are supported. Do not use this for partial deliveries or partially entered stock.", "မှာထားသည့် ပစ္စည်းအားလုံး လက်ခံစစ်ဆေးပြီးမှ အသုံးပြုပါ။ ပစ္စည်းတစ်ပိုင်းသာ ရောက်လျှင် မသုံးပါနှင့်။")}</p>
          <fieldset disabled={saving} style={{ border: 0, padding: 0, margin: 0 }}>
            <label style={row}>{tr("Warehouse", "ဂိုဒေါင်")}
              <select style={field} value={location} onChange={e => { setLocation(e.target.value); setConfirmed(false); }}><option value="">{tr("Select warehouse", "ဂိုဒေါင် ရွေးရန်")}</option>{locations.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
            </label>
            <div style={row}>
              <strong>{tr("How was stock recorded?", "လက်ကျန်ထဲ ထည့်ပြီးပြီလား။")}</strong>
              <label><input type="radio" name="receiptMode" checked={mode === "ADD_STOCK"} onChange={() => {setMode("ADD_STOCK");setConfirmed(false);}} /> {tr("New delivery — none of these quantities have been added yet", "အသစ်ရောက်ပစ္စည်း — လက်ကျန်ထဲ ထည့်ရန်")}</label>
              <label><input type="radio" name="receiptMode" checked={mode === "ALREADY_STOCKED"} onChange={() => {setMode("ALREADY_STOCKED");setConfirmed(false);}} /> {tr("Already entered manually — do not increase inventory", "ယခင်က လက်ကျန်ထဲ ထည့်ပြီးသား — ထပ်မထည့်ရန်")}</label>
            </div>
            <label style={row}>{tr("Notes / original receipt reference", "မှတ်ချက် / မူလပစ္စည်းအဝင် အမှတ်")}
              <textarea style={field} rows={3} maxLength={500} value={notes} onChange={e => setNotes(e.target.value)} />
            </label>
            <label style={{ display: "block", margin: "14px 0" }}><input type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)} /> {tr("I verified the full delivery and selected the correct stock recording mode and warehouse.", "ပစ္စည်းအားလုံး လက်ခံစစ်ဆေးပြီး လက်ကျန်ထည့်မည့်နည်းနှင့် ဂိုဒေါင် မှန်ကန်စွာ ရွေးထားပါသည်။")}</label>
            <button type="submit" style={{ ...field, background: "#2563eb", color: "white", fontWeight: 600 }} disabled={saving}>{saving ? tr("Saving…", "သိမ်းနေသည်…") : tr("Confirm full receipt", "ပစ္စည်းအားလုံး လက်ခံပြီးကြောင်း အတည်ပြုရန်")}</button>
          </fieldset>
        </form>}
      </>}
      {error && <p role="alert" style={{ color: "#b91c1c", overflowWrap: "anywhere" }}>{error}</p>}
    </section>
  </div>;
}
