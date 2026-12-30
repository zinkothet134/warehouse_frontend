import { useEffect, useState, useMemo } from "react";
import { createPortal } from "react-dom";
import { useLanguage } from "../../i18n/LanguageContext";
import api from "../../libs/api";
import { dateRange, money, validateStatement, todayMyanmar, validateChoices, filterChoices, validateSelectedStatement } from "../../libs/supplierStatement";
import "./SupplierStatementModal.css";
import { buildSupplierSlip } from "../../libs/supplierSlip";
import { renderSupplierSlipPNG } from "../../libs/supplierSlipCanvas";
import SupplierShareSlip from "./SupplierShareSlip";

const labels = {
  PURCHASE: ["Purchase", "ကုန်မှာစာ"],
  PO_PAYMENT: ["PO payment", "ကုန်မှာစာ ငွေပေးချေမှု"],
  OPENING_PAYMENT: ["Paper balance payment", "စာရင်းဟောင်း ငွေပေးချေမှု"],
  LEGACY_PO_PAYMENT: ["Previously paid (verified)", "ယခင်ပေးချေပြီးငွေ (စစ်ဆေးပြီး)"],
  PAPER_ADJUSTMENT: ["Paper balance entry / correction", "စာရင်းဟောင်း ထည့်သွင်း / ပြင်ဆင်မှု"],
  RETURN_ALLOWANCE: ["Return allowance", "ကုန်ပြန်အမ်းငွေ လျှော့ချမှု"],
  SUPPLIER_REFUND: ["Supplier refund received", "ပေးသွင်းသူထံမှ ပြန်ရငွေ"],
};
const methods = { CASH: "Cash", BANK: "Bank transfer", KPAY: "KPay", AYA_PAY: "AYA Pay", CARD: "Card", OTHER: "Other" };
const statuses = { ORDERED:["Ordered","မှာယူပြီး"], RECEIVED:["Received","လက်ခံပြီး"], DRAFT:["Draft","မူကြမ်း"], CANCELLED:["Cancelled","ပယ်ဖျက်ပြီး"] };
function download(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

export default function SupplierStatementModal({ supplier, onClose }) {
  const { language } = useLanguage();
  const tx = (en,my) => language === "my" ? my : en;
  const [mode,setMode] = useState("selected");
  const [choices,setChoices] = useState([]);
  const [choiceLoading,setChoiceLoading] = useState(true);
  const [choiceError,setChoiceError] = useState(false);
  const [choiceRefresh,setChoiceRefresh] = useState(0);
  const [search,setSearch] = useState("");
  const [selectedIds,setSelectedIds] = useState([]);
  const [includeOpening,setIncludeOpening] = useState(false);
  const [appliedSelection,setAppliedSelection] = useState(null);
  const [range,setRange] = useState(() => dateRange(14));
  const [report,setReport] = useState(null);
  const [loading,setLoading] = useState(false);
  const [error,setError] = useState("");
  const [actionError,setActionError] = useState("");
  const [refresh,setRefresh] = useState(0);
  const [busy,setBusy] = useState(false);
  const path = "purchasing/suppliers/" + supplier.id + "/statement/";
  useEffect(() => {
    document.body.classList.add("supplier-statement-print");
    return () => document.body.classList.remove("supplier-statement-print");
  }, []);
  useEffect(() => {
    if (mode !== "selected") return;
    const c = new AbortController();
    let live = true;
    setChoiceLoading(true); setChoiceError(false);
    api.get(path+"choices/", {signal:c.signal}).then(r => {
      const rows=validateChoices(r.data,supplier.id);
      if (live) {
        setChoices(rows);
        const allowed=new Set(rows.filter(po=>po.selectable).map(po=>po.id));
        // If an order became ineligible, require a fresh selection/preview.
        setSelectedIds(ids=>ids.filter(id=>allowed.has(id)));
      }
    }).catch(()=>{if(live){setChoices([]);setChoiceError(true);}})
      .finally(()=>{if(live)setChoiceLoading(false);});
    return ()=>{live=false;c.abort();};
  },[mode,path,supplier.id,choiceRefresh]);
  useEffect(() => {
    const c = new AbortController();
    let live = true;
    setReport(null); setError(""); setLoading(true);
    if (mode === "selected") {
      if (!appliedSelection) {setLoading(false); return;}
      api.post(path+"selected/", {po_ids:appliedSelection.ids,include_opening:appliedSelection.includeOpening}, {signal:c.signal})
        .then(r=>{const valid=validateSelectedStatement(r.data,supplier.id,appliedSelection.ids,appliedSelection.includeOpening);if(live)setReport(valid);})
        .catch(e=>{if(live)setError(e.response?.status===403?"permission":"selection");})
        .finally(()=>{if(live)setLoading(false);});
      return ()=>{live=false;c.abort();};
    }
    if (!range.start || !range.end || range.start > range.end || range.end > todayMyanmar()) {
      setLoading(false); setError("dates"); return;
    }
    api.get(path, {params: range, signal: c.signal}).then(r => {
      const verified = validateStatement(r.data,supplier.id,range.start,range.end);
      if (live) setReport(verified);
    }).catch(e => { if (live) setError(e.response?.status === 403 ? "permission" : "load"); })
      .finally(() => { if (live) setLoading(false); });
    return () => {live = false; c.abort();};
  }, [path, supplier.id, mode, appliedSelection, range.start, range.end, refresh]);
  const changeRange = value => { setReport(null); setActionError(""); setRange(value); };
  const clearPreview = () => {setReport(null);setAppliedSelection(null);setActionError("");setError("");};
  const changeMode = value => {if(value!==mode){clearPreview();setMode(value);}};
  const choose = ids => {clearPreview();setSelectedIds(ids);};
  const currentSelected = new Set(selectedIds);
  const visibleChoices = filterChoices(choices,search);
  const selectedMatches = appliedSelection && appliedSelection.includeOpening===includeOpening &&
    appliedSelection.ids.length===currentSelected.size && appliedSelection.ids.every(id=>currentSelected.has(id));
  const data = report && (mode==="selected" ?
    report.scope==="selected" && selectedMatches :
    report.scope==="period" && report.start===range.start && report.end===range.end) ? report : null;
  const slip = useMemo(()=>{
    if(!data)return null;
    try{return buildSupplierSlip(data,language);}
    catch{return null;}
  },[data,language]);
  const title = mode==="selected" ? tx("Selected PO statement","ရွေးချယ်ထားသော ကုန်မှာစာ စာရင်းရှင်းတမ်း") :
    tx("Supplier reconciliation statement","ပေးသွင်းသူ စာရင်းရှင်းတမ်း");
  const scopeText = data?.scope==="selected" ? tx("Selected POs only: ","ရွေးထားသော ကုန်မှာစာများသာ - ")+
    data.selected_po_ids.map(id=>"#"+id).join(", ")+" · "+(data.includes_paper_balance ?
      tx("Paper balance included","စာရင်းဟောင်း ပေးရန်ငွေ ပါဝင်သည်") :
      tx("Paper balance excluded","စာရင်းဟောင်း ပေးရန်ငွေ မပါဝင်ပါ")) :
    tx("All verified payable POs / dated activity","စစ်ဆေးပြီး ကုန်မှာစာအားလုံး / ရက်စွဲအလိုက် စာရင်း");
  const dateText = data ? (data.scope==="selected" ? tx("Recorded activity dates: ","မှတ်တမ်းရက်စွဲများ - ") : "")+data.start+" — "+data.end : "";
  const s = data?.summary;
  const summary = s ? [
    ...(data.scope==="period" ? [[tx("Balance before period","ယခင် လက်ကျန်ပေးရန်ငွေ"),s.opening]] : []),
    [data.scope==="selected"?tx("Selected purchase value","ရွေးချယ်ထားသော ကုန်ဝယ်ငွေ"):tx("Purchases in period","ကာလအတွင်း ကုန်ဝယ်ငွေ"),s.purchases],
    [tx("PO payments","ကုန်မှာစာ ပေးချေငွေ"),s.po_payments],
    ...(data.includes_paper_balance ? [[tx("Paper balance payments","စာရင်းဟောင်း ပေးချေငွေ"),s.paper_payments]] : []),
    [tx("Total actual payments (subtotal)","စုစုပေါင်း ပေးချေငွေ"),s.payments],
    [tx("Prior payments verified","ယခင်ပေးချေပြီးငွေ"),s.legacy_paid],
    ...(data.includes_paper_balance ? [[tx("Paper balance adjustments","စာရင်းဟောင်း ပြင်ဆင်ငွေ"),s.paper_adjustments]] : []),
    [tx("Return allowances","ကုန်ပြန်အမ်း လျှော့ငွေ"),s.allowances],
    [tx("Refunds received","ပြန်လည်ရရှိငွေ"),s.refunds],
    ...(data.scope==="period" ? [[tx("Reconstructed closing balance","ကာလအဆုံး တွက်ချက်လက်ကျန်"),s.closing]] : []),
    [tx("Current PO payable","လက်ရှိ ကုန်မှာစာ ပေးရန်ငွေ"),s.current_po_due],
    ...(data.includes_paper_balance ? [[tx("Current paper payable","လက်ရှိ စာရင်းဟောင်း ပေးရန်ငွေ"),s.current_opening_due]] : []),
    [data.scope==="selected"?tx("Payable for selected statement only","ဤရွေးချယ်စာရင်းအတွက် ပေးရန်ကျန်ငွေ"):tx("Current known total payable","လက်ရှိ စုစုပေါင်း ပေးရန်ကျန်ငွေ"),s.current_due],
  ] : [];
  const warnings = data ? [
    data.scope==="selected" ? tx("Contains all recorded payments and adjustments for selected POs only. It is not the supplier's entire balance and does not settle any debts.","ရွေးထားသော ကုန်မှာစာများ၏ မှတ်တမ်းရှိ ငွေပေးချေမှုနှင့် ပြင်ဆင်ငွေများသာ ပါဝင်သည်။ ပေးသွင်းသူ၏ စုစုပေါင်း အကြွေးစာရင်းမဟုတ်ပါ။ မူရင်းစာရင်းကို မပြောင်းပါ။") :
    tx("Calculated using recorded dates and current PO statuses, not a historical invoice snapshot. Current known payable includes outstanding verified POs and paper balances.","မှတ်တမ်းရက်စွဲနှင့် လက်ရှိ ကုန်မှာစာ အခြေအနေအပေါ် တွက်ချက်ထားသည်။ ယခင်ရက်၏ မူရင်းစာရင်း မဟုတ်ပါ။ လက်ရှိပေးရန်ငွေတွင် စစ်ဆေးပြီး ကုန်မှာစာနှင့် စာရင်းဟောင်း ပါဝင်သည်။"),
    ...(data.unverified.length ? [tx("Unverified POs excluded: ","မစစ်ဆေးရသေးသော ကုန်မှာစာ မပါဝင်ပါ - ") + data.unverified.map(p => "#"+p.id+" ("+money(p.total)+")").join(", ")] : []),
    ...(data.excluded_payments.length ? [tx("Payments on draft/cancelled POs excluded; review: ","မူကြမ်း / ပယ်ဖျက်ထားသော ကုန်မှာစာ ငွေပေးချေမှု စစ်ဆေးရန် - ") + data.excluded_payments.map(p=>"#"+p.id).join(", ")] : []),
    ...(data.future_event_count ? [tx("Future-dated records exist: ","အနာဂတ်ရက်စွဲ မှတ်တမ်းရှိသည် - ")+data.future_event_count] : []),
    ...(data.balance_mismatch ? [tx("Ledger movement and current payable differ. Reconcile before sharing or paying.","စာရင်းလှုပ်ရှားမှုနှင့် လက်ရှိပေးရန်ငွေ မကိုက်ညီပါ။ မပေးချေမီ စစ်ဆေးပါ။")] : []),
  ] : [];
  const movements = data?.events.map(e => ({event:e, text:e.date+" · "+tx(...labels[e.kind])+(e.po_id ? " #"+e.po_id:"")+(e.method ? " · "+(methods[e.method]||e.method):""), amount:money(e.delta)})) || [];
  const orderRows = po => [
    [tx("Total","ကုန်ဝယ်ငွေ"),money(po.total)],
    [tx("Paid","ပေးချေပြီးငွေ"),money(po.paid)],
    [tx("Allowance / refund","လျှော့ငွေ / ပြန်ရငွေ"),money(po.allowance)+" / "+money(po.refund)],
    [tx("Current due","လက်ရှိပေးရန်"),money(po.current_due)],
    ...po.items.map(i => [i.name+" · "+i.sku+" · "+i.quantity+" "+tx("pairs","ရံ")+" × "+money(i.unit_cost),money(i.line_total)]),
  ];
  const orderTitle = po => "PO #"+po.id+" · "+po.date+" · "+(statuses[po.status] ? tx(...statuses[po.status]) : po.status);
  const reportName = data ? "supplier-"+supplier.id+"-"+data.scope+"-"+data.start+"-to-"+data.end : "supplier-statement";
  const proof = async (event,file) => {
    if (busy) return;
    if (file && file.size > 5*1024*1024) {setActionError(tx("Maximum screenshot size is 5 MB.","ပုံအရွယ် 5 MB အထိသာ တင်နိုင်ပါသည်။")); return;}
    setBusy(true); setActionError("");
    const url = path+"proofs/"+event.proof_kind+"/"+event.payment_id+"/";
    try {
      if (file) {
        const body = new FormData(); body.append("image",file);
        await api.post(url,body);
        setRefresh(x=>x+1);
      } else {
        const r = await api.get(url,{responseType:"blob"});
        if (r.data.type !== "image/jpeg") throw new Error("Unexpected image");
        download(r.data,"supplier-proof-"+event.proof_kind+"-"+event.payment_id+".jpg");
      }
    } catch(e) {setActionError(e.response?.status === 409 ? tx("Another proof exists; reload to view it.","အခြားပုံရှိပြီးသားပါ။ ပြန်ဖွင့်ကြည့်ပါ။") : tx("Screenshot request failed. Refresh to check before retrying.","ငွေလွှဲပုံ မအောင်မြင်ပါ။ ပြန်လည်စစ်ဆေးပါ။"));}
    finally {setBusy(false);}
  };
  const savePNG = async () => {
    if (!slip || busy) return;
    setBusy(true); setActionError("");
    try {
      await document.fonts.ready;
      const canvas = renderSupplierSlipPNG(document.createElement("canvas"),slip);
      const blob = await new Promise(resolve=>canvas.toBlob(resolve,"image/png"));
      if (!blob) throw new Error("Export failed");
      download(blob,reportName+".png");
    } catch {setActionError(tx("PNG too large or unavailable. Use Print / Save PDF, fewer POs or a shorter date range.","PNG ထုတ်မရပါ။ PDF ထုတ်ရန် သို့မဟုတ် ကုန်မှာစာ / ရက်စွဲ လျှော့ပါ။"));}
    finally {setBusy(false);}
  };
  return createPortal(
    <div className="ss-overlay">
      <section className="ss-card" role="dialog" aria-modal="true" aria-label={title}>
        <header className="ss-toolbar ss-no-print"><div><h2>{title}</h2><p>{supplier.name}</p></div><button onClick={onClose} disabled={busy}>{tx("Close","ပိတ်ရန်")}</button></header>
        <div className="ss-controls ss-no-print">
          <button className={mode==="selected"?"ss-primary":""} disabled={busy} onClick={()=>changeMode("selected")}>{tx("Select specific POs","လိုချင်သော ကုန်မှာစာ ရွေးရန်")}</button>
          <button className={mode==="period"?"ss-primary":""} disabled={busy} onClick={()=>changeMode("period")}>{tx("Full supplier / date range","ပေးသွင်းသူ စာရင်းအားလုံး / ရက်စွဲ")}</button>
        </div>
        {mode==="selected" && <div className="ss-picker ss-no-print">
          <h3>{tx("Select POs for this slip","စာရင်းရှင်း Slip ထဲ ပါမည့် ကုန်မှာစာ ရွေးရန်")}</h3>
          <p>{tx("Nothing is selected automatically. Search all recorded orders, including older orders. Only verified ordered or received POs can be selected.","အလိုအလျောက် မရွေးထားပါ။ ယခင် ကုန်မှာစာများအပါအဝင် အားလုံး ရှာနိုင်ပါသည်။ ငွေစာရင်းစစ်ဆေးပြီး မှာယူ / လက်ခံပြီးသော ကုန်မှာစာများသာ ရွေးနိုင်သည်။")}</p>
          <div className="ss-controls">
            <input className="ss-search" value={search} onChange={e=>setSearch(e.target.value)} placeholder={tx("Search PO #, date, product or SKU","PO နံပါတ်၊ ရက်စွဲ၊ ပစ္စည်းအမည်၊ SKU ရှာရန်")} aria-label={tx("Search purchase orders","ကုန်မှာစာ ရှာရန်")}/>
            <button disabled={busy||choiceLoading||choiceError} onClick={()=>choose([...new Set([...selectedIds,...visibleChoices.filter(po=>po.selectable).map(po=>po.id)])])}>{tx("Select all matching","ရှာတွေ့သော ကုန်မှာစာအားလုံး ရွေးရန်")}</button>
            <button disabled={busy||!selectedIds.length} onClick={()=>choose([])}>{tx("Clear selection","ရွေးချယ်မှု ဖျက်ရန်")}</button>
            <button disabled={busy||choiceLoading} onClick={()=>{clearPreview();setChoiceRefresh(x=>x+1);}}>{tx("Reload POs","ကုန်မှာစာ ပြန်ဖတ်ရန်")}</button>
          </div>
          <strong>{selectedIds.length} {tx("POs selected","ကုန်မှာစာ ရွေးထားသည်")} · {visibleChoices.length}/{choices.length} {tx("shown","ပြထားသည်")}</strong>
          {choiceLoading ? <p>{tx("Loading POs…","ကုန်မှာစာများ ဖတ်နေသည်…")}</p> : choiceError ? <p role="alert">{tx("Unable to load POs. Reload to continue.","ကုန်မှာစာ မဖတ်နိုင်ပါ။ ပြန်ဖတ်ပါ။")}</p> :
          <div className="ss-po-list">
            {!visibleChoices.length && <p>{tx("No matching POs.","ကိုက်ညီသော ကုန်မှာစာ မရှိပါ။")}</p>}
            {visibleChoices.map(po=><label className={"ss-po-option"+(po.selectable?"":" ss-po-ineligible")} key={po.id}>
              <input type="checkbox" disabled={busy||!po.selectable} checked={currentSelected.has(po.id)} onChange={e=>choose(e.target.checked?[...selectedIds,po.id]:selectedIds.filter(id=>id!==po.id))}/>
              <div><strong>{orderTitle(po)}</strong><p>{po.products.join(" / ")||"—"}</p>
              <small>{tx("Total","ကုန်ဝယ်ငွေ")}: {money(po.total)} · {po.selectable ? tx("Due","ပေးရန်")+": "+money(po.current_due) : !po.verified ? tx("Payment record not verified","ငွေစာရင်း မစစ်ဆေးရသေး") : tx("Not payable","ပေးရန်စာရင်း မပါဝင်")}</small></div>
            </label>)}
          </div>}
          <label className="ss-paper-option"><input type="checkbox" checked={includeOpening} disabled={busy} onChange={e=>{clearPreview();setIncludeOpening(e.target.checked);}}/>
          {tx("Also include paper opening balance (optional)","စာရင်းဟောင်း ပေးရန်ငွေကိုပါ ထည့်သွင်းရန် (လိုအပ်မှ ရွေးပါ)")}</label>
          {includeOpening && <p className="ss-alert">{tx("Include only if this paper balance does not duplicate any selected PO debt.","ရွေးထားသော ကုန်မှာစာ အကြွေးနှင့် ထပ်နေသော စာရင်းဟောင်းငွေ မဟုတ်ကြောင်း စစ်ဆေးပါ။")}</p>}
          <button className="ss-primary" disabled={busy||loading||choiceLoading||choiceError||!selectedIds.length} onClick={()=>{setReport(null);setError("");setAppliedSelection({ids:[...selectedIds],includeOpening});}}>{tx("Preview selected statement","ရွေးထားသော စာရင်း ပြရန်")}</button>
        </div>}
        {mode==="period" && <div className="ss-controls ss-no-print">
          {[7,14,30].map(n=><button key={n} disabled={busy} onClick={()=>changeRange(dateRange(n))}>{n} {tx("days","ရက်")}</button>)}
          <label>{tx("From","မှ")}<input type="date" value={range.start} max={range.end} disabled={busy} onChange={e=>changeRange({...range,start:e.target.value})}/></label>
          <label>{tx("To","အထိ")}<input type="date" value={range.end} min={range.start} max={todayMyanmar()} disabled={busy} onChange={e=>changeRange({...range,end:e.target.value})}/></label>
          <button disabled={busy||loading} onClick={()=>setRefresh(x=>x+1)}>{tx("Refresh","ပြန်စစ်ရန်")}</button>
        </div>}
        <div className="ss-controls ss-no-print">
          <button className="ss-primary" disabled={!slip||busy||loading} onClick={savePNG}>{tx("Download PNG","PNG ထုတ်ရန်")}</button>
          <button className="ss-primary" disabled={!slip||busy||loading} onClick={()=>window.print()}>{tx("Print / Save PDF","ပုံနှိပ် / PDF ထုတ်ရန်")}</button>
          <small>{tx("Share the saved slip manually in Viber. Proof images are private and not included.","ထုတ်ထားသော Slip ကို Viber မှာ ပို့နိုင်သည်။ ငွေလွှဲပုံများကို Slip ထဲ မထည့်ပါ။")}</small>
        </div>
        {actionError && <p className="ss-alert ss-no-print" role="alert">{actionError}</p>}
        {loading && <p className="ss-no-print">{tx("Loading statement…","စာရင်းဖတ်နေသည်…")}</p>}
        {error && <p role="alert" className="ss-alert ss-no-print">{error==="dates"?tx("Check dates.","ရက်စွဲ စစ်ဆေးပါ။"):error==="permission"?tx("Business administrator required.","Admin အကောင့် လိုအပ်ပါသည်။"):error==="selection"?tx("Could not generate selected statement. Check the selection, reload orders, or select fewer POs.","ရွေးထားသော စာရင်း ထုတ်မရပါ။ ကုန်မှာစာ ပြန်စစ်ပါ သို့မဟုတ် အရေအတွက် လျှော့ပါ။"):tx("Could not load a valid statement. Check connection or choose a shorter range.","စာရင်းဖတ်မရပါ။ အင်တာနက် သို့မဟုတ် ရက်စွဲအပိုင်းအခြား စစ်ဆေးပါ။")}</p>}
        {slip && <SupplierShareSlip slip={slip}/>}
        {data && !slip && <p className="ss-alert ss-no-print" role="alert">{tx("Purchase details could not be reconciled. Review the administrative details before exporting.","ကုန်မှာစာ အသေးစိတ်နှင့် ငွေစာရင်း မကိုက်ပါ။ Slip မထုတ်မီ အသေးစိတ် စစ်ဆေးပါ။")}</p>}
        {data && <details className="ss-admin-details ss-no-print">
          <summary>{tx("Administrative details & transfer screenshots","စီမံသူအတွက် အသေးစိတ်မှတ်တမ်းနှင့် ငွေလွှဲပုံများ")}</summary>
          <article className="ss-slip">
          <h2>{data.business_name}</h2><h3>{title}</h3>
          <p><strong>{data.supplier.name}</strong> · {dateText}</p>
          <p className="ss-scope"><strong>{scopeText}</strong></p>
          <small>{tx("Generated","ထုတ်ယူချိန်")}: {data.generated_at}</small>
          <dl className="ss-summary">{summary.map(([k,v],i)=><div key={k} className={i===summary.length-1?"ss-total":""}><dt>{k}</dt><dd>{money(v)}</dd></div>)}</dl>
          <h3>{tx("Account movements","စာရင်းလှုပ်ရှားမှုများ")}</h3>
          {!movements.length && <p>{tx("No activity during this period.","ဤကာလအတွင်း မှတ်တမ်းမရှိပါ။")}</p>}
          {movements.map((m,i)=><div key={i} className="ss-row"><div><span>{m.text}</span>
            {m.event.proof_kind && <div className="ss-proof ss-no-print">
              {m.event.reference && <small>{tx("Reference","ရည်ညွှန်းချက်")}: {m.event.reference}</small>}
              {m.event.proof_available ? <button disabled={busy} onClick={()=>proof(m.event)}>{tx("Download proof","ငွေလွှဲပုံ ကြည့်ရန်")}</button> :
                <label className="ss-file">{tx("Attach screenshot","ငွေလွှဲပုံ တွဲရန်")}<input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={e=>{const file=e.target.files?.[0];e.target.value="";if(file) proof(m.event,file);}}/></label>}
            </div>}
          </div><strong>{m.amount}</strong></div>)}
          <h3>{tx("Purchase order details (current)","ကုန်မှာစာ အသေးစိတ် (လက်ရှိ)")}</h3>
          {data.orders.map(po=><section key={po.id} className="ss-order"><h4>{orderTitle(po)}</h4>{orderRows(po).map(([k,v],i)=><div className="ss-row" key={i}><span>{k}</span><strong>{v}</strong></div>)}</section>)}
          <aside className="ss-notes">{warnings.map((w,i)=><p key={i}>{w}</p>)}</aside>
        </article></details>}
      </section>
    </div>,document.body
  );
}
