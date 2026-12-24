import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { jwtDecode } from 'jwt-decode';
import { ClipboardList, Search, Plus, Trash2, Copy, CheckCircle2, AlertTriangle, ArrowRight } from 'lucide-react';
import api from '../libs/api';
import { fetchAllRows } from '../libs/catalogPagination.js';
import { normalizeQuantity as normalize, pairQuantity as pairs } from '../libs/viberOrderMath';
import { useLanguage } from '../i18n/LanguageContext';
import '../assets/common/ViberPublishing.css';
import '../assets/common/ViberOrderAssistant.css';

const MAX_ROWS = 30;
let rowSequence = 0;
const money = value => Number(value).toLocaleString('en-US', {maximumFractionDigits:2});
const attributes = row => (row?.attributes || []).map(a=>`${a.name}: ${a.value}`).join(' · ');
const variantLabel = row => `${row.product_code} · ${row.product_name} · ${row.sku}${attributes(row)?' · '+attributes(row):''}`;
function readPending(key){try{return localStorage.getItem(key)||'';}catch{return '';}}
function storePending(key,value){try{if(value)localStorage.setItem(key,value);else localStorage.removeItem(key);}catch{/* still guarded in memory */}}
function detail(err,fallback){const d=err.response?.data;return typeof d?.detail==='string'?d.detail:typeof d==='string'&&d.length<200?d:fallback;}
function makeRow(hint={}){
  const candidates=hint.candidates||[];
  return {key:++rowSequence, source:hint.source||'', candidates, variant:candidates.length===1&&!hint.warnings?.includes('multiple_references')?candidates[0]:null,
    quantity:hint.quantity==null?'':String(hint.quantity),unit:hint.unit||'pairs',bundleSize:hint.bundle_size==null?'':String(hint.bundle_size),
    search:hint.codes?.[0]||hint.skus?.[0]||hint.search_hint||'',warnings:hint.warnings||[]};
}

const issueText=(code,tr)=>({
  quantity_missing:tr('Quantity not detected. Enter it manually.','အရေအတွက် မတွေ့ပါ။ ကိုယ်တိုင် ထည့်ပါ။'),
  quantity_invalid:tr('Quantity is not valid.','အရေအတွက် မှန်ကန်စွာ ထည့်ပါ။'),
  multiple_quantities:tr('Multiple quantities found. Review or split the line.','အရေအတွက် အမျိုးမျိုး တွေ့ပါသည်။ ပြန်စစ်ပါ သို့မဟုတ် သီးခြားလိုင်းခွဲပါ။'),
  multiple_references:tr('More than one code. Select and split products manually.','ပစ္စည်းကုဒ် တစ်ခုထက်ပို၍ တွေ့ပါသည်။ ပစ္စည်းတစ်ခုစီ သီးခြားရွေးပါ။'),
  bundle_size_missing:tr('Enter the number of pairs in one bundle.','တစ်တွဲမှာ ပါတဲ့ ဖိနပ်အရေအတွက် ထည့်ပါ။'),
  no_match:tr('No catalog match. Search manually.','ပစ္စည်း မတွေ့ပါ။ ကိုယ်တိုင် ရှာဖွေပါ။'),
  too_many_matches:tr('Too many matches. Narrow your search.','ပစ္စည်းများလွန်းပါသည်။ ပိုတိကျစွာ ရှာပါ။'),
  missing_price:tr('Wholesale price is missing.','လက်ကားဈေး မသတ်မှတ်ရသေးပါ။'),
  insufficient_single_location:tr('Not enough stock at one active location for checkout.','ဆိုင်/ဂိုဒေါင် တစ်နေရာတည်းမှာ လက်ကျန် မလုံလောက်ပါ။'),
  invalid_total:tr('Order total is outside the POS limit.','စုစုပေါင်း ငွေပမာဏသည် POS သတ်မှတ်ချက်နှင့် မကိုက်ညီပါ။')
}[code]||code);

export default function ViberOrderAssistant(){
  const {language}=useLanguage();
  let user;try{user=jwtDecode(localStorage.getItem('access')||'');}catch{user=null;}
  if(!['ADMIN','CASHIER','SALES'].includes(user?.role))return <div className="viber-page"><h1>Viber Order Assistant</h1><p role="alert">{language==='my'?'အရောင်းဝန်ထမ်းသာ အသုံးပြုနိုင်ပါသည်။':'Sales staff access required.'}</p></div>;
  return <Assistant userId={user.user_id??user.username} />;
}

