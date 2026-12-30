import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLanguage } from "../../i18n/LanguageContext";
import api from "../../libs/api";
import { METHODS, allocationTotal, buildPaymentRequest, display, newRequestId, parseMoney, paymentForm, validateCentre } from "../../libs/supplierPaymentCentre";
import "./SupplierPaymentCentre.css";

const methodLabels = {CASH:["Cash","ငွေသား"], BANK:["Bank transfer","ဘဏ်ငွေလွှဲ"], KPAY:["KPay","KPay"], AYA_PAY:["AYA Pay","AYA Pay"], CARD:["Card","ကတ်"], OTHER:["Other","အခြား"]};
const initial = today => ({total:"",date:today||"",method:"KPAY",reference:"",notes:"",opening:"",allocations:{}});
const imageOK = file => !file || (file.size > 0 && file.size <= 5*1024*1024 && ["image/png","image/jpeg","image/webp"].includes(file.type));
function saveBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href=url; anchor.download=name; document.body.append(anchor); anchor.click(); anchor.remove();
  setTimeout(()=>URL.revokeObjectURL(url),60000);
}

export default function SupplierPaymentCentre({supplier,onClose,onRecorded}) {
  const {language} = useLanguage();
  const tx = (en,my) => language === "my" ? my : en;
  const methodName = m => tx(...(methodLabels[m] || [m,m]));
  const path = "purchasing/suppliers/"+supplier.id+"/payment-centre/";
  // Session-scoped retry journal. Never persist the bank screenshot or auth token.
  const storageKey = "chue:payment-centre:v1:"+api.defaults.baseURL+":"+supplier.id;
  const [journalError,setJournalError] = useState(false);
  const [pending,setPending] = useState(null);
  const [snapshot,setSnapshot] = useState(null);
  const [draft,setDraft] = useState(()=>initial(""));
  const [file,setFile] = useState(null);
  const [fileKey,setFileKey] = useState(0);
  const [tab,setTab] = useState("new");
  const [page,setPage] = useState(1);
  const [refresh,setRefresh] = useState(0);
  const [search,setSearch] = useState("");
  const [busy,setBusy] = useState(false);
  const [loading,setLoading] = useState(true);
  const [loadError,setLoadError] = useState(false);
  const [notice,setNotice] = useState("");
  const [error,setError] = useState("");
  const [review,setReview] = useState(null);
  const guard = useRef(false);
  const modal = useRef(null);
  useEffect(()=>{
    try {
      const raw=sessionStorage.getItem(storageKey);
      if (raw) {
        const stored=JSON.parse(raw);
        if (typeof stored?.request_id !== "string" || !/^[a-f0-9-]{36}$/i.test(stored.request_id) || !Array.isArray(stored.po_allocations) || parseMoney(stored.total_amount) <= 0n) throw new Error("journal");
        setPending(stored);
      }
    } catch {setJournalError(true);}
    const before=document.body.style.overflow;
    document.body.style.overflow="hidden";
    modal.current?.focus();
    return ()=>{document.body.style.overflow=before;};
  },[storageKey]);
  useEffect(()=>{
    const c=new AbortController();
    let live=true;
    setLoading(true); setLoadError(false);
    api.get(path,{params:{history_page:page},signal:c.signal}).then(({data})=>{
      const valid=validateCentre(data,supplier.id);
      if (!live) return;
      setSnapshot(valid);
      setDraft(old=>({...old,date:old.date||valid.today}));
    }).catch(e=>{if(live && e.code!=="ERR_CANCELED"){setLoadError(true);setSnapshot(null);}})
      .finally(()=>{if(live)setLoading(false);});
    return ()=>{live=false;c.abort();};
  },[path,page,refresh,supplier.id]);

  const locked=busy || !!pending || !!review || loading || loadError || journalError;
  const change=(field,value)=>{setError("");setDraft(d=>({...d,[field]:value}));};
  const allocate=(id,value)=>{setError("");setDraft(d=>({...d,allocations:{...d.allocations,[id]:value}}));};
  const reload=()=>{setReview(null);setDraft(initial(snapshot?.today));setFile(null);setFileKey(k=>k+1);setRefresh(n=>n+1);};
  let allocated=null, remaining=null;
  try {allocated=allocationTotal(draft);remaining=parseMoney(draft.total)-allocated;} catch {}
  const errors={
    amount:tx("Enter a valid amount with up to two decimal places.","ငွေပမာဏကို ဒသမနှစ်နေရာအထိ မှန်ကန်စွာ ရိုက်ထည့်ပါ။"),
    total:tx("Enter the amount actually paid.","အမှန်တကယ် ပေးချေထားသော ငွေပမာဏ ထည့်ပါ။"),
    over:tx("An allocation exceeds the outstanding balance or is no longer payable.","ခွဲဝေပေးချေငွေက ပေးရန်ကျန်ငွေထက် များနေပါသည်။"),
    mismatch:tx("Allocate the full payment amount exactly.","ပေးချေငွေနှင့် ခွဲဝေပေးချေငွေ စုစုပေါင်း တူညီရပါမည်။"),
    date:tx("Select a valid payment date and method.","ပေးချေသည့်ရက်နှင့် ငွေပေးချေမှုနည်းလမ်း ရွေးပါ။"),
    opening_date:tx("Opening balance payments must be recorded today.","စာရင်းဟောင်း ငွေပေးချေမှုကို ယနေ့ရက်စွဲဖြင့် မှတ်တမ်းတင်ပါ။"),
    limit:tx("A payment can cover at most 500 POs.","တစ်ကြိမ်လျှင် ကုန်မှာစာ ၅၀၀ အထိ ခွဲဝေနိုင်ပါသည်။"),
    text:tx("Reference or note is too long.","ငွေလွှဲအမှတ် သို့မဟုတ် မှတ်ချက် ရှည်လွန်းပါသည်။"),
  };
  function prepare(e) {
    e.preventDefault();
    if(locked||!snapshot)return;
    try {
      if(!imageOK(file))throw new Error("image");
      setReview(buildPaymentRequest(snapshot,draft,newRequestId()));
      setError("");
    } catch(e) {setError(errors[e.message]||tx("Choose a valid screenshot (JPEG, PNG or WebP, up to 5 MB).","မှန်ကန်သော ငွေလွှဲပုံ (JPEG, PNG, WebP၊ 5 MB အထိ) ရွေးပါ။"));}
  }
  function clearJournal() {
    try {sessionStorage.removeItem(storageKey);} catch {setJournalError(true);}
    setPending(null);
  }
  async function submit(payload,proof) {
    if(guard.current)return;
    guard.current=true;setBusy(true);setError("");setNotice("");
    try {
      // Save the exact request before issuing any financial write.
      sessionStorage.setItem(storageKey,JSON.stringify(payload));
    } catch {
      setJournalError(true);setReview(null);setBusy(false);guard.current=false;return;
    }
    setPending(payload);setReview(null);
    try {
      const {data}=await api.post(path,paymentForm(payload,proof));
      if(data?.request_id!==payload.request_id || data?.total_amount!==payload.total_amount || !Number.isSafeInteger(data.id))throw new Error("receipt");
      clearJournal();
      setNotice(tx("Payment recorded successfully. Transfer #","ငွေပေးချေမှု မှတ်တမ်းတင်ပြီးပါပြီ။ ငွေလွှဲအမှတ် #")+data.id+
        (!data.proof_available?tx(" — screenshot can be attached in history."," — မှတ်တမ်းတွင် ငွေလွှဲပုံ ထည့်နိုင်ပါသည်။"):""));
      setDraft(initial(snapshot?.today));setFile(null);setFileKey(k=>k+1);
      setTab("history");setPage(1);setRefresh(n=>n+1);onRecorded?.();
    } catch(e) {
      const status=e.response?.status;
      // A 400/409 with this exact financial request and no evidence is a definitive rejection.
      // A proof conflict on the initial upload may refer to a previously recorded transfer;
      // retry the exact request without evidence to resolve it.
      if(status===400 || (status===409 && !proof)) {
        clearJournal();setReview(null);
        setError(status===409?tx("Balances or transfer reference changed. Reload and review the history before trying again.","လက်ကျန်ငွေ သို့မဟုတ် ငွေလွှဲအမှတ် ပြောင်းလဲနေပါသည်။ မှတ်တမ်းပြန်စစ်ပြီး အသစ်တင်ပါ။"):
          tx("Payment rejected. Review amounts, date and screenshot, then reload.","ပေးချေမှု လက်မခံပါ။ ငွေပမာဏ၊ ရက်စွဲနှင့် ပုံကို စစ်ဆေးပြီး ပြန်ဖွင့်ပါ။"));
        // Do not let a stale draft be submitted under a new request ID.
        setDraft(initial(snapshot?.today));setFile(null);setFileKey(k=>k+1);setRefresh(n=>n+1);
      } else {
        setError(tx("Payment result is not confirmed. Retry the SAME request below; do not record a new payment. If the screenshot is missing, attach it in history.","ပေးချေမှုရလဒ် မသေချာသေးပါ။ အောက်က မူလပေးချေမှုကိုသာ ပြန်စမ်းပါ။ အသစ်ထပ်မတင်ပါနှင့်။ ပုံမပါလျှင် မှတ်တမ်းထဲတွင် ထည့်ပါ။"));
      }
    } finally {guard.current=false;setBusy(false);}
  }
  async function evidence(batch,upload) {
    if(guard.current)return;
    if(upload&&!imageOK(upload)){setError(tx("Choose a JPEG, PNG or WebP screenshot up to 5 MB.","JPEG, PNG, WebP ပုံ 5 MB အထိ ရွေးပါ။"));return;}
    guard.current=true;setBusy(true);setError("");
    try {
      const url=path+batch.id+"/proof/";
      if(upload) {
        const form=new FormData();form.append("image",upload);
        await api.post(url,form);setRefresh(n=>n+1);
        setNotice(tx("Screenshot attached.","ငွေလွှဲပုံ ထည့်ပြီးပါပြီ။"));
      } else {
        const {data}=await api.get(url,{responseType:"blob"});
        saveBlob(data,"supplier-transfer-"+batch.id+".jpg");
      }
    } catch {setError(tx("Could not complete the screenshot action. Refresh history and try again.","ငွေလွှဲပုံ လုပ်ဆောင်မှု မအောင်မြင်ပါ။ မှတ်တမ်းပြန်ဖွင့်ပြီး စမ်းပါ။"));}
    finally {guard.current=false;setBusy(false);}
  }
  const visible=(snapshot?.orders||[]).filter(po=>("#"+po.id+" "+po.date+" "+po.products.map(i=>i.name+" "+i.sku).join(" ")).toLowerCase().includes(search.toLowerCase().trim()));
  function close(){if(!guard.current)onClose();}
  function modalKeys(e) {
    if(e.key==="Escape"&&!busy){e.preventDefault();close();return;}
    if(e.key!=="Tab")return;
    const controls=Array.from(modal.current?.querySelectorAll("button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled)")||[])
      .filter(el=>el.getClientRects().length>0);
    if(!controls.length){e.preventDefault();return;}
    const first=controls[0],last=controls[controls.length-1];
    if(e.shiftKey&&(document.activeElement===first||document.activeElement===modal.current)){e.preventDefault();last.focus();}
    else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}
  }
  return createPortal(<div className="spc-overlay" onKeyDown={modalKeys}>
    <section className="spc-modal" role="dialog" aria-modal="true" aria-label={tx("Supplier Payment Centre","ပေးသွင်းသူ ငွေပေးချေမှု")} tabIndex={-1} ref={modal}>
      <header className="spc-header"><div><h2>{tx("Supplier Payment Centre","ပေးသွင်းသူ ငွေပေးချေမှု")}</h2><p>{supplier.name}</p></div>
        <button type="button" className="spc-secondary" disabled={busy} onClick={close} aria-label={tx("Close","ပိတ်ရန်")}>✕</button></header>
      <div className="spc-tabs">
        <button type="button" className={tab==="new"?"spc-active":""} disabled={busy||!!review} onClick={()=>{setTab("new");setError("");}}>{tx("Record payment","ငွေပေးချေမှု မှတ်တမ်းတင်ရန်")}</button>
        <button type="button" className={tab==="history"?"spc-active":""} disabled={busy||!!review} onClick={()=>{setTab("history");setError("");}}>{tx("Payment history","ပေးချေမှုမှတ်တမ်း")}</button>
      </div>
      {notice&&<p role="status" className="spc-success">{notice}</p>}
      {error&&<p role="alert" className="spc-error">{error}</p>}
      {journalError&&<p role="alert" className="spc-error">{tx("Retry storage is unavailable. Payments are blocked to avoid duplicate recording. Check history before clearing browser data.","မူလပေးချေမှု မှတ်သားရန် မရပါ။ နှစ်ကြိမ်မှတ်တမ်းမတင်မိစေရန် ယာယီပိတ်ထားပါသည်။ မှတ်တမ်းကို စစ်ဆေးပါ။")}</p>}
      {pending&&<div className="spc-warning"><strong>{tx("Unconfirmed payment: ","အတည်မပြုရသေးသော ပေးချေမှု: ")}{display(pending.total_amount)}</strong>
        <p>{tx("Retry restores the same transfer, not a new payment. Attach any missing screenshot afterward.","မူလငွေပေးချေမှုကိုသာ ပြန်စမ်းပါမည်။ ပုံမပါလျှင် နောက်မှ ထည့်နိုင်ပါသည်။")}</p>
        <button type="button" className="spc-primary" disabled={busy||journalError} onClick={()=>submit(pending,null)}>{busy?tx("Checking…","စစ်ဆေးနေသည်…"):tx("Retry same payment","မူလပေးချေမှု ပြန်စမ်းရန်")}</button>
      </div>}
      {loading&&<p role="status">{tx("Loading supplier balances…","ပေးရန်ကျန်ငွေများ ရယူနေသည်…")}</p>}
      {loadError&&<div className="spc-error">{tx("Unable to load current balances.","လက်ရှိ ပေးရန်ကျန်ငွေ ရယူ၍မရပါ။")} <button type="button" className="spc-secondary" disabled={busy} onClick={()=>setRefresh(n=>n+1)}>{tx("Retry","ပြန်စမ်းရန်")}</button></div>}
      {snapshot&&tab==="new"&&<form onSubmit={prepare}>
        <div className="spc-summary"><div><span>{tx("Opening payable","စာရင်းဟောင်း ပေးရန်ငွေ")}</span><strong>{display(snapshot.opening_due)}</strong></div>
          <div><span>{tx("Verified PO payable","ကုန်မှာစာ ပေးရန်ငွေ")}</span><strong>{display(snapshot.orders.reduce((s,p)=>s+parseMoney(p.due,18),0n))}</strong></div></div>
        {snapshot.unverified_count>0&&<p className="spc-warning">{snapshot.unverified_count} {tx("unverified POs are excluded. Verify them separately; do not count historical payments twice.","စစ်ဆေးမထားသော ကုန်မှာစာများ မပါဝင်ပါ။ သီးသန့်စစ်ဆေးပြီး ယခင်ပေးချေငွေ ထပ်မတင်ပါနှင့်။")}</p>}
        <fieldset disabled={locked}>
          <h3>{tx("1. Actual payment","၁။ အမှန်တကယ် ပေးချေထားသောငွေ")}</h3>
          <div className="spc-grid">
            <label>{tx("Amount paid (MMK)","ပေးချေငွေ (ကျပ်)")}<input inputMode="decimal" value={draft.total} onChange={e=>change("total",e.target.value)} placeholder="0.00"/></label>
            <label>{tx("Payment method","ငွေပေးချေမှုနည်းလမ်း")}<select value={draft.method} onChange={e=>change("method",e.target.value)}>{METHODS.map(m=><option key={m} value={m}>{methodName(m)}</option>)}</select></label>
            <label>{tx("Payment date","ပေးချေသည့်ရက်")}<input type="date" max={snapshot.today} value={draft.date} onChange={e=>change("date",e.target.value)}/></label>
            <label>{tx("Transfer reference (optional)","ငွေလွှဲအမှတ် (ရှိပါက)")}<input maxLength={100} value={draft.reference} onChange={e=>change("reference",e.target.value)}/></label>
          </div>
          <label>{tx("Note (optional)","မှတ်ချက် (ရှိပါက)")}<textarea rows={2} maxLength={1000} value={draft.notes} onChange={e=>change("notes",e.target.value)}/></label>
          <label>{tx("Transfer screenshot (optional, up to 5 MB)","ငွေလွှဲ screenshot (ရှိပါက၊ ၅ MB အထိ)")}<input key={fileKey} type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>{setFile(e.target.files?.[0]||null);setError("");}}/></label>
          <h3>{tx("2. Allocate payment","၂။ ပေးချေငွေ ခွဲဝေသတ်မှတ်ရန်")}</h3>
          <div className="spc-alloc"><div><strong>{tx("Opening balance","စာရင်းဟောင်း ပေးရန်ငွေ")}</strong><small>{display(snapshot.opening_due)}</small></div>
            <input aria-label={tx("Opening balance amount","စာရင်းဟောင်း ပေးချေငွေ")} inputMode="decimal" placeholder="0.00" value={draft.opening} onChange={e=>change("opening",e.target.value)} disabled={parseMoney(snapshot.opening_due)===0n}/>
            <button className="spc-secondary" type="button" disabled={parseMoney(snapshot.opening_due)===0n} onClick={()=>change("opening",snapshot.opening_due)}>{tx("Full","အပြည့်")}</button></div>
          <p className="spc-help">{tx("Enter amounts for only the POs you want to pay. Leave the others blank. Opening balance payments use today's date.","ပေးချေလိုသော ကုန်မှာစာများတွင်သာ ငွေပမာဏထည့်ပါ။ ကျန်စာရင်းများ ချန်ထားပါ။ စာရင်းဟောင်းကို ယနေ့ရက်စွဲဖြင့် ပေးချေရပါမည်။")}</p>
          <input aria-label={tx("Search POs","ကုန်မှာစာ ရှာရန်")} placeholder={tx("Search PO number, product name or SKU","ကုန်မှာစာအမှတ်၊ ပစ္စည်းအမည်၊ SKU ရှာရန်")} value={search} onChange={e=>setSearch(e.target.value)}/>
          <p className="spc-help">{visible.length} / {snapshot.orders.length} {tx("payable POs","ပေးရန်ကျန် ကုန်မှာစာများ")}</p>
          <div className="spc-list">
            {visible.length===0&&<p>{tx("No matching outstanding POs.","ကိုက်ညီသော ပေးရန်ကျန် ကုန်မှာစာ မရှိပါ။")}</p>}
            {visible.map(po=><div key={po.id} className="spc-alloc"><div><strong>PO #{po.id} · {po.date}</strong><small>{po.products.map(i=>i.name+" ("+i.sku+")").join(", ")}</small><small className="spc-due">{tx("Due: ","ပေးရန်ကျန်: ")}{display(po.due)}</small></div>
              <input inputMode="decimal" aria-label={"PO #"+po.id+" "+tx("payment amount","ပေးချေငွေ")} placeholder="0.00" value={draft.allocations[po.id]||""} onChange={e=>allocate(po.id,e.target.value)}/>
              <button type="button" className="spc-secondary" onClick={()=>allocate(po.id,po.due)}>{tx("Full","အပြည့်")}</button>
            </div>)}
          </div>
          <button type="button" className="spc-secondary" onClick={()=>{setDraft(d=>({...d,allocations:{},opening:""}));setError("");}}>{tx("Clear allocations","ခွဲဝေမှု ရှင်းရန်")}</button>
        </fieldset>
        <div className="spc-totals"><div><span>{tx("Allocated total","ခွဲဝေပေးချေငွေ စုစုပေါင်း")}</span><strong>{allocated===null?"—":display(allocated)}</strong></div>
          <div><span>{tx("Unallocated difference","ခွဲဝေရန် ကျန်ငွေ")}</span><strong className={remaining===0n?"spc-green":"spc-red"}>{remaining===null?"—":display(remaining)}</strong></div></div>
        {!review&&<div className="spc-actions"><button type="button" className="spc-secondary" disabled={locked} onClick={reload}>{tx("Reload balances","လက်ကျန်ငွေ ပြန်ရယူရန်")}</button><button className="spc-primary" type="submit" disabled={locked}>{tx("Review payment","ပေးချေမှု စစ်ဆေးရန်")}</button></div>}
        {review&&<div className="spc-review"><h3>{tx("Confirm actual payment","ငွေပေးချေမှု အတည်ပြုရန်")}</h3><p>{methodName(review.method)} · {review.paid_on}</p>
          {review.po_allocations.map(p=><div key={p.po_id}>PO #{p.po_id} — <strong>{display(p.amount)}</strong></div>)}
          {parseMoney(review.opening_amount)>0n&&<div>{tx("Opening balance","စာရင်းဟောင်း")} — <strong>{display(review.opening_amount)}</strong></div>}
          <p><strong>{display(review.total_amount)}</strong></p>
          {file&&<p>{tx("Attached screenshot: ","ငွေလွှဲပုံ: ")}{file.name}</p>}
          <p>{tx("Confirm only after the money has actually been paid. This records the payment; it does not transfer money.","ငွေတကယ်ပေးချေပြီးမှ အတည်ပြုပါ။ မှတ်တမ်းသာ တင်ခြင်းဖြစ်ပြီး ငွေလွှဲပေးခြင်း မဟုတ်ပါ။")}</p>
          <div className="spc-actions"><button type="button" className="spc-secondary" onClick={()=>setReview(null)}>{tx("Edit","ပြန်ပြင်ရန်")}</button><button type="button" className="spc-primary" disabled={busy} onClick={()=>submit(review,file)}>{tx("Confirm & record","အတည်ပြု မှတ်တမ်းတင်ရန်")}</button></div>
        </div>}
      </form>}
      {snapshot&&tab==="history"&&<section>
        <p className="spc-help">{tx("Transfers recorded in this centre. Earlier individual PO payments remain in Supplier Statement.","ဤနေရာတွင် မှတ်တမ်းတင်ခဲ့သော ငွေပေးချေမှုများ။ ယခင် ပေးချေမှုများကို Supplier Statement တွင် ကြည့်နိုင်ပါသည်။")}</p>
        {snapshot.history.length===0&&<p>{tx("No transfers on this page.","ဤစာမျက်နှာမှာ ပေးချေမှုမရှိသေးပါ။")}</p>}
        {snapshot.history.map(b=><article className="spc-history" key={b.id}><div className="spc-history-title"><strong>#{b.id} · {methodName(b.method)} · {b.paid_on}</strong><strong>{display(b.total_amount)}</strong></div>
          {b.external_reference&&<p>{tx("Reference: ","ငွေလွှဲအမှတ်: ")}{b.external_reference}</p>}
          {b.po_allocations.map(p=><div key={p.po_id}>PO #{p.po_id} — {display(p.amount)}</div>)}
          {parseMoney(b.opening_amount)>0n&&<div>{tx("Opening balance","စာရင်းဟောင်း")} — {display(b.opening_amount)}</div>}
          {b.notes&&<p>{b.notes}</p>}
          <small>{tx("Recorded by: ","မှတ်တမ်းတင်သူ: ")}{b.recorded_by}</small>
          <div className="spc-actions">
            {b.proof_available?<button type="button" className="spc-secondary" disabled={busy} onClick={()=>evidence(b)}>{tx("Download screenshot","ငွေလွှဲပုံ ရယူရန်")}</button>:
              <label className="spc-upload">{tx("Attach screenshot","ငွေလွှဲပုံ ထည့်ရန်")}<input type="file" disabled={busy} accept="image/png,image/jpeg,image/webp" onChange={e=>{const f=e.target.files?.[0]; e.target.value="";if(f)evidence(b,f);}}/></label>}
          </div>
        </article>)}
        <div className="spc-actions"><button type="button" className="spc-secondary" disabled={loading||busy||page===1} onClick={()=>setPage(p=>p-1)}>{tx("Previous","ယခင်")}</button><span>{page}</span><button type="button" className="spc-secondary" disabled={loading||busy||!snapshot.has_next} onClick={()=>setPage(p=>p+1)}>{tx("Next","နောက်တစ်မျက်နှာ")}</button></div>
      </section>}
    </section>
  </div>,document.body);
}
