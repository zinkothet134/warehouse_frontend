import { useEffect, useRef, useState } from "react";
import { jwtDecode } from "jwt-decode";
import { useLanguage } from "../i18n/LanguageContext";
import api from "../libs/api";
import ReturnSettlementModal from "../components/sales/ReturnSettlementModal";
import VoucherPrintButton from "../components/sales/VoucherPrintButton";
import ReturnsAnalyticsPanel from "../components/sales/ReturnsAnalyticsPanel";
import CustomerReturnsModal from "../components/sales/CustomerReturnsModal";
import PurchaseOrderFinanceModal from "../components/purchasing/PurchaseOrderFinanceModal";
import "../assets/common/ReturnsCentre.css";

const tabs = [
  ["sales", "Find original sale"], ["returns", "Customer returns"],
  ["defective", "Defective stock"], ["exchanges", "Product exchanges"],
  ["purchases", "Find purchase order"], ["supplier_returns", "Supplier returns"],
  ["replacements", "Supplier replacements"], ["analytics", "Quality analytics"],
];
const my = {
  "Quality analytics": "အရည်အသွေး သုံးသပ်ချက်",
  "Financial settlement": "ငွေစာရင်းရှင်းရန်", "Financially settled": "ငွေစာရင်းရှင်းပြီး",
  "Returns & Exchanges": "ပြန်အပ် / လဲလှယ်မှု",
  "Find original sale": "မူလအရောင်း ရှာရန်", "Customer returns": "ဖောက်သည် ပြန်အပ်ပစ္စည်း",
  "Defective stock": "အနာပစ္စည်း (သီးသန့်)", "Product exchanges": "ပစ္စည်းလဲလှယ်မှုများ",
  "Find purchase order": "မူလကုန်မှာစာ ရှာရန်", "Supplier returns": "ပေးသွင်းသူထံ ပြန်ပို့မှုများ",
  "Supplier replacements": "ပေးသွင်းသူထံမှ လဲပေးပစ္စည်း",
  "Search name, SKU or reference": "အမည်၊ SKU သို့မဟုတ် အမှတ်စဉ် ရှာရန်",
  "Start date": "စတင်ရက်", "End date": "ဆုံးရက်", "Newest first": "နောက်ဆုံးမှတ်တမ်း အရင်", "Oldest first": "အစောဆုံးမှတ်တမ်း အရင်",
  "Reference": "အမှတ်စဉ်", "Customer / Supplier": "ဖောက်သည် / ပေးသွင်းသူ", "Products": "ကုန်ပစ္စည်းများ",
  "Quantity": "အရေအတွက်", "Status": "အခြေအနေ", "Date": "ရက်စွဲ", "Actions": "လုပ်ဆောင်ရန်",
  "Open customer returns": "ပြန်အပ် / လဲလှယ်မှု ကြည့်ရန်", "Open supplier returns": "ပေးသွင်းသူထံ ပြန်ပို့မှု ကြည့်ရန်",
  "Receive / review replacements": "လဲပေးပစ္စည်း လက်ခံ / ကြည့်ရန်", "Warehouse origin": "ဂိုဒေါင်မှ ပြန်ပို့မှု",
  "Customer origin": "ဖောက်သည်မှ ပြန်အပ်မှု", "Outstanding only": "ပြန်ရရန် ကျန်သည်များ", "Completed only": "ပြီးစီးသည်များ",
  "Financially settled pairs":"ငွေစာရင်းရှင်းပြီး အရေအတွက်", "All statuses": "အခြေအနေအားလုံး", "Received": "လက်ခံရရှိပြီး", "Outstanding": "ပြန်ရရန်ကျန်",
  "Awaiting replacement": "လဲပေးရန် စောင့်နေ", "Partially resolved": "တစ်စိတ်တစ်ပိုင်း ပြန်ရပြီး", "Completed": "ပြီးစီးပြီ",
  "Quarantined": "သီးသန့်ထားသည်", "Restocked": "လက်ကျန် ပြန်ထည့်ပြီး", "Dispatched": "ပြန်ပို့ပြီး",
  "Requested": "တောင်းဆိုထား", "Cancelled": "ပယ်ဖျက်ပြီး", "Exchanged": "လဲလှယ်ပြီး", "Not exchanged": "မလဲရသေး",
  "Additional payment": "ထပ်ပေးငွေ", "No matching records": "ကိုက်ညီသော မှတ်တမ်း မရှိပါ",
  "Matching records": "ကိုက်ညီသော မှတ်တမ်းများ", "Refresh": "စာရင်းပြန်ယူရန်", "Clear": "ရှင်းရန်", "Previous": "ယခင်", "Next": "နောက်တစ်ခု",
  "Start date must not be after end date.": "စရက်သည် ဆုံးရက်ထက် နောက်မကျရပါ။",
  "Business administrator required.": "လုပ်ငန်း Admin သာ အသုံးပြုနိုင်ပါသည်။",
  "Manage physical returns and replacements. Opening this page does not change stock or payments.": "ပြန်အပ်ပစ္စည်း၊ လဲလှယ်မှုနှင့် ပေးသွင်းသူထံ ပြန်ပို့မှု စီမံရန်။ စာရင်းကြည့်ရုံဖြင့် လက်ကျန်နှင့် ငွေစာရင်း မပြောင်းပါ။",
  "Quarantined customer returns only; warehouse return requests appear under Supplier returns.": "သီးသန့်ထားသော ဖောက်သည် ပြန်အပ်ပစ္စည်းများသာ ဖြစ်ပါသည်။ ဂိုဒေါင် ပြန်ပို့မှုများကို ပေးသွင်းသူ ပြန်ပို့မှုတွင် ကြည့်ပါ။",
  "Dates use Myanmar time. Replacement dates refer to dispatch.": "ရက်စွဲများသည် မြန်မာစံတော်ချိန်ဖြစ်သည်။ ပြန်လဲပစ္စည်းရက်စွဲသည် ပြန်ပို့သည့်ရက် ဖြစ်သည်။",
};
const reasons = { DEFECTIVE:"Damaged or defective", DAMAGED:"Damaged or defective", WRONG_SIZE:"Wrong size", WRONG_PRODUCT:"Wrong product", OTHER:"Other" };
const statuses = { COMPLETED:"Completed", RECEIVED:"Received", QUARANTINE:"Quarantined", RESTOCK:"Restocked", DISPATCHED:"Dispatched", RETURNED:"Dispatched", REQUESTED:"Requested", CANCELLED:"Cancelled", AWAITING:"Awaiting replacement", PARTIAL:"Partially resolved" };
const admin = () => { try { return jwtDecode(localStorage.getItem("access")).role === "ADMIN"; } catch { return false; } };
const errorText = e => { const data=e.response?.data; return typeof data?.detail==="string" ? data.detail : data ? JSON.stringify(data) : e.message; };
const dateText = value => value ? new Date(value).toLocaleString("en-GB",{timeZone:"Asia/Yangon",year:"numeric",month:"short",day:"2-digit",hour:"2-digit",minute:"2-digit"}) : "—";
const ref = (prefix,id) => `${prefix}-${String(id).padStart(6,"0")}`;
export default function ReturnsCentre(){
  const { language,t }=useLanguage(); const tr=s=>language==="my"&&my[s]?my[s]:t(s);
  const allowed=admin();
  const [tab,setTab]=useState("returns"), [search,setSearch]=useState(""), [query,setQuery]=useState("");
  const [start,setStart]=useState(""), [end,setEnd]=useState(""), [sort,setSort]=useState("newest");
  const [source,setSource]=useState("WAREHOUSE"), [replacementStatus,setReplacementStatus]=useState("OUTSTANDING");
  const [page,setPage]=useState(1), [revision,setRevision]=useState(0), [result,setResult]=useState(null);
  const [modal,setModal]=useState(null), [opening,setOpening]=useState(false), [actionError,setActionError]=useState("");
  const openSeq=useRef(0);
  const badDate=Boolean(start&&end&&start>end);
  useEffect(()=>{const timer=setTimeout(()=>{setQuery(search.trim());setPage(1);},300);return ()=>clearTimeout(timer);},[search]);
  const key=JSON.stringify([tab,query,start,end,sort,source,replacementStatus,page,revision]);
  useEffect(()=>{
    if(!allowed||badDate||tab==="analytics")return;
    const controller=new AbortController(); let live=true;
    const params={tab,search:query,sort,page,source,replacement_status:replacementStatus,...(start?{start}:{}),...(end?{end}:{})};
    api.get("sales/returns-centre/",{params,signal:controller.signal}).then(r=>{if(live)setResult({key,data:r.data});}).catch(e=>{if(live)setResult({key,error:errorText(e)});});
    return ()=>{live=false;controller.abort();};
  },[allowed,badDate,key,tab,query,start,end,sort,source,replacementStatus,page,revision]);
  useEffect(()=>()=>{openSeq.current++;},[]);
  const current=result?.key===key&&search.trim()===query&&!badDate?result:null;
  const data=current?.data;
  const refresh=()=>setRevision(v=>v+1);
  const clear=()=>{setSearch("");setQuery("");setStart("");setEnd("");setSort("newest");setPage(1);};
  const close=()=>{setModal(null);refresh();};
  async function openCustomer(id){
    if(opening||modal)return;
    const seq=++openSeq.current;setOpening(true);setActionError("");
    try{const r=await api.get(`sales/orders/${id}/`);if(seq===openSeq.current)setModal({kind:"customer",order:r.data});}
    catch(e){if(seq===openSeq.current)setActionError(errorText(e));}
    finally{if(seq===openSeq.current)setOpening(false);}
  }
  if(!allowed)return <main className="rc-page"><h1>{tr("Returns & Exchanges")}</h1><p role="alert">{tr("Business administrator required.")}</p></main>;
  return <><main className="rc-page">
    <header><h1>{tr("Returns & Exchanges")}</h1><p>{tr("Manage physical returns and replacements. Opening this page does not change stock or payments.")}</p></header>
    <nav className="rc-tabs" aria-label={tr("Returns & Exchanges")}>{tabs.map(([id,label])=><button type="button" key={id} aria-pressed={tab===id} className={tab===id?"rc-active":""} disabled={opening} onClick={()=>{setTab(id);setPage(1);setActionError("");}}>{tr(label)}</button>)}</nav>
    {tab==="analytics"?<ReturnsAnalyticsPanel/>:<>
    <section className="rc-filters" aria-label="Filters">
      <label className="rc-search">{tr("Search name, SKU or reference")}<input value={search} maxLength={150} onChange={e=>setSearch(e.target.value)} placeholder="REC-000125 / SKU / ..." /></label>
      <label>{tr("Start date")}<input type="date" value={start} onChange={e=>{setStart(e.target.value);setPage(1);}}/></label>
      <label>{tr("End date")}<input type="date" value={end} onChange={e=>{setEnd(e.target.value);setPage(1);}}/></label>
      <label>{tr("Sort by")}<select value={sort} onChange={e=>{setSort(e.target.value);setPage(1);}}><option value="newest">{tr("Newest first")}</option><option value="oldest">{tr("Oldest first")}</option></select></label>
      {tab==="replacements"&&<><label>{tr("Source")}<select value={source} onChange={e=>{setSource(e.target.value);setPage(1);}}><option value="WAREHOUSE">{tr("Warehouse origin")}</option><option value="CUSTOMER">{tr("Customer origin")}</option></select></label><label>{tr("Status")}<select value={replacementStatus} onChange={e=>{setReplacementStatus(e.target.value);setPage(1);}}><option value="OUTSTANDING">{tr("Outstanding only")}</option><option value="COMPLETED">{tr("Completed only")}</option><option value="ALL">{tr("All statuses")}</option></select></label></>}
      <div className="rc-controls"><button type="button" onClick={clear}>{tr("Clear")}</button><button type="button" onClick={refresh}>{tr("Refresh")}</button></div>
    </section>
    <p className="rc-hint">{tr("Dates use Myanmar time. Replacement dates refer to dispatch.")}</p>
    {tab==="defective"&&<p className="rc-hint">{tr("Quarantined customer returns only; warehouse return requests appear under Supplier returns.")}</p>}
    {badDate&&<p className="rc-error" role="alert">{tr("Start date must not be after end date.")}</p>}
    {actionError&&<p role="alert" className="rc-error">{actionError}</p>}
    {current?.error&&<p role="alert" className="rc-error">{current.error}</p>}
    {!current&&!badDate&&<p role="status">{tr("Loading...")}</p>}
    {data&&<><p role="status" className="rc-count">{tr("Matching records")}: {data.count}</p>
      <div className="rc-table-wrap"><table className="rc-table"><thead><tr>{["Reference","Date","Customer / Supplier","Products","Quantity","Status","Actions"].map(label=><th key={label}>{tr(label)}</th>)}</tr></thead><tbody>
        {data.results.map(r=><tr key={r.reference}><td><strong>{r.reference}</strong>{r.order_id&&r.reference!==ref("REC",r.order_id)&&<small>{ref("REC",r.order_id)}</small>}{r.po_id&&r.reference!==ref("PO",r.po_id)&&<small>{ref("PO",r.po_id)}</small>}</td><td>{dateText(r.date)}</td><td>{r.party||"—"}</td><td className="rc-product">{r.product||"—"}</td><td>{r.quantity}{r.received!=null&&<><small>{tr("Received")}: {r.received}</small><small>{tr("Financially settled pairs")}: {r.settled??0}</small><small>{tr("Outstanding")}: {r.outstanding}</small></>}</td><td><span className="rc-status">{tr(statuses[r.status]||r.status)}</span>{r.reason&&<small>{tr(reasons[r.reason]||r.reason)}</small>}{r.exchanged!=null&&<small>{tr(r.financially_settled?"Financially settled":r.exchanged?"Exchanged":"Not exchanged")}</small>}{r.additional_paid!=null&&<small>{tr("Additional payment")}: {Number(r.additional_paid).toLocaleString()} MMK</small>}</td><td><div className="rc-actions">{r.order_id&&tab!=="replacements"&&<button type="button" disabled={opening} onClick={()=>openCustomer(r.order_id)}>{tr("Open customer returns")}</button>}{r.order_id&&(tab==="returns"||tab==="sales")&&<button type="button" disabled={opening} onClick={()=>setModal({kind:"settlement",id:r.order_id})}>{tr("Financial settlement")}</button>}{r.po_id&&<button type="button" disabled={opening} onClick={()=>setModal({kind:"supplier",id:r.po_id,initialTab:tab==="replacements"?"replacements":"returns"})}>{tr(tab==="replacements"?"Receive / review replacements":"Open supplier returns")}</button>}{(tab==="returns"||tab==="defective")&&<VoucherPrintButton kind="customer-return" recordId={Number(r.reference.split("-")[1])} disabled={opening}/>}{tab==="returns"&&r.status==="DISPATCHED"&&<VoucherPrintButton kind="customer-dispatch" recordId={Number(r.reference.split("-")[1])} disabled={opening} label="Print dispatch voucher"/>}{tab==="exchanges"&&<VoucherPrintButton kind="exchange" recordId={Number(r.reference.split("-")[1])} disabled={opening}/>}{tab==="supplier_returns"&&r.status==="RETURNED"&&<VoucherPrintButton kind="warehouse-dispatch" recordId={Number(r.reference.split("-")[1])} disabled={opening} label="Print dispatch voucher"/>}</div></td></tr>)}
      </tbody></table>{!data.results.length&&<p className="rc-empty">{tr("No matching records")}</p>}</div>
      <div className="rc-pagination"><button type="button" disabled={data.page<=1||opening} onClick={()=>setPage(data.page-1)}>{tr("Previous")}</button><span>{tr("Page")} {data.page} / {data.pages}</span><button type="button" disabled={data.page>=data.pages||opening} onClick={()=>setPage(data.page+1)}>{tr("Next")}</button></div>
    </>}
    </>}
    </main>
    {modal?.kind==="settlement"&&<ReturnSettlementModal orderId={modal.id} onClose={close}/>}
    {modal?.kind==="customer"&&<CustomerReturnsModal order={modal.order} onClose={close}/>}
    {modal?.kind==="supplier"&&<PurchaseOrderFinanceModal orderId={modal.id} initialTab={modal.initialTab} onClose={close}/>}
  </>;
}
