import {useEffect,useMemo,useState} from "react";
import {createPortal} from "react-dom";
import {Link} from "react-router-dom";
import {jwtDecode} from "jwt-decode";
import {Download, Printer, RefreshCw, Search, Wallet, AlertTriangle, CalendarClock, Banknote} from "lucide-react";
import {useLanguage} from "../i18n/LanguageContext";
import api from "../libs/api";
import {cents,money,periodFor,todayMyanmar,validRange,validateDashboard,filterSuppliers,methodsText,bucketText} from "../libs/supplierPayableDashboard";
import {downloadPayableWorkbook,reportMeta,reportSections,printCell} from "../libs/supplierPayableExport";
import "./SupplierPayableDashboard.css";

const PAGE_SIZE=30;
function roleAllowed() {
  try {return jwtDecode(localStorage.getItem("access")||"").role==="ADMIN";}catch{return false;}
}
export default function SupplierPayableDashboard() {
  const {language}=useLanguage();
  if(!roleAllowed())return <div className="spd-page"><h2>{language==="my"?"စီမံသူသာ ကြည့်ရှုနိုင်ပါသည်။":"Business administrator access required."}</h2><Link to="/dashboard">{language==="my"?"ပင်မစာမျက်နှာ":"Dashboard"}</Link></div>;
  return <DashboardBody/>;
}
function DashboardBody() {
  const {language}=useLanguage();
  const tx=(en,my)=>language==="my"?my:en;
  const [requested,setRequested]=useState(null);
  const [draft,setDraft]=useState(()=>periodFor("month",todayMyanmar()));
  const [data,setData]=useState(null);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState("");
  const [rangeError,setRangeError]=useState("");
  const [exportError,setExportError]=useState("");
  const [exporting,setExporting]=useState(false);
  const [refresh,setRefresh]=useState(0);
  const [search,setSearch]=useState("");
  const [supplierFilter,setSupplierFilter]=useState("all");
  const [supplierPage,setSupplierPage]=useState(1);
  const [poSearch,setPOSearch]=useState("");
  const [poFilter,setPOFilter]=useState("overdue");
  const [poPage,setPOPage]=useState(1);
  const [showSupplierMethods,setShowSupplierMethods]=useState(false);
  const [methodPage,setMethodPage]=useState(1);

  useEffect(()=>{
    const controller=new AbortController();let active=true;
    setLoading(true);setData(null);setError("");setExportError("");
    api.get("purchasing/payable-dashboard/",{params:requested||{},signal:controller.signal}).then(({data:raw})=>{
      const valid=validateDashboard(raw,requested);
      if(!active)return;
      setData(valid);
      setDraft({start:valid.start,end:valid.end});
      setSupplierPage(1);setPOPage(1);setMethodPage(1);
    }).catch(e=>{
      if(!active||e.code==="ERR_CANCELED")return;
      setError(e.response?.status===403?"permission":"load");
    }).finally(()=>{if(active)setLoading(false);});
    return ()=>{active=false;controller.abort();};
  },[requested,refresh]);

  useEffect(()=>{
    document.body.classList.add("spd-print-mode");
    return ()=>document.body.classList.remove("spd-print-mode");
  },[]);
  function applyPeriod(period) {
    if(!validRange(period.start,period.end,data?.as_of||todayMyanmar())){
      setRangeError("invalid");return;
    }
    setRangeError("");setDraft(period);setData(null);setLoading(true);
    setRequested({...period});
  }
  const supplierRows=useMemo(()=>data?filterSuppliers(data.suppliers,search,supplierFilter):[],[data,search,supplierFilter]);
  const poRows=useMemo(()=>{
    const q=poSearch.trim().toLowerCase();
    return (data?.open_orders||[]).filter(p=>(poFilter==="all"||p.bucket===poFilter)&&("#"+p.id+" "+p.supplier_name).toLowerCase().includes(q));
  },[data,poSearch,poFilter]);
  const methods=data?.payment_methods||[];
  const details=data?.supplier_payment_methods||[];
  const labelMethod=m=>methodsText[m][language==="my"?1:0];
  const labelBucket=b=>bucketText[b][language==="my"?1:0];
  const format=v=>money(v);
  const currency=tx("MMK","ကျပ်");
  const s=data?.summary;
  async function excel() {
    if(!data||loading||exporting)return;
    setExporting(true);setExportError("");
    try {await downloadPayableWorkbook(data,language);}
    catch {setExportError(tx("Excel export failed. Please try again.","Excel ထုတ်ယူ၍မရပါ။ ပြန်စမ်းပါ။"));}
    finally{setExporting(false);}
  }
  function printReport() {
    if(data&&!loading&&!exporting)window.print();
  }
  function pager(page,setPage,count) {
    const total=Math.max(1,Math.ceil(count/PAGE_SIZE));
    return <div className="spd-pager"><button type="button" className="spd-secondary" disabled={page<=1} onClick={()=>setPage(x=>x-1)}>{tx("Previous","ယခင်")}</button><span>{page} / {total} · {count} {tx("records","စာရင်း")}</span><button type="button" className="spd-secondary" disabled={page>=total} onClick={()=>setPage(x=>x+1)}>{tx("Next","နောက်တစ်မျက်နှာ")}</button></div>;
  }
  function paidCell(value){return <td className="spd-number">{format(value)}</td>;}
  return <main className="spd-page">
    <header className="spd-header">
      <div><h1>{tx("Supplier Payable Dashboard","ပေးသွင်းသူ ပေးရန်ကျန်ငွေစာရင်း")}</h1><p>{tx("Current payables, overdue purchase orders and payment activity.","လက်ရှိ ပေးရန်ကျန်ငွေ၊ ရက်ကျော်ကုန်မှာစာနှင့် ငွေပေးချေမှုစာရင်းများ")}</p></div>
      <div className="spd-actions">
        <Link className="spd-secondary spd-link" to="/purchasing/suppliers">{tx("Suppliers","ပေးသွင်းသူများ")}</Link>
        <button className="spd-secondary" type="button" disabled={loading||exporting} onClick={()=>{setRefresh(n=>n+1);setRangeError("");}}><RefreshCw size={17}/>{tx("Refresh","ပြန်ရယူရန်")}</button>
        <button className="spd-secondary" type="button" disabled={!data||loading||exporting} onClick={printReport}><Printer size={17}/>{tx("Print / Save PDF","ပုံနှိပ် / PDF ထုတ်ရန်")}</button>
        <button className="spd-primary" type="button" disabled={!data||loading||exporting} onClick={excel}><Download size={17}/>{exporting?tx("Exporting…","ထုတ်ယူနေသည်…"):tx("Export Excel","Excel ထုတ်ရန်")}</button>
      </div>
    </header>
    <section className="spd-panel spd-period">
      <div><h2>{tx("Payment period","ငွေပေးချေမှုကာလ")}</h2>
        <p className="spd-muted">{tx("The date filter applies to actual recorded payments only. Outstanding amounts are current balances.","ရက်စွဲရွေးချယ်မှုသည် မှတ်တမ်းတင်ထားသည့် ပေးချေငွေအတွက်သာ ဖြစ်ပါသည်။ ပေးရန်ငွေသည် လက်ရှိကြွေးကျန်ဖြစ်ပါသည်။")}</p>
      </div>
      <div className="spd-presets">
        {[["today",tx("Today","ယနေ့")],["week",tx("This week","ယခုအပတ်")],["month",tx("This month","ယခုလ")]].map(([key,label])=><button type="button" key={key} className="spd-secondary" disabled={loading||exporting} onClick={()=>applyPeriod(periodFor(key,data?.as_of||todayMyanmar()))}>{label}</button>)}
      </div>
      <form className="spd-date-form" onSubmit={e=>{e.preventDefault();applyPeriod(draft);}}>
        <label>{tx("From","မှ")}<input type="date" required max={data?.as_of||todayMyanmar()} value={draft.start} onChange={e=>setDraft(d=>({...d,start:e.target.value}))}/></label>
        <label>{tx("To","အထိ")}<input type="date" required max={data?.as_of||todayMyanmar()} value={draft.end} onChange={e=>setDraft(d=>({...d,end:e.target.value}))}/></label>
        <button type="submit" className="spd-primary" disabled={loading||exporting}>{tx("Apply","ပြသရန်")}</button>
      </form>
      {rangeError&&<p className="spd-error" role="alert">{tx("Choose a valid date range up to 366 days, ending today or earlier.","ယနေ့အထိ ရက် ၃၆၆ ရက်ထက်မပိုသော မှန်ကန်သည့် ကာလရွေးပါ။")}</p>}
    </section>
    {loading&&<p role="status" className="spd-panel">{tx("Loading current balances and payments…","လက်ရှိ ပေးရန်ငွေနှင့် ပေးချေမှုများ ရယူနေသည်…")}</p>}
    {error&&<p role="alert" className="spd-error">{error==="permission"?tx("Business administrator access required.","စီမံသူသာ ကြည့်ရှုနိုင်ပါသည်။"):tx("Unable to load a consistent report. Refresh and try again.","စာရင်းအချက်အလက် ရယူ၍မရပါ။ ပြန်ရယူပါ။")}</p>}
    {exportError&&<p role="alert" className="spd-error">{exportError}</p>}
    {data&&s&&<>
      <div className="spd-context"><strong>{data.business_name}</strong><span>{tx("Current balance: ","လက်ရှိစာရင်း : ")}{data.as_of}</span><span>{tx("Payment period: ","ပေးချေမှုကာလ : ")}{data.start} — {data.end}</span></div>
      <section className="spd-cards">
        {[
          [Wallet,tx("Known outstanding","စုစုပေါင်း ပေးရန်ကျန်ငွေ"),s.total_due,s.outstanding_supplier_count+" "+tx("suppliers","ပေးသွင်းသူ"),"total"],
          [AlertTriangle,tx("Overdue","ရက်ကျော် ပေးရန်ငွေ"),s.overdue,s.overdue_po_count+" "+tx("purchase orders","ကုန်မှာစာ"),"overdue"],
          [CalendarClock,tx("Due today","ယနေ့ ပေးရန်ငွေ"),s.due_today,tx("Based on PO payment due date","ငွေပေးချေရမည့်ရက်အလိုက်"),"today"],
          [Banknote,tx("Paid in selected period","ကာလအတွင်း ပေးချေငွေ"),s.period_paid,tx("Actual recorded payments","အမှန်တကယ် ပေးချေမှု"),"paid"]
        ].map(([Icon,label,value,hint,kind])=><article className={"spd-card "+kind} key={kind}><div className="spd-card-label"><Icon size={20}/>{label}</div><strong>{format(value)} <small>{currency}</small></strong><p>{hint}</p></article>)}
      </section>
      <section className="spd-breakdown spd-panel">
        {[[tx("Opening payable","စာရင်းဟောင်း ပေးရန်ငွေ"),s.opening_due],[tx("Verified PO payable","ကုန်မှာစာ ပေးရန်ငွေ"),s.po_due],[tx("Upcoming PO payable","ရက်မကျော်သေးသော PO"),s.upcoming],[tx("No due date (including opening)","ရက်သတ်မှတ်မထားသော ပေးရန်ငွေ (စာရင်းဟောင်းပါ)"),s.undated_total]].map(([label,value])=><div key={label}><span>{label}</span><strong>{format(value)} <small>{currency}</small></strong></div>)}
      </section>
      {s.unverified_po_count>0&&<div className="spd-warning" role="status"><AlertTriangle size={19}/><span>{s.unverified_po_count} {tx("unverified POs excluded from the known payable total. Verify historical PO payment records separately.","မစစ်ဆေးရသေးသော ကုန်မှာစာများကို ပေးရန်ကျန်ငွေ စုစုပေါင်းတွင် မထည့်ထားပါ။ ယခင်ပေးချေမှုစာရင်းများကို သီးခြားစစ်ဆေးပါ။")}</span></div>}
      <section className="spd-panel">
        <div className="spd-section-head"><div><h2>{tx("Payment method summary","ငွေပေးချေမှုနည်းလမ်းအလိုက်")}</h2><p className="spd-muted">{tx("Selected period · actual payments, before supplier refunds","ရွေးထားသောကာလ · ပြန်ရငွေ မနုတ်ထားသည့် ပေးချေမှုများ")}</p></div></div>
        <div className="spd-method-grid">{methods.filter(m=>cents(m.total_paid)>0n).length===0?<p className="spd-muted">{tx("No recorded payments in this period.","ဤကာလတွင် ပေးချေမှုမှတ်တမ်း မရှိပါ။")}</p>:methods.filter(m=>cents(m.total_paid)>0n).map(m=>{
          // Percentage is only a visual bar (integer arithmetic); all displayed money stays exact.
          const ratio=cents(s.period_paid)===0n?0:Number(cents(m.total_paid)*1000n/cents(s.period_paid))/10;
          return <div className="spd-method" key={m.method}><div><strong>{labelMethod(m.method)}</strong><strong>{format(m.total_paid)} {currency}</strong></div><div className="spd-bar" aria-hidden="true"><span style={{width:ratio+"%"}}/></div><small>{tx("PO","ကုန်မှာစာ")}: {format(m.po_paid)} · {tx("Opening","စာရင်းဟောင်း")}: {format(m.opening_paid)}</small></div>;
        })}</div>
        <div className="spd-summary-line"><span>{tx("Total PO payments","ကုန်မှာစာ ပေးချေငွေ စုစုပေါင်း")}: <strong>{format(s.period_po_paid)} {currency}</strong></span><span>{tx("Total opening payments","စာရင်းဟောင်း ပေးချေငွေ စုစုပေါင်း")}: <strong>{format(s.period_opening_paid)} {currency}</strong></span></div>
        {cents(s.excluded_legacy_paid)>0n&&<p className="spd-muted">{tx("Historical payment acknowledgements excluded: ","မပါဝင်သော ယခင်ပေးပြီးဟု မှတ်သားခဲ့သည့်ငွေ: ")}{format(s.excluded_legacy_paid)} {currency}</p>}
        <button type="button" className="spd-secondary" onClick={()=>setShowSupplierMethods(v=>!v)}>{showSupplierMethods?tx("Hide supplier breakdown","ပေးသွင်းသူအလိုက် စာရင်း ပိတ်ရန်"):tx("Show by supplier and method","ပေးသွင်းသူနှင့် နည်းလမ်းအလိုက် ကြည့်ရန်")}</button>
        {showSupplierMethods&&<><div className="spd-table-wrap"><table><thead><tr><th>{tx("Supplier","ပေးသွင်းသူ")}</th><th>{tx("Method","နည်းလမ်း")}</th><th>{tx("PO paid","ကုန်မှာစာ ပေးငွေ")}</th><th>{tx("Opening paid","စာရင်းဟောင်း ပေးငွေ")}</th><th>{tx("Total paid","စုစုပေါင်း ပေးငွေ")}</th></tr></thead><tbody>{details.slice((methodPage-1)*PAGE_SIZE,methodPage*PAGE_SIZE).map(r=><tr key={r.supplier_id+":"+r.method}><td>{r.supplier_name}</td><td>{labelMethod(r.method)}</td>{paidCell(r.po_paid)}{paidCell(r.opening_paid)}{paidCell(r.total_paid)}</tr>)}</tbody></table></div>{!details.length&&<p>{tx("No payments.","ပေးချေမှု မရှိပါ။")}</p>}{pager(methodPage,setMethodPage,details.length)}</>}
      </section>

      <section className="spd-panel">
        <div className="spd-section-head"><div><h2>{tx("Supplier balances","ပေးသွင်းသူအလိုက် ပေးရန်ကျန်ငွေ")}</h2><p className="spd-muted">{tx("Amounts in MMK · sorted by outstanding balance","ကျပ်ဖြင့် ပြသထားပြီး ပေးရန်ကျန်ငွေအလိုက် စီထားပါသည်။")}</p></div><div className="spd-controls"><label className="spd-search"><Search size={17}/><input aria-label={tx("Search suppliers","ပေးသွင်းသူ ရှာရန်")} placeholder={tx("Search supplier","ပေးသွင်းသူ ရှာရန်")} value={search} onChange={e=>{setSearch(e.target.value);setSupplierPage(1);}}/></label><select aria-label={tx("Balance filter","စာရင်းစစ်ထုတ်ရန်")} value={supplierFilter} onChange={e=>{setSupplierFilter(e.target.value);setSupplierPage(1);}}><option value="all">{tx("All suppliers","ပေးသွင်းသူအားလုံး")}</option><option value="outstanding">{tx("Outstanding only","ပေးရန်ကျန်သူများ")}</option><option value="overdue">{tx("Overdue only","ရက်ကျော်သူများ")}</option><option value="unverified">{tx("Unverified POs","မစစ်ရသေးသော PO")}</option></select></div></div>
        <div className="spd-table-wrap"><table><thead><tr>{[tx("Supplier","ပေးသွင်းသူ"),tx("Opening","စာရင်းဟောင်း"),tx("PO payable","ကုန်မှာစာ"),tx("Known due","စုစုပေါင်း ပေးရန်ကျန်"),tx("Overdue","ရက်ကျော်"),tx("Due today","ယနေ့ပေးရန်"),tx("No due date","ရက်မရှိ"),tx("Period paid","ကာလပေးချေငွေ"),tx("Unverified POs","မစစ်ရသေးသော PO")].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>
          {supplierRows.slice((supplierPage-1)*PAGE_SIZE,supplierPage*PAGE_SIZE).map(r=><tr key={r.id}><td><strong>{r.name}</strong></td>{paidCell(r.opening_due)}{paidCell(r.po_due)}<td className="spd-number spd-total-cell">{format(r.total_due)}</td><td className={"spd-number "+(cents(r.overdue)>0n?"spd-overdue-text":"")}>{format(r.overdue)}</td>{paidCell(r.due_today)}{paidCell(r.undated_total)}{paidCell(r.period_paid)}<td className="spd-number">{r.unverified_po_count}</td></tr>)}
        </tbody></table></div>
        {!supplierRows.length&&<p className="spd-muted">{tx("No matching suppliers.","ကိုက်ညီသော ပေးသွင်းသူ မရှိပါ။")}</p>}{pager(supplierPage,setSupplierPage,supplierRows.length)}
      </section>
      <section className="spd-panel">
        <div className="spd-section-head"><div><h2>{tx("Outstanding PO details","ပေးရန်ကျန် ကုန်မှာစာ အသေးစိတ်")}</h2><p className="spd-muted">{tx("Overdue means payment due date is before today. No due date is shown separately.","ငွေပေးချေရမည့်ရက် ယနေ့မတိုင်မီဖြစ်မှ ရက်ကျော်စာရင်းထဲ ပါဝင်ပါသည်။ ရက်မရှိသောစာရင်း သီးခြားပြပါသည်။")}</p></div><div className="spd-controls"><label className="spd-search"><Search size={17}/><input aria-label={tx("Search POs","ကုန်မှာစာ ရှာရန်")} placeholder={tx("PO number or supplier","ကုန်မှာစာအမှတ် / ပေးသွင်းသူ")} value={poSearch} onChange={e=>{setPOSearch(e.target.value);setPOPage(1);}}/></label><select aria-label={tx("PO due filter","ကုန်မှာစာ ပေးရန်အခြေအနေ")} value={poFilter} onChange={e=>{setPOFilter(e.target.value);setPOPage(1);}}><option value="all">{tx("All outstanding","ပေးရန်ကျန် အားလုံး")}</option>{Object.keys(bucketText).map(key=><option key={key} value={key}>{labelBucket(key)}</option>)}</select></div></div>
        <div className="spd-table-wrap"><table><thead><tr>{["PO #",tx("Supplier","ပေးသွင်းသူ"),tx("Order date","မှာယူရက်"),tx("Payment due","ပေးရန်ရက်"),tx("Due status","ပေးရန်အခြေအနေ"),tx("Days overdue","ရက်ကျော်"),tx("Outstanding (MMK)","ပေးရန်ကျန်ငွေ (ကျပ်)")].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>
          {poRows.slice((poPage-1)*PAGE_SIZE,poPage*PAGE_SIZE).map(p=><tr key={p.id}><td><strong>#{p.id}</strong></td><td>{p.supplier_name}</td><td>{p.order_date}</td><td>{p.payment_due_date||"—"}</td><td><span className={"spd-badge "+p.bucket}>{labelBucket(p.bucket)}</span></td><td className="spd-number">{p.days_overdue||"—"}</td><td className="spd-number spd-total-cell">{format(p.due)}</td></tr>)}
        </tbody></table></div>
        {!poRows.length&&<p className="spd-muted">{tx("No matching outstanding POs.","ကိုက်ညီသော ပေးရန်ကျန် ကုန်မှာစာ မရှိပါ။")}</p>}{pager(poPage,setPOPage,poRows.length)}
      </section>
      <p className="spd-muted spd-export-note">{tx("Excel and PDF contain the complete tenant report for the selected payment period, including all suppliers and outstanding POs. Table search and status filters only affect the screen.","Excel နှင့် PDF တွင် ရွေးချယ်ထားသော ပေးချေမှုကာလအတွက် ပေးသွင်းသူနှင့် ပေးရန်ကျန် PO စာရင်းအားလုံး ပါဝင်ပါသည်။ ရှာဖွေမှုနှင့် စစ်ထုတ်မှုများသည် မျက်နှာပြင်အတွက်သာ ဖြစ်ပါသည်။")}</p>
      {createPortal(<article className="spd-print-root" aria-hidden="true">
        <header><h1>{data.business_name}</h1><h2>{tx("Supplier Payable Report","ပေးသွင်းသူ ပေးရန်ကျန်ငွေ အစီရင်ခံစာ")}</h2>{reportMeta(data,language).slice(2).map((line,i)=><p key={i}>{line}</p>)}</header>
        {reportSections(data,language).map(section=><section key={section.sheet}><h3>{section.title}</h3><table><thead><tr>{section.columns.map(col=><th key={col.key}>{col.label}</th>)}</tr></thead><tbody>{section.rows.map((row,i)=><tr key={i}>{section.columns.map(col=><td className={col.type==="money"||col.type==="number"?"num":""} key={col.key}>{printCell(row,col)}</td>)}</tr>)}</tbody></table>{!section.rows.length&&<p>{tx("No records.","စာရင်း မရှိပါ။")}</p>}</section>)}
      </article>,document.body)}
    </>}
  </main>;
}
