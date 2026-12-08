import {useRef,useState,useEffect} from "react";
import api from "../../libs/api";
import {useLanguage} from "../../i18n/LanguageContext";
const my={"Supplier financial settlement":"ပေးသွင်းသူနှင့် ငွေစာရင်းရှင်းရန်","Select dispatched return":"ပြန်ပို့ထားသည့်စာရင်းရွေးပါ","Quantity":"အရေအတွက်","Original purchase-cost allowance":"ဝယ်ရင်းဈေးအရ လျှော့ငွေ","Supplier debt reduction":"အကြွေးလျှော့ငွေ","Refund received":"ပြန်ရငွေ","Refund method":"ပြန်ရငွေ လက်ခံသည့်နည်း","Supplier approval reference / notes":"ပေးသွင်းသူ အတည်ပြုချက်အမှတ် / မှတ်ချက်","I confirm supplier approval and actual receipt of any refund.":"ပေးသွင်းသူ သဘောတူပြီး ပြန်ရငွေရှိပါက လက်ခံပြီးပါပြီ။","Record settlement":"ငွေစာရင်းရှင်းလင်းမှု သိမ်းရန်","Retry same settlement":"မူလတောင်းဆိုချက်ကို ပြန်ကြိုးစားရန်","Verify opening payment history first.":"ယခင်ပေးချေမှုစာရင်းကို အရင် အတည်ပြုပါ။","Only full original purchase cost per pair is supported.":"တစ်ရံလျှင် မူလဝယ်ဈေးအပြည့်ဖြင့်သာ စာရင်းရှင်းနိုင်ပါသည်။","Pending request: check history; do not receive money or record the same settlement twice.":"မပြီးသေးသည့် တောင်းဆိုချက်ရှိပါသည်။ မှတ်တမ်းစစ်ပါ။ ငွေထပ်မယူပါနှင့်၊ စာရင်းထပ်မသွင်းပါနှင့်။","Cash":"ငွေသား","Bank":"ဘဏ်","Saved":"သိမ်းပြီးပါပြီ","Dismiss rejected request":"ငြင်းပယ်ခံရသော တောင်းဆိုမှုကို ပယ်ရန်"};
const minor=v=>{const s=String(v??'');if(!/^\d+(\.\d{1,2})?$/.test(s))return null; const [a,b='']=s.split('.');const n=Number(a)*100+Number(b.padEnd(2,'0'));return Number.isSafeInteger(n)?n:null;};
const decimal=n=>`${Math.floor(n/100)}.${String(n%100).padStart(2,'0')}`;
const key=s=>`${s.source_type}:${s.source_id}`;
const initial={source:'',qty:'1',method:'CASH',notes:'',confirmed:false};
const input={width:'100%',minHeight:44,padding:8,boxSizing:'border-box',marginTop:5};
export default function SupplierClaimSettlementPanel({orderId,data,saving,setSaving,refresh,onUpdated,blocked}){
 const {language,t}=useLanguage();const tr=s=>language==='my'&&my[s]?my[s]:t(s);
 const [form,setForm]=useState(initial),[error,setError]=useState(''),[notice,setNotice]=useState(''),[rejected,setRejected]=useState(false);
 const storageKey=`chue-supplier-claim:${location.hostname}:${orderId}`;
 const [pending,setPending]=useState(()=>{try{return JSON.parse(localStorage.getItem(storageKey)||'null')}catch{return null}});
 const busy=useRef(false);
 const clear=()=>{localStorage.removeItem(storageKey);setPending(null);setRejected(false);};
 useEffect(()=>{if(pending&&data?.sources?.some(s=>s.settlements?.some(r=>r.request_id===pending.request_id))){try{localStorage.removeItem(storageKey)}catch{} setPending(null);setForm(initial);setNotice('Saved');setError('');}},[data,pending,storageKey]);
 const options=data?.sources?.filter(s=>s.quantity_outstanding>0)||[];
 const selected=options.find(s=>key(s)===form.source),qty=Number(form.qty),cost=minor(selected?.unit_cost),due=minor(data?.finance?.balance_due);
 const allowance=cost===null?0:cost*qty,credit=Math.min(due??0,allowance),refund=allowance-credit;
 const valid=data?.finance?.verified&&selected&&due!==null&&Number.isSafeInteger(qty)&&qty>0&&qty<=selected.quantity_outstanding&&Number.isSafeInteger(allowance)&&allowance>0&&allowance<=99999999999999&&form.notes.trim()&&form.confirmed;
 const field=(k,v)=>setForm(f=>({...f,[k]:v,...(k==='confirmed'?{}:{confirmed:false})}));
 const submit=async payload=>{
  if(busy.current||saving||blocked)return;busy.current=true;setSaving(true);setError('');setNotice('');setRejected(false);
  try{localStorage.setItem(storageKey,JSON.stringify(payload));setPending(payload);}catch{setError('Browser storage unavailable; no settlement submitted.');busy.current=false;setSaving(false);return;}
  try{await api.post(`purchasing/purchase-orders/${orderId}/claim-settlements/`,payload);clear();setForm(initial);setNotice('Saved');}
  catch(e){setError(e.response?.data?.detail||JSON.stringify(e.response?.data||e.message));setRejected([400,404].includes(e.response?.status));}
  finally{try{await refresh();await onUpdated?.();}catch{setError(e=>e||'Refresh failed. Reload history before further transactions.');}busy.current=false;setSaving(false);}
 };
 return <section style={{display:'grid',gap:12,border:'1px solid #cbd5e1',borderRadius:10,padding:14}}>
  <h3 style={{margin:0}}>{tr('Supplier financial settlement')}</h3><small>{tr('Only full original purchase cost per pair is supported.')}</small>
  {error&&<p role="alert" style={{color:'#b91c1c',overflowWrap:'anywhere'}}>{error}</p>}{notice&&<p role="status">{tr(notice)}</p>}
  {pending&&<div><p>{tr('Pending request: check history; do not receive money or record the same settlement twice.')}</p><small>{pending.request_id}</small><br/><button type="button" disabled={saving||blocked} onClick={()=>submit(pending)}>{tr('Retry same settlement')}</button>{rejected&&<button type="button" disabled={saving||blocked} onClick={()=>{if(window.confirm('Verify no settlement was recorded and reconcile any actual money received before dismissing.')){try{clear()}catch{setError('Browser storage unavailable.')}}}}>{tr('Dismiss rejected request')}</button>}</div>}
  {!data?.finance?.verified&&<p>{tr('Verify opening payment history first.')}</p>}
  {data?.finance?.verified&&options.length>0&&<form style={{display:'grid',gap:10}} onSubmit={e=>{e.preventDefault();if(!valid||pending||saving||blocked)return;if(!globalThis.crypto?.randomUUID){setError('HTTPS or localhost required.');return;}submit({request_id:crypto.randomUUID(),source_type:selected.source_type,source_id:selected.source_id,quantity:qty,expected_credit:decimal(credit),expected_refund:decimal(refund),refund_method:refund?form.method:'',notes:form.notes.trim(),confirmed:true});}}>
   <label>{tr('Select dispatched return')}<select style={input} value={form.source} disabled={saving||blocked||!!pending} onChange={e=>setForm({...initial,source:e.target.value})}><option value="">{tr('Select dispatched return')}</option>{options.map(s=><option key={key(s)} value={key(s)}>{s.reference} · {s.sku} · {s.quantity_outstanding}</option>)}</select></label>
   <label>{tr('Quantity')}<input style={input} type="number" min="1" step="1" max={selected?.quantity_outstanding||1} value={form.qty} disabled={saving||blocked||!!pending} onChange={e=>field('qty',e.target.value)}/></label>
   {selected&&Number.isSafeInteger(allowance)&&allowance>0&&due!==null&&<div>{[['Original purchase-cost allowance',allowance],['Supplier debt reduction',credit],['Refund received',refund]].map(([s,v])=><div key={s} style={{display:'flex',justifyContent:'space-between',gap:8}}><span>{tr(s)}</span><strong>{decimal(v)} MMK</strong></div>)}</div>}
   {refund>0&&<label>{tr('Refund method')}<select style={input} value={form.method} disabled={saving||blocked||!!pending} onChange={e=>field('method',e.target.value)}>{[['CASH','Cash'],['BANK','Bank'],['KPAY','KPay'],['AYA_PAY','AYA Pay']].map(([v,s])=><option key={v} value={v}>{tr(s)}</option>)}</select></label>}
   <label>{tr('Supplier approval reference / notes')}<textarea style={input} maxLength={1000} value={form.notes} disabled={saving||blocked||!!pending} onChange={e=>field('notes',e.target.value)}/></label>
   <label><input type="checkbox" checked={form.confirmed} disabled={saving||blocked||!!pending} onChange={e=>field('confirmed',e.target.checked)}/>{tr('I confirm supplier approval and actual receipt of any refund.')}</label>
   <button type="submit" disabled={!valid||saving||blocked||!!pending}>{tr('Record settlement')}</button>
  </form>}
 </section>;
}