function Assistant({userId}){
  const {language}=useLanguage();
  const tr=(en,my)=>language==='my'?my:en;
  const pendingKey=`chue-viber-order-draft:${window.location.hostname}:${userId}`;
  const [message,setMessage]=useState('');
  const [analyzedMessage,setAnalyzedMessage]=useState('');
  const [rows,setRows]=useState(()=>[makeRow()]);
  const [unmatched,setUnmatched]=useState(0);
  const [customer,setCustomer]=useState({customer_name:'',customer_phone:'',customer_address:''});
  const [quote,setQuote]=useState(null);
  const [reviewed,setReviewed]=useState(false);
  const [busy,setBusy]=useState('');
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const [saved,setSaved]=useState(null);
  const [pending,setPending]=useState(()=>readPending(pendingKey));
  const [notFound,setNotFound]=useState(false);
  const gate=useRef(false);
  const copyTarget=useRef(null);
  const dirty=message.trim()!==analyzedMessage;
  const locked=!!busy||!!saved||Boolean(pending&&!notFound);
  const invalidate=()=>{setQuote(null);setReviewed(false);setNotice('');};
  const changeRow=(key,change)=>{setRows(old=>old.map(row=>row.key===key?{...row,...change}:row));invalidate();};
  const setPendingId=value=>{setPending(value);storePending(pendingKey,value);};
  const execute=async(name,fn)=>{
    if(gate.current)return;
    gate.current=true;setBusy(name);setError('');setNotice('');
    try{await fn();}catch(e){setError(detail(e,tr('Request failed. Please try again.','လုပ်ဆောင်ချက် မအောင်မြင်ပါ။ ပြန်လည် စမ်းကြည့်ပါ။')));}finally{gate.current=false;setBusy('');}
  };
  const analyze=()=>{
    if(!message.trim()||locked)return;
    if(rows.some(r=>r.variant||r.quantity)&&!window.confirm(tr('Replace the current selections with new suggestions?','လက်ရှိရွေးထားသည့် စာရင်းကို အသစ်ပြန်ရွေးမလား။')))return;
    execute('analyze',async()=>{
      const {data}=await api.post('viber/assistant/analyze/',{message:message.trim()});
      setRows(data.suggestions.length?data.suggestions.map(makeRow):[makeRow()]);
      setUnmatched(data.unmatched_lines);setAnalyzedMessage(message.trim());invalidate();
      setNotice(tr('Review every suggestion against the original message.','မူရင်းစာနှင့် တိုက်စစ်ပြီး အော်ဒါစာရင်းကို ပြင်ဆင်ပါ။'));
    });
  };
  const quantities=rows.map(r=>({variant:r.variant?.id,quantity:pairs(r)}));
  const duplicate=quantities.some((x,i)=>x.variant&&quantities.slice(0,i).some(y=>y.variant===x.variant));
  const valid=rows.length>0&&!dirty&&!duplicate&&quantities.every(x=>x.variant&&x.quantity);
  const getQuote=()=>{
    if(!valid||locked)return;
    execute('quote',async()=>{invalidate();const {data}=await api.post('viber/assistant/quote/',{items:quantities});setQuote(data);});
  };
  const finish=record=>{setSaved(record);setPendingId('');setNotFound(false);setNotice(tr('Saved cart created. No stock or payment has been recorded.','အရောင်းမူကြမ်း သိမ်းပြီးပါပြီ။ ကုန်လက်ကျန်နှင့် ငွေစာရင်း မပြောင်းလဲသေးပါ။'));};
  const save=()=>{
    if(gate.current||!valid||!quote?.ready||!reviewed||locked||!window.crypto?.randomUUID)return;
    if(!window.confirm(tr('Save this reviewed order as a held wholesale cart? No sale or payment will be recorded.','စစ်ဆေးပြီးသော အော်ဒါကို လက်ကားရောင်းရန် မူကြမ်းအဖြစ် သိမ်းမလား။ အရောင်းနှင့် ငွေစာရင်း မတင်သေးပါ။')))return;
    const id=pending||window.crypto.randomUUID();setPendingId(id);setNotFound(false);
    execute('save',async()=>{
      const {data}=await api.post('viber/assistant/drafts/',{items:quantities,quote_version:quote.quote_version,draft_id:id,confirmed:true,...customer});finish(data);
    });
  };
  const checkDraft=()=>execute('check',async()=>{
    try{const {data}=await api.get(`viber/assistant/drafts/${pending}/`);finish(data);}
    catch(e){if(e.response?.status===404){setNotFound(true);invalidate();setNotice(tr('No saved cart found for this request yet. Review and quote again; the same draft ID will be reused.','မူကြမ်း မတွေ့သေးပါ။ ပြန်စစ်ပြီး ဈေးနှုန်း ထုတ်ပါ။ မူကြမ်း ID အတူတူကို ပြန်သုံးပါမည်။'));}else throw e;}
  });
  const newOrder=()=>{
    if(!saved)return;
    setSaved(null);setMessage('');setAnalyzedMessage('');setRows([makeRow()]);setUnmatched(0);setCustomer({customer_name:'',customer_phone:'',customer_address:''});setError('');invalidate();
  };
  async function copyReply(){
    if(!quote?.reply)return;
    try{await navigator.clipboard.writeText(quote.reply);setNotice(tr('Reply copied. Paste it into your Viber chat.','စာသားကူးပြီးပါပြီ။ Viber မှာ ပြန်ကပ်ပြီး ပို့ပါ။'));}
    catch{copyTarget.current?.focus();copyTarget.current?.select();setNotice(tr('Reply selected. Copy it manually.','စာသား ရွေးထားပါသည်။ ကိုယ်တိုင် ကူးပါ။'));}
  }
  return <div className="viber-page order-assistant">
    <header className="viber-header"><div className="viber-icon"><ClipboardList size={26}/></div><div><h1>{tr('Viber Order Assistant','Viber အော်ဒါ လက်ခံရန်')}</h1><p>{tr('Copy a customer message, review the order and save it to POS.','ဖောက်သည်ပို့သောစာကို ကူးထည့်ပြီး အော်ဒါစစ်ဆေး၊ POS တွင် မူကြမ်းသိမ်းပါ။')}</p></div><Link className="oa-nav-link" to="/pos?savedCarts=1">{tr('Saved carts','အရောင်းမူကြမ်းများ')} <ArrowRight size={16}/></Link></header>
    {error&&<p className="viber-alert" role="alert"><AlertTriangle size={18}/>{error}</p>}
    {notice&&<p className="viber-notice" role="status"><CheckCircle2 size={18}/>{notice}</p>}
    {pending&&<section className="viber-card oa-pending"><h2>{tr('Check previous save','ယခင်မူကြမ်း ပြန်စစ်ရန်')}</h2><p>{tr('Check whether the request was saved before creating another cart.','နောက်မူကြမ်းအသစ် မလုပ်မီ ယခင်မူကြမ်း သိမ်းပြီး/မပြီး ပြန်စစ်ပါ။')}</p><button className="viber-secondary" disabled={!!busy} onClick={checkDraft}>{tr('Check saved cart','မူကြမ်း ပြန်စစ်ရန်')}</button>{notFound&&<small>{tr('The same request ID is retained for a safe retry.','ထပ်သိမ်းလျှင် ယခင် ID ကိုပဲ သုံးပါမည်။')}</small>}</section>}
    {saved&&<section className="viber-card oa-saved"><h2>{saved.completed_order?tr('Draft already checked out','အရောင်းစာရင်း တင်ပြီးပါပြီ'):saved.cancelled?tr('Draft is cancelled','မူကြမ်း ဖျက်ပြီးပါပြီ'):tr('Draft saved','အရောင်းမူကြမ်း သိမ်းပြီးပါပြီ')}</h2><p>{tr('Open Saved Carts in POS using the same staff account. Confirm price, stock and payment at checkout.','ဒီဝန်ထမ်းအကောင့်နဲ့ POS မှာ မူကြမ်းကို ပြန်ဖွင့်ပြီး ဈေး၊ လက်ကျန်၊ ငွေပေးချေမှု စစ်ဆေးကာ အရောင်းတင်ပါ။')}</p><div className="viber-actions"><Link className="oa-nav-link primary" to="/pos?savedCarts=1">{tr('Open saved carts','POS မူကြမ်းစာရင်း ဖွင့်ရန်')} <ArrowRight size={16}/></Link><button className="viber-secondary" onClick={newOrder}>{tr('New order','အော်ဒါအသစ်')}</button></div></section>}
    <div className="oa-layout">
      <div className="oa-main">
        <section className="viber-card"><h2>{tr('Customer message','ဖောက်သည်ပို့သောစာ')}</h2><label className="viber-field"><span>{tr('Paste message from Viber','Viber မှ စာကူးထည့်ပါ')}</span><textarea rows={5} maxLength={5000} disabled={locked} value={message} onChange={e=>{setMessage(e.target.value);invalidate();}} placeholder={tr('e.g. P-60 3 bundles, 6 pairs per bundle','ဥပမာ P-60 ၃ တွဲ၊ တစ်တွဲ ၆ ရံ လိုချင်ပါတယ်')}/><small>{message.length}/5000</small></label><div className="viber-actions"><button className="viber-primary" onClick={analyze} disabled={locked||!message.trim()}><Search size={17}/>{busy==='analyze'?tr('Checking…','စစ်ဆေးနေပါသည်…'):tr('Find products','ပစ္စည်း ရှာရန်')}</button><button className="viber-secondary" onClick={()=>{setMessage('');setAnalyzedMessage('');setUnmatched(0);invalidate();}} disabled={locked}>{tr('Clear message / manual entry','စာဖျက်ပြီး ကိုယ်တိုင်ထည့်ရန်')}</button></div><p className="oa-muted">{tr('Only product codes, SKUs and exact names are suggested. No chat is sent to Viber or stored as a transcript.','ပစ္စည်းကုဒ်၊ SKU နှင့် အမည်အတိအကျကို ရှာပေးပါသည်။ Viber သို့ စာမပို့ပါ၊ မူရင်းစာကိုလည်း မှတ်တမ်းမသိမ်းပါ။')}</p>{dirty&&<p className="oa-warning">{tr('Message changed. Find products again before quoting.','စာပြောင်းထားပါသည်။ ဈေးနှုန်း မထုတ်မီ ပြန်ရှာပါ။')}</p>}{unmatched>0&&<p className="oa-warning">{tr(`${unmatched} line(s) were not matched. Review the original message for missing items.`,`စာကြောင်း ${unmatched} ကြောင်းကို မချိတ်ဆက်နိုင်ပါ။ ကျန်ပစ္စည်းရှိမရှိ ပြန်စစ်ပါ။`)}</p>}</section>
        <section className="viber-card"><div className="oa-section-head"><h2>{tr('Review order items','အော်ဒါ ပစ္စည်းစာရင်း')}</h2><button className="viber-secondary" disabled={locked||rows.length>=MAX_ROWS} onClick={()=>{setRows(old=>[...old,makeRow()]);invalidate();}}><Plus size={16}/>{tr('Add item','ပစ္စည်းထည့်ရန်')}</button></div><p className="oa-muted">{tr('Verify variant and number of pairs. Mixed size/color bundles must be split into separate SKU rows.','ဆိုဒ်၊ အရောင်နှင့် အရေအတွက် စစ်ဆေးပါ။ ဆိုဒ်/အရောင်စုံ တွဲများကို SKU တစ်ခုစီ ခွဲထည့်ပါ။')}</p>{rows.map((row,index)=><OrderRow key={row.key} row={row} index={index} tr={tr} locked={locked} change={change=>changeRow(row.key,change)} remove={()=>{setRows(old=>old.length===1?[makeRow()]:old.filter(r=>r.key!==row.key));invalidate();}}/>)}{duplicate&&<p className="oa-warning">{tr('Combine repeated SKUs into a single row.','SKU တူသော ပစ္စည်းများကို တစ်ကြောင်းတည်း ပေါင်းထည့်ပါ။')}</p>}<button className="viber-primary viber-full" disabled={locked||!valid} onClick={getQuote}>{busy==='quote'?tr('Checking current stock…','လက်ကျန် စစ်ဆေးနေပါသည်…'):tr('Check price and stock','ဈေးနှုန်းနှင့် လက်ကျန် စစ်ရန်')}</button></section>
        <section className="viber-card"><h2>{tr('Customer details (optional)','ဖောက်သည် အချက်အလက် (မဖြည့်လည်းရ)')}</h2><div className="oa-customer"><label className="viber-field"><span>{tr('Name','အမည်')}</span><input maxLength={255} disabled={locked} value={customer.customer_name} onChange={e=>{setCustomer({...customer,customer_name:e.target.value});setReviewed(false);}}/></label><label className="viber-field"><span>{tr('Phone','ဖုန်းနံပါတ်')}</span><input type="tel" maxLength={20} disabled={locked} value={customer.customer_phone} onChange={e=>{setCustomer({...customer,customer_phone:e.target.value});setReviewed(false);}}/></label></div><label className="viber-field"><span>{tr('Delivery address','ပို့ရမည့်လိပ်စာ')}</span><textarea rows={2} maxLength={2000} disabled={locked} value={customer.customer_address} onChange={e=>{setCustomer({...customer,customer_address:e.target.value});setReviewed(false);}}/></label></section>
      </div>
      <aside className="oa-side"><section className="viber-card"><h2>{tr('Wholesale quote','လက်ကား အော်ဒါဈေးနှုန်း')}</h2>{!quote?<div className="oa-empty">{tr('Select products and check current stock to calculate a quote.','ပစ္စည်းရွေးပြီး လက်ကျန် စစ်ဆေးပါ။ ဈေးနှုန်း အလိုအလျောက် တွက်ပြပါမည်။')}</div>:<><div className="oa-quote-lines">{quote.lines.map(line=><div key={line.id} className="oa-quote-line"><strong>{line.product_name} · {line.sku}</strong><small>{line.product_code} · {attributes(line)}</small><div className="oa-price-line"><span>{line.quantity} × {money(line.wholesale_price)} {tr('MMK','ကျပ်')}</span><strong>{money(line.line_total)}</strong></div><small>{tr('Total stock','လက်ကျန်စုစုပေါင်း')}: {line.total_available} · {tr('Available at one location','တစ်နေရာတည်းရှိ လက်ကျန်')}: {line.checkout_available}</small>{line.issue&&<p className="oa-warning">{issueText(line.issue,tr)}</p>}</div>)}</div>{quote.issues.filter(i=>!i.variant).map(i=><p className="oa-warning" key={i.code}>{issueText(i.code,tr)}</p>)}<div className="oa-total"><span>{tr('Total (shipping excluded)','စုစုပေါင်း (ပို့ခမပါ)')}</span><strong>{money(quote.total)} <small>{tr('MMK','ကျပ်')}</small></strong></div>{quote.ready&&!saved&&<label className="oa-review"><input type="checkbox" disabled={locked} checked={reviewed} onChange={e=>setReviewed(e.target.checked)}/><span>{tr('I have reviewed the original chat, selected variants, quantities and quote.','မူရင်းစာ၊ ဆိုဒ်/အရောင်၊ အရေအတွက်နှင့် ဈေးနှုန်းကို စစ်ဆေးပြီးပါပြီ။')}</span></label>}<button className="viber-primary viber-full" disabled={locked||!quote.ready||!reviewed||!valid||!window.crypto?.randomUUID} onClick={save}>{busy==='save'?tr('Saving…','သိမ်းနေပါသည်…'):tr('Save wholesale draft','လက်ကားအော်ဒါ မူကြမ်းသိမ်းရန်')}</button><p className="oa-muted">{tr('A draft does not reserve stock, record a sale, or collect payment.','မူကြမ်းသည် ကုန်လက်ကျန်ကို မပိတ်ထားပါ၊ အရောင်းနှင့် ငွေစာရင်း မတင်သေးပါ။')}</p></>}</section>
      <section className="viber-card"><div className="oa-section-head"><h2>{tr('Burmese reply','ဖောက်သည်ထံ ပြန်ပို့ရန်စာ')}</h2><button className="viber-secondary" disabled={!quote?.reply||(!reviewed&&!saved)||!!busy||Boolean(pending&&!notFound)} onClick={copyReply}><Copy size={16}/>{tr('Copy','ကူးရန်')}</button></div>{quote?.reply?<textarea ref={copyTarget} className="oa-reply" readOnly value={quote.reply} rows={9}/>:<div className="oa-empty">{tr('A reply is generated after a valid quote.','ဈေးနှုန်းနှင့် လက်ကျန် မှန်ကန်ပါက ပြန်ပို့ရန်စာ ထွက်လာပါမည်။')}</div>}<p className="oa-muted">{tr('Copy and paste into your normal Viber conversation. Nothing is sent automatically.','စာကိုကူးပြီး မိမိ Viber စကားပြောခန်းထဲ ကပ်၍ ပို့ပါ။ အလိုအလျောက် မပို့ပါ။')}</p></section></aside>
    </div>
  </div>;
}

