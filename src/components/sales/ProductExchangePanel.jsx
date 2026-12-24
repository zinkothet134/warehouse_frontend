import React, { useEffect, useRef, useState } from "react";
import api from "../../libs/api";
import { fetchAllRows } from "../../libs/catalogPagination.js";
import { useT, useLanguage } from "../../i18n/LanguageContext";

const field = {width:"100%",padding:10,border:"1px solid #cbd5e1",borderRadius:7,boxSizing:"border-box",background:"white",color:"#0f172a"};
const btn = {padding:"10px 16px",border:0,borderRadius:7,background:"#2563eb",color:"white",cursor:"pointer"};
const cents = value => Math.round(Number(value)*100);
const money = n => `${(n/100).toLocaleString("en-US",{maximumFractionDigits:2})} MMK`;
const describe = e => {const d=e.response?.data;return typeof d==="string"?d:d?.detail|| (d?JSON.stringify(d):e.message);};
const methodLabels={CASH:"Cash",BANK:"Bank",KPAY:"KPay",AYA_PAY:"AYA Pay"};

function ReplacementPicker({path, row, selected, onChoose, disabled}) {
  const t=useT();
  const {language}=useLanguage();
  const [search,setSearch]=useState("");
  const [result,setResult]=useState([]);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState("");
  const [retry,setRetry]=useState(0);
  useEffect(()=>{
    let alive=true; const controller=new AbortController();
    setLoading(true);setError("");setResult([]);
    const timer=setTimeout(()=>fetchAllRows(api,`${path}returns/${row.id}/exchange-options/`,{params:{search:search.trim()},signal:controller.signal,key:"stock_id"}).then(data=>{if(alive)setResult(data);}).catch(()=>{if(alive)setError(true);}).finally(()=>{if(alive)setLoading(false);}),300);
    return ()=>{alive=false;clearTimeout(timer);controller.abort();};
  },[path,row.id,search,retry]);
  return <div style={{display:"grid",gap:8}}>
    <input aria-label={t("Search replacement footwear")} style={field} disabled={disabled} value={search} placeholder={t("Search replacement footwear")} onChange={e=>setSearch(e.target.value)}/>
    {error&&<p role="alert">{language==="my"?"လဲလှယ်နိုင်သော ပစ္စည်းစာရင်း အပြည့်အစုံ မရနိုင်ပါ။":"Unable to load all eligible replacements."} <button type="button" onClick={()=>setRetry(n=>n+1)}>{t("Retry")}</button></p>}
    {loading?<small>{t("Loading...")}</small>:error?null:<>
      {!result.length&&<small>{t("No eligible replacement stock. Try another SKU or product name.")}</small>}
      {result.map(s=><button key={s.stock_id} type="button" disabled={disabled} onClick={()=>onChoose(s)} style={{...field,textAlign:"left",borderColor:selected?.stock_id===s.stock_id?"#2563eb":"#cbd5e1",background:selected?.stock_id===s.stock_id?"#eff6ff":"white"}}>{s.name} · {s.sku} · {s.location}<br/>{money(cents(s.unit_price))} / {t("Qty")} · {s.available} {t("in stock")}</button>)}
      <small role="status">{result.length} {language==="my"?"လဲလှယ်ရန် ကိုက်ညီသော လက်ကျန်":"eligible stock options"}</small>
    </>}
  </div>;
}

