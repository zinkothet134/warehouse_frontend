import { useState, useRef, useEffect } from "react";
import { nativePrintMode, printNativeVoucher } from "../../libs/nativePrint";
import api from "../../libs/api";
import { useLanguage } from "../../i18n/LanguageContext";

const terminal = new Set(["SENT", "FAILED", "UNKNOWN"]);
const labels = {
  "Print voucher": "ပြေစာ ထုတ်ရန်", "Print dispatch voucher": "ပြန်ပို့ပြေစာ ထုတ်ရန်",
  "Retry same print request": "မူလ ပုံနှိပ်တောင်းဆိုမှု ပြန်ကြိုးစားရန်", "Reprint voucher": "ပြေစာ ထပ်မံထုတ်ရန်",
  "Refresh print status": "ပုံနှိပ်မှုအခြေအနေ ပြန်ကြည့်ရန်", "PENDING": "ထုတ်ရန် စောင့်ဆိုင်းနေသည်",
  "PROCESSING": "ထုတ်ရန် လုပ်ဆောင်နေသည်", "SENT": "ပရင်တာသို့ ပို့ပြီး (ဘောင်ချာထွက်မထွက် စစ်ပါ)",
  "FAILED": "ပုံနှိပ်မှု မအောင်မြင်ပါ", "UNKNOWN": "ဘောင်ချာထွက်မထွက် မသေချာပါ — စာရွက်စစ်ပါ",
  "Sending…": "ပေးပို့နေသည်…", "Confirm reprint after checking the paper. This may print another copy.": "စာရွက်ကို စစ်ဆေးပြီးမှ ထပ်မံထုတ်ရန် အတည်ပြုပါ။ နောက်ထပ် မိတ္တူတစ်စောင် ထွက်နိုင်ပါသည်။",
  "Print request unresolved. Retry with the same reference.": "ပရင်တာသို့ ပို့ပြီးမပြီး မသေချာပါ။ မူလတောင်းဆိုချက်ကိုပဲ ပြန်ကြိုးစားပါ။",
  "Secure browser context and storage required.": "လုံခြုံသော ဘရောက်ဇာနှင့် စာရင်းသိမ်းဆည်းမှု လိုအပ်ပါသည်။",
};
const style={minHeight:36,padding:"6px 9px",border:"1px solid #cbd5e1",borderRadius:7,background:"white",color:"#1e40af",cursor:"pointer",fontSize:13};
function CloudVoucherPrintButton({ kind, recordId, disabled=false, label="Print voucher" }) {
  const { language }=useLanguage(); const lang=language==="my"?"my":"en";
  const tr=s=>lang==="my"?(labels[s]||s):s;
  const key=`chue-voucher-v1:${location.hostname}:${kind}:${recordId}`;
  const [saved,setSaved]=useState(()=>{try{return JSON.parse(localStorage.getItem(key)||"null");}catch{return null;}});
  const [error,setError]=useState("");const [busy,setBusy]=useState(false);const lock=useRef(false);
  const alive=useRef(true);
  useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
  const save=next=>{localStorage.setItem(key,JSON.stringify(next));if(alive.current)setSaved(next);};
  const status=async()=>{
    if(!saved?.job?.id||lock.current)return;
    lock.current=true; if(alive.current)setBusy(true);
    try{const r=await api.get(`sales/receipt-print/jobs/${saved.job.id}/`);save({...saved,job:r.data});if(alive.current)setError("");}
    catch(e){if(alive.current)setError(e.response?.data?.detail||e.message);}
    finally{lock.current=false;if(alive.current)setBusy(false);}
  };
  useEffect(()=>{
    if(!saved?.job?.id||terminal.has(saved.job.state))return;
    const timer=setInterval(status,2500);return()=>clearInterval(timer);
  },[saved]); // one timer for the currently known job
  const queue=async()=>{
    if(disabled||lock.current)return;
    if(nativePrintMode()){setError("Native printing is available. Reload the page before requesting a new voucher.");return;}
    if(saved?.job&&!terminal.has(saved.job.state))return;
    if(saved?.job&&!window.confirm(tr("Confirm reprint after checking the paper. This may print another copy.")))return;
    lock.current=true;setBusy(true);setError("");
    try{
      let next=saved&&!saved.job?saved:null;
      if(!next){if(!globalThis.crypto?.randomUUID)throw new Error(tr("Secure browser context and storage required."));next={request_id:crypto.randomUUID(),language:lang};}
      // Persist the UUID BEFORE the request; network retry or reload reuses it.
      save(next);
      const r=await api.post(`sales/vouchers/${kind}/${recordId}/print/`,{request_id:next.request_id,language:next.language});
      save({...next,job:r.data});
    }catch(e){if(alive.current)setError(e.response?.data?.detail||e.message||tr("Print request unresolved. Retry with the same reference."));}
    finally{lock.current=false;if(alive.current)setBusy(false);}
  };
  return <div style={{display:"grid",gap:4,minWidth:100,marginTop:4}}>
    {(!saved?.job||terminal.has(saved.job.state))&&<button type="button" style={style} disabled={disabled||busy} onClick={queue}>{tr(busy?"Sending…":saved?.job?"Reprint voucher":saved?"Retry same print request":label)}</button>}
    {saved?.job&&<><small role="status" style={{overflowWrap:"anywhere"}}>#{saved.job.id} · {tr(saved.job.state)}</small>{!terminal.has(saved.job.state)&&<button type="button" style={style} disabled={busy} onClick={status}>{tr("Refresh print status")}</button>}</>}
    {error&&<small role="alert" style={{color:"#b91c1c",overflowWrap:"anywhere"}}>{String(error)}</small>}
  </div>;
}

// Keep the cloud component unchanged outside the opt-in native pilot.
function NativeVoucherPrintButton({kind, recordId, disabled=false, label="Print voucher"}) {
  const {language} = useLanguage();
  const lang = language === "my" ? "my" : "en";
  const [busy,setBusy] = useState(false);
  const [result,setResult] = useState(null);
  const lock = useRef(false);
  const alive = useRef(true);
  useEffect(() => {alive.current=true; return () => {alive.current=false;};}, []);
  const print = async () => {
    if (disabled || lock.current) return;
    lock.current=true; setBusy(true); setResult(null);
    try {
      const r = await printNativeVoucher(kind, recordId, lang);
      if (alive.current) setResult(r);
    } catch {
      if (alive.current) setResult({status:"UNKNOWN",message:"Check physical paper before requesting another copy."});
    } finally {lock.current=false; if (alive.current) setBusy(false);}
  };
  return <div style={{display:"grid",gap:4,minWidth:100,marginTop:4}}>
    <button type="button" style={style} disabled={disabled||busy} onClick={print}>{busy ? (lang === "my" ? "ပြင်ဆင်နေသည်…" : "Preparing…") : `${lang === "my" ? (labels[label] || label) : label} · iPad`}</button>
    {result && <small role="status" style={{overflowWrap:"anywhere",color:result.status === "SENT" ? "#15803d" : "#b45309"}}>{lang === "my" ? (labels[result.status] || result.status) : result.status} — {result.message}</small>}
  </div>;
}
export default function VoucherPrintButton(props) {
  return nativePrintMode() ? <NativeVoucherPrintButton key={`${props.kind}:${props.recordId}`} {...props}/> : <CloudVoucherPrintButton key={`${props.kind}:${props.recordId}`} {...props}/>;
}