function OrderRow({row,index,tr,locked,change,remove}){
  const [search,setSearch]=useState(row.search);
  const [searching,setSearching]=useState(false);
  const [failure,setFailure]=useState('');
  const searchGate=useRef(false);
  async function find(){
    if(!search.trim()||locked||searchGate.current)return;searchGate.current=true;setSearching(true);setFailure('');
    try{const data=await fetchAllRows(api,'viber/assistant/catalog/',{params:{search:search.trim()}});change({candidates:data});if(!data.length)setFailure(tr('No matching active items.','ပစ္စည်း မတွေ့ပါ။'));}
    catch(e){change({candidates:[]});setFailure(tr('Unable to load all matching SKUs. Search again.','ကိုက်ညီသော SKU စာရင်း အပြည့်အစုံ မရနိုင်ပါ။ ပြန်ရှာပါ။'));}finally{searchGate.current=false;setSearching(false);}
  }
  const choices=[...(row.variant&&!row.candidates.some(x=>x.id===row.variant.id)?[row.variant]:[]),...row.candidates];
  return <div className="oa-order-row"><div className="oa-section-head"><strong>{tr('Item','ပစ္စည်း')} {index+1}</strong><button className="viber-icon-button" type="button" disabled={locked||searching} onClick={remove} aria-label={tr('Remove item','ပစ္စည်း ဖယ်ရန်')}><Trash2 size={17}/></button></div>{row.source&&<p className="oa-source">{row.source}</p>}{row.warnings.length>0&&<div className="oa-warning">{row.warnings.map(w=><p key={w}>{issueText(w,tr)}</p>)}</div>}
    <div className="oa-search"><input aria-label={tr('Search product or SKU','ပစ္စည်းအမည် သို့မဟုတ် SKU ရှာရန်')} placeholder={tr('Product code, name or SKU','ပစ္စည်းကုဒ်၊ အမည်၊ SKU')} value={search} disabled={locked||searching} onChange={e=>setSearch(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();find();}}}/><button className="viber-secondary" disabled={locked||searching||!search.trim()} onClick={find}><Search size={16}/>{tr('Search','ရှာရန်')}</button></div>{failure&&<p className="oa-warning" role="alert">{failure}</p>}
    <label className="viber-field"><span>{tr('Exact variant / SKU','ဆိုဒ်၊ အရောင် / SKU ရွေးရန်')}</span><select disabled={locked||searching} value={row.variant?.id||''} onChange={e=>change({variant:choices.find(x=>String(x.id)===e.target.value)||null})}><option value="">{tr('Select variant','ပစ္စည်းရွေးပါ')}</option>{choices.map(x=><option value={x.id} key={x.id}>{variantLabel(x)}</option>)}</select></label>{row.variant&&<div className="oa-variant"><strong>{money(row.variant.wholesale_price)} {tr('MMK/pair','ကျပ်/ရံ')}</strong><span>{tr('Stock at one location','တစ်နေရာတည်း လက်ကျန်')}: {row.variant.checkout_available} {tr('pairs','ရံ')}</span></div>}
    <div className="oa-quantity"><label className="viber-field"><span>{tr('Quantity','အရေအတွက်')}</span><input inputMode="numeric" value={row.quantity} disabled={locked} onChange={e=>change({quantity:normalize(e.target.value)})}/></label><label className="viber-field"><span>{tr('Unit','ယူနစ်')}</span><select value={row.unit} disabled={locked} onChange={e=>change({unit:e.target.value})}><option value="pairs">{tr('Pairs','ရံ')}</option><option value="bundles">{tr('Bundles','တွဲ')}</option></select></label>{row.unit==='bundles'&&<label className="viber-field"><span>{tr('Pairs per bundle','တစ်တွဲပါ ရံရေ')}</span><input inputMode="numeric" value={row.bundleSize} disabled={locked} onChange={e=>change({bundleSize:normalize(e.target.value)})}/></label>}</div><p className="oa-muted">{tr('Total pairs','စုစုပေါင်း ရံရေ')}: <strong>{pairs(row)??'—'}</strong></p>
  </div>;
}