export default function ProductExchangePanel({order,rows}) {
  const t=useT();
  const [history,setHistory]=useState([]);
  const [financial,setFinancial]=useState(null);
  const [choices,setChoices]=useState({});
  const [active,setActive]=useState(null);
  const [method,setMethod]=useState("CASH");
  const [notes,setNotes]=useState("");
  const [confirmed,setConfirmed]=useState(false);
  const [busy,setBusy]=useState(false);
  const [ready,setReady]=useState(false);
  const [error,setError]=useState("");
  const [success,setSuccess]=useState("");
  const pending=useRef(null);
  const exchangePath=`sales/orders/${order.id}/exchanges/`;
  const storageKey=`chue:exchange:${window.location.host}:${order.id}`;
  const [hasPending,setHasPending]=useState(false);
  const [reload,setReload]=useState(0);
  useEffect(()=>{
    let alive=true;setReady(false);setConfirmed(false);
    Promise.all([api.get(exchangePath),api.get(`sales/orders/${order.id}/return-settlements/`)]).then(([ex,settlement])=>{if(alive){setHistory(ex.data);setFinancial(settlement.data.order);setReady(true);}}).catch(e=>{if(alive)setError(describe(e));});
    return ()=>{alive=false;};
  },[exchangePath,reload,order.id]);
  useEffect(()=>{
    try {const stored=window.sessionStorage.getItem(storageKey);if(stored){pending.current=JSON.parse(stored);setHasPending(true);}} catch {setError("Unable to recover pending exchange. Check exchange history before issuing stock.");}
  },[storageKey]);
  const completed=new Set(history.flatMap(ex=>ex.lines.map(l=>l.return_id)));
  const availableRows=rows.filter(r=>!completed.has(r.id)&&!r.financially_settled);
  const chosen=availableRows.filter(r=>choices[r.id]);
  const returned=chosen.reduce((sum,r)=>sum+cents(r.estimated_sale_value),0);
  const replacement=chosen.reduce((sum,r)=>sum+cents(choices[r.id].unit_price)*r.quantity,0);
  const diff=replacement-returned;
  const cheaper=diff<0;
  const allowance=Math.max(0,-diff);
  const debt=cheaper&&financial?.balance_due!=null?Math.min(cents(financial.balance_due),allowance):0;
  const refund=allowance-debt;
  const validSettlement=!cheaper||(financial?.payment_status!=="UNVERIFIED"&&financial?.balance_due!=null&&allowance<=cents(financial.adjusted_total)&&refund<=cents(financial.net_paid)&&notes.trim().length>0);
  const needs={};chosen.forEach(r=>{const x=choices[r.id];needs[x.stock_id]=(needs[x.stock_id]||0)+r.quantity;});
  const shortage=chosen.some(r=>needs[choices[r.id].stock_id]>choices[r.id].available);
  const safe=Number.isSafeInteger(returned)&&Number.isSafeInteger(replacement)&&returned>0&&replacement>0&&returned<=99999999999999&&replacement<=99999999999999;
  function resetPending(){pending.current=null;setHasPending(false);try{window.sessionStorage.removeItem(storageKey);}catch{/* no persistent storage */}}
  async function submit(e){
    e.preventDefault();if(busy||!ready)return;
    if(!pending.current&&(!confirmed||!chosen.length||!safe||!validSettlement||shortage))return;
    setBusy(true);setError("");setSuccess("");
    try{
      if(!pending.current){
        if(!window.crypto?.randomUUID)throw new Error("A secure browser is required for safe exchange retries.");
        pending.current={request_id:crypto.randomUUID(),lines:chosen.map(r=>({return_id:r.id,stock_id:choices[r.id].stock_id,expected_unit_price:choices[r.id].unit_price})),additional_paid:(Math.max(0,diff)/100).toFixed(2),payment_method:diff>0?method:"",expected_debt_reduction:(debt/100).toFixed(2),expected_refund:(refund/100).toFixed(2),refund_method:refund>0?method:"",notes,confirmed:true};
        setHasPending(true);
        try{window.sessionStorage.setItem(storageKey,JSON.stringify(pending.current));}catch{/* same-tab retry remains available */}
      }
      const {data}=await api.post(exchangePath,pending.current);
      setHistory(old=>[data,...old.filter(x=>x.id!==data.id)]);resetPending();setChoices({});setActive(null);setConfirmed(false);setMethod("CASH");setNotes("");setSuccess(`EXC-${String(data.id).padStart(6,"0")}`);setReload(n=>n+1);
    }catch(e){
      // Preserve exact payload after uncertain responses, including auth/session errors.
      const status=e.response?.status;
      if(status===400||status===404||status===409){resetPending();setChoices({});setActive(null);setConfirmed(false);setReload(n=>n+1);}
      setError(describe(e)+(pending.current?" — "+t("Retry the same exchange; do not issue replacement stock or collect payment again."):" — "+t("If money or footwear already changed hands, reconcile before retrying.")));
    }finally{setBusy(false);}
  }
  const disabled=busy||hasPending||!ready;
  return <section style={{borderTop:"2px solid #cbd5e1",marginTop:20,paddingTop:12}}>
    <h2>{t("Product exchanges")}</h2>
    <p>{t("Record inspected returns first. Cheaper exchanges reduce debt first; refund any excess only after approval.")}</p>
    <p style={{background:"#fff7ed",padding:10}}>{t("Do not exchange a return that was already replaced or settled manually. Check old records before issuing goods.")}</p>
    {error&&<p style={{color:"#b91c1c"}} role="alert">{error}</p>}
    {!busy&&!hasPending&&<button type="button" onClick={()=>{setError("");setConfirmed(false);setReload(n=>n+1);}}>{t("Refresh")}</button>}
    {success&&<p role="status" style={{color:"#166534"}}>{t("Exchange completed")} · {success}</p>}
    {hasPending&&<p role="alert">{t("Retry the same exchange; do not issue replacement stock or collect payment again.")}</p>}
    <form onSubmit={submit} style={{display:"grid",gap:10}}>
      <fieldset disabled={disabled} style={{border:0,padding:0,display:"grid",gap:10}}>
        {availableRows.length===0&&<p>{t("No unexchanged return records.")}</p>}
        {availableRows.map(r=><article key={r.id} style={{border:"1px solid #cbd5e1",borderRadius:8,padding:10,display:"grid",gap:8}}>
          <strong>RET-{String(r.id).padStart(6,"0")} · {order.items?.find(i=>i.id===r.order_item)?.product_name||r.order_item} × {r.quantity}</strong>
          <span>{t("Original return value")}: {money(cents(r.estimated_sale_value))}</span>
          {choices[r.id]&&<strong>{t("Replacement")}: {choices[r.id].name} · {choices[r.id].sku} · {choices[r.id].location} · {money(cents(choices[r.id].unit_price)*r.quantity)}</strong>}
          <div style={{display:"flex",gap:8,flexWrap:"wrap"}}><button type="button" style={btn} onClick={()=>setActive(a=>a===r.id?null:r.id)}>{t("Select replacement")}</button>{choices[r.id]&&<button type="button" onClick={()=>{setChoices(old=>{const next={...old};delete next[r.id];return next;});setConfirmed(false);}}>{t("Clear")}</button>}</div>
          {active===r.id&&<ReplacementPicker path={`sales/orders/${order.id}/`} row={r} selected={choices[r.id]} disabled={disabled} onChoose={s=>{setChoices(old=>({...old,[r.id]:s}));setConfirmed(false);setActive(null);}}/>}
        </article>)}
        <div style={{background:"#f1f5f9",padding:12,borderRadius:8}}>
          <div>{t("Original return value")}: {money(returned)}</div><div>{t("Replacement value")}: {money(replacement)}</div><strong>{t(cheaper?"Exchange allowance":"Additional payment")}: {money(Math.abs(diff))}</strong>
        </div>
        {cheaper&&<div style={{background:"#fff7ed",padding:10}}><div>{t("Debt reduction")}: {money(debt)}</div><strong>{t("Refund paid")}: {money(refund)}</strong><div>{t("Remaining debt")}: {financial?.balance_due!=null?money(cents(financial.balance_due)-debt):"—"}</div><p>{t("Enter approval reason. Confirm refund only after money has been paid. Refresh if the balance changed.")}</p>{!validSettlement&&<p role="alert">{t("Verified payment history, sufficient order value and an approval reason are required.")}</p>}</div>}
        {shortage&&<p role="alert">{t("Insufficient combined replacement stock.")}</p>}
        {(diff>0||refund>0)&&<label>{t(refund>0?"Refund method":"Payment method")}<select style={field} value={method} onChange={e=>{setMethod(e.target.value);setConfirmed(false);}}>{Object.entries(methodLabels).map(([v,l])=><option key={v} value={v}>{t(l)}</option>)}</select></label>}
        <label>{t("Notes")}<textarea style={field} maxLength={2000} value={notes} onChange={e=>{setNotes(e.target.value);setConfirmed(false);}}/></label>
        <label><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/> {t("Confirm replacement and any actual payment or refund")}</label>
      </fieldset>
      <button type="submit" style={btn} disabled={busy||!ready||(!hasPending&&(!confirmed||!chosen.length||!safe||!validSettlement||shortage))}>{t(hasPending?"Retry":"Complete exchange")}</button>
    </form>
    <h3>{t("Exchange history")}</h3>
    {history.map(ex=><article key={ex.id} style={{borderTop:"1px solid #cbd5e1",padding:"12px 0"}}><strong>EXC-{String(ex.id).padStart(6,"0")}</strong> · {new Date(ex.created_at).toLocaleString()} · {ex.completed_by}
      {ex.lines.map(l=><div key={l.return_id}>RET-{String(l.return_id).padStart(6,"0")} → {l.replacement_name} · {l.replacement_sku} × {l.quantity}</div>)}
      <div>{t("Additional payment")}: {money(cents(ex.additional_paid))} {ex.payment_method&&`· ${t(methodLabels[ex.payment_method]||ex.payment_method)}`}</div>{(cents(ex.debt_reduction||0)>0||cents(ex.refund_amount||0)>0)&&<div>{t("Debt reduction")}: {money(cents(ex.debt_reduction||0))} · {t("Refund paid")}: {money(cents(ex.refund_amount||0))} {ex.refund_method&&t(methodLabels[ex.refund_method]||ex.refund_method)}</div>}{ex.notes&&<div>{ex.notes}</div>}</article>)}
  </section>;
}
