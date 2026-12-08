import React, { useEffect, useRef, useState } from "react";
import api from "../../libs/api";
import ProductExchangePanel from "./ProductExchangePanel";
import { useT } from "../../i18n/LanguageContext";

const initial = { order_item: "", quantity: "1", reason: "DEFECTIVE", disposition: "QUARANTINE", location: "", notes: "", confirmed: false };
const labels = { DEFECTIVE: "Damaged or defective", WRONG_SIZE: "Wrong size", WRONG_PRODUCT: "Wrong product", OTHER: "Other", QUARANTINE: "Defective / quarantine", RESTOCK: "Resalable / restock" };
export default function CustomerReturnsModal({ order, onClose }) {
  const t = useT();
  // use existing translation dictionary; new labels are supplied by the patch.
  const tr = (s) => t(s);
  const [form, setForm] = useState(initial);
  const [rows, setRows] = useState([]);
  const [locations, setLocations] = useState([]);
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const [dispatch, setDispatch] = useState(null);
  const [dispatchOptions, setDispatchOptions] = useState(null);
  const [dispatchError, setDispatchError] = useState("");
  const [dispatchReload, setDispatchReload] = useState(0);
  const pending = useRef(null);
  const dispatchLock = useRef(false);
  const path = `sales/orders/${order.id}/returns/`;
  useEffect(() => { let active = true; Promise.all([api.get(path), api.get("inventory/locations/")]).then(([r,l]) => { if(active){setRows(r.data);setLocations(l.data.results || l.data);setReady(true);} }).catch(e=>{if(active)setError(e.response?.data?.detail || e.message);}); return ()=>{active=false;}; }, [path]);
  const change = (key,value) => { if(pending.current) return; setForm(prev=>({...prev,[key]:value,...(key==="reason" && value==="DEFECTIVE" ? {disposition:"QUARANTINE",location:""}:{}),...(key==="disposition" && value==="QUARANTINE" ? {location:""}:{})})); };
  const remaining = (item) => Number(item.quantity) - rows.filter(r=>r.order_item===item.id).reduce((n,r)=>n+r.quantity,0);
  const selected = order.items?.find(i=>String(i.id)===form.order_item);
  const describeError = (e) => { const d=e.response?.data; return typeof d==="string"?d:d?.detail || (d?JSON.stringify(d):e.message); };
  const dispatchId = dispatch?.id;
  useEffect(() => {
    if (!dispatchId) return;
    let active = true;
    setDispatchOptions(null);
    setDispatchError("");
    api.get(`${path}${dispatchId}/dispatch/`).then(({data}) => {
      if (!active) return;
      if (!Array.isArray(data.options)) throw new Error("Invalid supplier options response");
      setDispatchOptions(data.options);
      setDispatch(prev => prev?.id === dispatchId ? {...prev, supplier_item: "", confirmed: false} : prev);
    }).catch(e => {
      if (active) setDispatchError(describeError(e));
    });
    return () => { active = false; };
  }, [path, dispatchId, dispatchReload]);
  const selectedSupplier = dispatchOptions?.find(p => String(p.id) === dispatch?.supplier_item && p.eligible);
  function openDispatch(r) {
    setDispatchOptions(null); setDispatchError(""); setDispatchReload(v => v+1);
    setDispatch({id:r.id, supplier_item:"", notes:"", confirmed:false});
  }
  async function save(e) {
    e.preventDefault(); if(busy || !ready) return;
    if(!pending.current && (!selected || Number(form.quantity)>remaining(selected))) {setError("Return quantity exceeds remaining sold quantity.");return;}
    setBusy(true);setError("");
    try {
      const data=pending.current || {...form,order_item:Number(form.order_item),quantity:Number(form.quantity),location:form.disposition==="RESTOCK"?Number(form.location):null,request_id:crypto.randomUUID()};
      pending.current=data;
      const r=await api.post(path,data);
      setRows(old=>[r.data,...old.filter(x=>x.id!==r.data.id)]);pending.current=null;setForm(initial);
    } catch(e) { if(e.response?.status>=400 && e.response?.status<500 && e.response?.status!==408 && e.response?.status!==429) pending.current=null; setError(describeError(e)+(pending.current?" — retry with the same details; do not close until resolved.":"")); } finally {setBusy(false);}
  }
  async function send(e) {
    e.preventDefault();
    if (busy || dispatchLock.current || !dispatch) return;
    if (!selectedSupplier) { setDispatchError(tr("Select an eligible supplier purchase order.")); return; }
    if (!dispatch.confirmed) { setDispatchError(tr("Confirm original supplier and physical dispatch")); return; }
    dispatchLock.current=true; setBusy(true); setDispatchError("");
    try {
      const r=await api.post(`${path}${dispatch.id}/dispatch/`,{supplier_item:Number(dispatch.supplier_item),notes:dispatch.notes,confirmed:true});
      setRows(old=>old.map(x=>x.id===r.data.id?r.data:x));
      setDispatch(null); setDispatchOptions(null);
    } catch(e) {
      setDispatchError(describeError(e));
    } finally { dispatchLock.current=false; setBusy(false); }
  }
  const field={width:"100%",padding:10,border:"1px solid #cbd5e1",borderRadius:7,boxSizing:"border-box",background:"white",color:"#0f172a"};
  const btn={padding:"10px 16px",border:0,borderRadius:7,background:"#2563eb",color:"white",cursor:"pointer"};
  return <div style={{position:"fixed",inset:0,zIndex:1500,background:"#0f172a99",display:"grid",placeItems:"center",padding:12}}><section role="dialog" aria-modal="true" style={{background:"white",color:"#0f172a",width:"min(720px, 100%)",maxHeight:"90dvh",overflow:"auto",padding:20,borderRadius:12,boxSizing:"border-box"}}>
    <header style={{display:"flex",justifyContent:"space-between",alignItems:"center"}}><h2>{tr("Customer returns")} · REC-{String(order.id).padStart(6,"0")}</h2><button disabled={busy||!!pending.current} onClick={onClose}>{tr("Close")}</button></header>
    <p style={{background:"#fff7ed",padding:10}}>{tr("Physical returns alone do not change sales or balances. Complete replacement below.")}</p>
    {error&&<p role="alert" style={{color:"#b91c1c"}}>{error}</p>}
    <form onSubmit={save} style={{display:"grid",gap:8}}><fieldset disabled={busy||!!pending.current||!ready} style={{border:0,padding:0,display:"grid",gap:8}}>
      <label>{tr("Item")}<select required style={field} value={form.order_item} onChange={e=>change("order_item",e.target.value)}><option value="">—</option>{order.items?.map(i=><option key={i.id} value={i.id} disabled={remaining(i)<=0}>{i.product_name || i.sku} · {i.sku} · {tr("Remaining returnable")}: {remaining(i)}</option>)}</select></label>
      <label>{tr("Quantity")}<input required type="number" min="1" max={selected?remaining(selected):1} step="1" style={field} value={form.quantity} onChange={e=>change("quantity",e.target.value)}/></label>
      <label>{tr("Return Reason")}<select style={field} value={form.reason} onChange={e=>change("reason",e.target.value)}>{["DEFECTIVE","WRONG_SIZE","WRONG_PRODUCT","OTHER"].map(v=><option key={v} value={v}>{tr(labels[v])}</option>)}</select></label>
      <label>{tr("Status")}<select style={field} value={form.disposition} onChange={e=>change("disposition",e.target.value)}><option value="QUARANTINE">{tr(labels.QUARANTINE)}</option><option value="RESTOCK" disabled={form.reason==="DEFECTIVE"}>{tr(labels.RESTOCK)}</option></select></label>
      {form.disposition==="RESTOCK"&&<label>{tr("Locations")}<select required style={field} value={form.location} onChange={e=>change("location",e.target.value)}><option value="">—</option>{locations.filter(l=>l.is_active!==false).map(l=><option value={l.id} key={l.id}>{l.name}</option>)}</select></label>}
      <label>{tr("Notes")}<textarea style={field} maxLength={2000} value={form.notes} onChange={e=>change("notes",e.target.value)}/></label><label><input type="checkbox" required checked={form.confirmed} onChange={e=>change("confirmed",e.target.checked)}/> {tr("Confirm physical receipt and inspection")}</label>
    </fieldset><button style={btn} disabled={busy||!ready} type="submit">{pending.current?"Retry":tr("Record return")}</button></form>
    <h3>{tr("Return history")}</h3>{rows.map(r=><article key={r.id} style={{borderTop:"1px solid #e2e8f0",padding:"12px 0"}}><strong>#{r.id} · {order.items?.find(i=>i.id===r.order_item)?.product_name || r.order_item} × {r.quantity}</strong><div>{tr(labels[r.reason])} · {tr(labels[r.disposition])}</div><div>{r.notes}</div><div>{new Date(r.created_at).toLocaleString()} · {r.received_by}</div>{r.dispatched_at?<p>{tr("Already dispatched")} · PO item #{r.supplier_item}</p>:r.disposition==="QUARANTINE"&&<button style={btn} disabled={busy||!!pending.current} onClick={()=>openDispatch(r)}>{tr("Dispatch to supplier")}</button>}</article>)}
    {dispatch&&<form noValidate onSubmit={send} style={{display:"grid",gap:10,border:"1px solid #cbd5e1",padding:12}}>
      <h3>{tr("Dispatch to supplier")} #{dispatch.id}</h3>
      <div>{tr("Quantity")}: {rows.find(r=>r.id===dispatch.id)?.quantity}</div>
      <p style={{margin:0}}>{tr("Select the original supplier and received purchase order. Matching SKU alone does not prove supplier origin.")}</p>
      {dispatchOptions===null&&!dispatchError&&<p role="status">{tr("Loading matching purchase orders...")}</p>}
      {dispatchOptions!==null&&<>
        <label>{tr("Supplier purchase order")}<select style={field} disabled={busy} value={dispatch.supplier_item} onChange={e=>{setDispatch(prev=>({...prev,supplier_item:e.target.value,confirmed:false}));setDispatchError("");}}>
          <option value="">{tr("Select a supplier purchase order")}</option>
          {dispatchOptions.map(p=><option key={p.id} value={p.id} disabled={!p.eligible}>
            {p.supplier_name} · PO #{p.purchase_order_id} · {p.sku} · {tr("Remaining supplier return capacity")}: {p.remaining_quantity}
          </option>)}
        </select></label>
        {!dispatchOptions.some(p=>p.eligible)&&<p role="status" style={{color:"#92400e"}}>{tr("No received purchase order has enough remaining return capacity for this SKU. Check the original purchase history.")}</p>}
        {selectedSupplier&&<div style={{background:"#eff6ff",padding:10}}>{selectedSupplier.supplier_name} · PO #{selectedSupplier.purchase_order_id}<br/>{new Date(selectedSupplier.order_date).toLocaleDateString()} · {tr("Purchased quantity")}: {selectedSupplier.purchased_quantity} · {tr("Remaining supplier return capacity")}: {selectedSupplier.remaining_quantity}</div>}
      </>}
      <button type="button" disabled={busy} onClick={()=>setDispatchReload(v=>v+1)}>{tr("Reload supplier purchase orders")}</button>
      <label>{tr("Notes")}<textarea disabled={busy} style={field} maxLength={2000} value={dispatch.notes} onChange={e=>setDispatch(prev=>({...prev,notes:e.target.value}))}/></label>
      <label><input disabled={busy} type="checkbox" checked={dispatch.confirmed} onChange={e=>setDispatch(prev=>({...prev,confirmed:e.target.checked}))}/> {tr("Confirm original supplier and physical dispatch")}</label>
      {dispatchError&&<p role="alert" style={{margin:0,color:"#b91c1c",overflowWrap:"anywhere"}}>{dispatchError}</p>}
      <button type="submit" style={{...btn,opacity:busy||dispatchOptions===null?0.6:1}} disabled={busy||dispatchOptions===null}>{busy?tr("Processing..."):tr("Dispatch to supplier")}</button>
      <button type="button" disabled={busy} onClick={()=>{setDispatch(null);setDispatchOptions(null);setDispatchError("");}}>{tr("Cancel")}</button>
    </form>}
    {ready&&<ProductExchangePanel order={order} rows={rows}/>}
  </section></div>;
}
