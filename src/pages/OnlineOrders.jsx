import {useEffect, useRef, useState} from "react";
import {Link} from "react-router-dom";
import {useLanguage} from "../i18n/LanguageContext";
import api from "../libs/api";
import "./OnlineOrders.css";
import {deliveryFeeCents, MAX_ORDER_CENTS} from "../libs/deliveryFee.js";

const money = n => Number(n).toLocaleString("en-US",{maximumFractionDigits:2})+" MMK";
export default function OnlineOrders(){
  const {language}=useLanguage();
  const tr=(en,my)=>language==="my"?my:en;
  const labels={PENDING:tr("Pending","အတည်ပြုရန်"),APPROVED:tr("Approved","အတည်ပြုပြီး"),REJECTED:tr("Rejected","ပယ်ဖျက်ပြီး"),ALL:tr("All","အားလုံး")};
  const [filter,setFilter]=useState("PENDING");
  const [page,setPage]=useState(1);
  const [data,setData]=useState(null);
  const [reload,setReload]=useState(0);
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState(null);
  const [busy,setBusy]=useState(null);
  const lock=useRef(false);
  const [fees,setFees]=useState({});
  const feeFor=row=>fees[row.number]||{enabled:false,amount:""};
  const updateFee=(row,next)=>setFees(old=>({...old,[row.number]:next}));
  const amountFor=row=>deliveryFeeCents(feeFor(row).enabled,feeFor(row).amount,true);
  const validFee=row=>amountFor(row)!==null && Math.round(Number(row.total)*100)+amountFor(row)<=MAX_ORDER_CENTS;
  useEffect(()=>{
    let live=true;
    setLoading(true);setData(null);
    api.get("shop/staff/orders/",{params:{status:filter,page}}).then(({data:r})=>{
      if(!live)return;
      if(!Array.isArray(r?.results))throw Error("Invalid response");
      setData(r);
    }).catch(err=>{
      if(!live)return;
      if(err.response?.status===404&&page>1){setPage(1);return;}
      setError(err.response?.status===403?"permission":"load");
    }).finally(()=>{if(live)setLoading(false);});
    return()=>{live=false;};
  },[filter,page,reload]);
  async function review(row,action){
    if(lock.current || (action==="approve"&&!validFee(row)))return;
    if(!window.confirm(action==="approve"?
      (tr("Final payable: ","စုစုပေါင်း ပေးရန်: ")+money((Math.round(Number(row.total)*100)+amountFor(row))/100)+"\n\n"+tr("Have you verified the customer, delivery address, quantities, pricing and agreed delivery fee? This confirms an UNPAID POS sale, reduces stock, and creates customer debt. Do not approve if payment has already been recorded separately.","ဖောက်သည်၊ ပို့ဆောင်မည့်လိပ်စာ၊ ရံရေ၊ ဈေးနှုန်းနှင့် သဘောတူထားသော ပို့ဆောင်ခ စစ်ဆေးပြီးပါသလား။ အတည်ပြုလျှင် ကုန်လက်ကျန်လျော့မည်၊ ငွေမချေရသေးသော အရောင်းစာရင်းနှင့် ရရန်ငွေ ဖြစ်လာမည်။ သီးခြားငွေစာရင်း သွင်းပြီးသားဆိုလျှင် မလုပ်ပါနှင့်။")):
      tr("Reject this request? Stock and sales will not change.","ဤအော်ဒါကို ပယ်ဖျက်မည်လား။ ကုန်လက်ကျန်နှင့် အရောင်းစာရင်း မပြောင်းပါ။")))return;
    lock.current=true;setBusy(row.number);setError("");setNotice(null);
    try{
      const {data:result}=await api.post(`shop/staff/orders/${row.number}/review/`,{action,...(action==="approve"?{delivery_fee:(amountFor(row)/100).toFixed(2)}:{})});
      setFees(old=>{const next={...old};delete next[row.number];return next;});
      setNotice(result);setPage(1);setReload(n=>n+1);
    }catch(err){
      setError(err.response?.status===409?"changed":err.response?.status===400?"invalid":err.response?.status===403?"permission":"unknown");
      // Reconcile before any further action. Do not automatically replay writes.
      setReload(n=>n+1);
    }finally{lock.current=false;setBusy(null);}
  }
  const errors={
    load:tr("Could not load online orders. Check the connection and refresh.","အွန်လိုင်းအော်ဒါများ မရရှိပါ။ ချိတ်ဆက်မှု စစ်ဆေးပြီး ပြန်ယူပါ။"),
    permission:tr("Only business administrators may review online orders.","စီမံသူသာ အွန်လိုင်းအော်ဒါကို စစ်ဆေးနိုင်ပါသည်။"),
    changed:tr("Price, stock or wholesale approval changed. Reject and request a new order if necessary.","ဈေးနှုန်း၊ ကုန်လက်ကျန် သို့မဟုတ် လက်ကားခွင့် ပြောင်းလဲပါသည်။ လိုအပ်ပါက ပယ်ဖျက်ပြီး အော်ဒါအသစ်တောင်းပါ။"),
    invalid:tr("Customer, stock or order details require review. Check the existing customer record and stock before approving.","ဖောက်သည်၊ လက်ကျန် သို့မဟုတ် အော်ဒါအချက်အလက် ပြန်စစ်ပါ။ အတည်မပြုမီ ရှိပြီးသား ဖောက်သည်စာရင်းနှင့် လက်ကျန် စစ်ဆေးပါ။"),
    unknown:tr("Result uncertain. Refresh and check the order status before trying again.","အခြေအနေ မသေချာပါ။ ပြန်ယူပြီး အော်ဒါအခြေအနေကို စစ်ဆေးပါ။"),
  };
  return <main className="online-orders">
    <header className="oo-header"><div><h1>{tr("Online orders","အွန်လိုင်းအော်ဒါများ")}</h1><p>{tr("Review customer requests before creating an unpaid POS sale.","အရောင်းစာရင်းမသွင်းမီ ဖောက်သည်အော်ဒါများ စစ်ဆေးပါ။")}</p></div><button onClick={()=>{setError("");setPage(1);setReload(n=>n+1);}} disabled={loading||!!busy}>{tr("Refresh","ပြန်ယူရန်")}</button></header>
    <div className="oo-filters">{Object.keys(labels).map(key=><button key={key} aria-pressed={filter===key} disabled={!!busy} onClick={()=>{setError("");setFilter(key);setPage(1);setNotice(null);}}>{labels[key]}</button>)}{data&&<span>{data.count} {tr("orders","အော်ဒါ")}</span>}</div>
    {error&&<div className="oo-error" role="alert">{errors[error]}</div>}
    {notice&&<div className="oo-notice" role="status">#{notice.number} · {labels[notice.status]} {notice.sale_id&&<> · POS #{notice.sale_id} · <Link to="/orders">{tr("Order history / collect payment","အရောင်းမှတ်တမ်း / ငွေလက်ခံရန်")}</Link></>}</div>}
    {loading?<p>{tr("Loading…","ရယူနေပါသည်…")}</p>:data?.results.length===0?<div className="oo-empty">{tr("No orders in this status.","ဤအခြေအနေဖြင့် အော်ဒါမရှိပါ။")}</div>:data?.results.map(row=><article className="oo-card" key={row.number}>
      <div className="oo-card-head"><strong>#{row.number} · {row.price_type==="wholesale"?tr("Wholesale","လက်ကား"):tr("Retail","လက်လီ")}</strong><span className={"oo-status "+row.status.toLowerCase()}>{labels[row.status]}</span><small>{new Date(row.created_at).toLocaleString()}</small></div>
      <div className="oo-contact"><div><b>{row.customer_name}</b><p>{row.customer_phone}</p><p>{row.customer_address}</p>{row.wholesale_customer&&<p>{tr("Approved account","လက်ကားဖောက်သည်စာရင်း")}: <b>{row.wholesale_customer}</b></p>}</div></div>
      <div className="oo-scroll"><table><thead><tr><th>{tr("Product / SKU","ပစ္စည်း / SKU")}</th><th>{tr("Qty","ရံရေ")}</th><th>{tr("Unit price","တစ်ရံဈေး")}</th><th>{tr("Total","စုစုပေါင်း")}</th></tr></thead><tbody>{row.lines.map(line=><tr key={line.variant}><td><strong>{line.product_name}</strong><small>{line.sku}</small></td><td>{line.quantity}</td><td>{money(line.unit_price)}</td><td>{money(line.quantity*Number(line.unit_price))}</td></tr>)}</tbody></table></div>
      <section className="oo-delivery">
        <div>{tr("Merchandise subtotal","ပစ္စည်းတန်ဖိုး")}: <strong>{money(row.total)}</strong></div>
        {row.status==="PENDING" ? <>
          {row.delivery_fee_requested===true && <p>{tr("Customer requested delivery fee confirmation.","ဖောက်သည်က ပို့ဆောင်ခ အတည်ပြုရန် တောင်းထားပါသည်။")}</p>}
          <label><input type="checkbox" checked={feeFor(row).enabled} disabled={!!busy} onChange={e=>updateFee(row,{enabled:e.target.checked,amount:""})}/>{tr("Add delivery fee","ပို့ဆောင်ခ ထည့်ရန်")}</label>
          {feeFor(row).enabled && <label>{tr("Delivery fee (MMK)","ပို့ဆောင်ခ (ကျပ်)")} <input type="text" inputMode="decimal" value={feeFor(row).amount} disabled={!!busy} onChange={e=>updateFee(row,{enabled:true,amount:e.target.value})} aria-invalid={!validFee(row)}/></label>}
          {!validFee(row)&&<p role="alert" className="oo-error">{tr("Enter a valid delivery fee within the allowed order total.","သတ်မှတ်ငွေပမာဏအတွင်း မှန်ကန်သော ပို့ဆောင်ခထည့်ပါ။")}</p>}
        </>:row.status==="APPROVED" && row.delivery_fee!=null && <div>{tr("Delivery fee","ပို့ဆောင်ခ")}: {money(row.delivery_fee)}</div>}
      </section>
      <div className="oo-footer"><strong>{row.status==="REJECTED"?tr("Merchandise subtotal","ပစ္စည်းတန်ဖိုး"):tr("Total payable","စုစုပေါင်း ပေးရန်")}: {money((Math.round(Number(row.total)*100)+(row.status==="PENDING"?(amountFor(row)??0):Math.round(Number(row.delivery_fee||0)*100)))/100)}</strong>{row.status==="PENDING"?<div className="oo-actions"><button className="oo-reject" disabled={!!busy} onClick={()=>review(row,"reject")}>{tr("Reject","ပယ်ဖျက်ရန်")}</button><button className="oo-approve" disabled={!!busy||!validFee(row)} onClick={()=>review(row,"approve")}>{busy===row.number?tr("Processing…","ဆောင်ရွက်နေသည်…"):tr("Approve as unpaid sale","အတည်ပြု၍ အရောင်းစာရင်းသွင်းရန်")}</button></div>:<span>{row.sale_id&&<Link to="/orders">POS #{row.sale_id}</Link>} · {row.reviewed_by}</span>}</div>
    </article>)}
    <nav className="oo-pages"><button disabled={!data?.previous||!!busy} onClick={()=>setPage(p=>p-1)}>← {tr("Previous","ယခင်")}</button><span>{tr("Page","စာမျက်နှာ")} {page}</span><button disabled={!data?.next||!!busy} onClick={()=>setPage(p=>p+1)}>{tr("Next","နောက်တစ်ခု")} →</button></nav>
  </main>;
}
