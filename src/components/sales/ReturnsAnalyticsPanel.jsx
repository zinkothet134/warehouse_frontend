import { useEffect, useState } from "react";
import { useLanguage } from "../../i18n/LanguageContext";
import api from "../../libs/api";

const my = {
  "Financially settled pairs":"ငွေစာရင်းရှင်းပြီး အရေအတွက်", "Supplier settlements":"ပေးသွင်းသူ ငွေစာရင်းရှင်းလင်းမှု", "Supplier debt reduction (MMK)":"ပေးရန်ကျန်ငွေ လျှော့ချမှု (ကျပ်)", "Supplier refunds received (MMK)":"ပေးသွင်းသူထံမှ ပြန်ရငွေ (ကျပ်)",
  "Delivery fees (separate from merchandise margin)": "ပို့ဆောင်ခ (ပစ္စည်းအမြတ်နှင့် သီးခြား)",
  "Exceptional settlements":"ခြွင်းချက် ငွေစာရင်းရှင်းမှု", "Settled returns":"ငွေစာရင်းရှင်းပြီးသော ပြန်အပ်မှု", "Return allowance (MMK)":"ပြန်အပ်ပစ္စည်းတန်ဖိုး (ကျပ်)", "Debt reduction (MMK)":"အကြွေးလျှော့ငွေ (ကျပ်)", "Refunds paid (MMK)":"ပြန်အမ်းငွေ (ကျပ်)", "Settlement-date totals, separate from gross sales and profit reports.":"ငွေစာရင်းရှင်းသည့်ရက်အလိုက် စုစုပေါင်းဖြစ်ပြီး မူလအရောင်းနှင့် အမြတ်စာရင်းမှ သီးခြားဖြစ်သည်။",
  "Supplier quality & returns analytics":"ပေးသွင်းသူ အရည်အသွေးနှင့် ပြန်အပ်စာရင်း",
  "From date":"စတင်ရက်", "To date":"ဆုံးရက်", "All time":"ကာလအားလုံး", "Refresh":"စာရင်းပြန်ယူရန်",
  "Loading...":"ရယူနေသည်...", "Unable to load analytics":"သုံးသပ်ချက် ဖွင့်၍မရပါ",
  "Start date must not be after end date.":"စရက်သည် ဆုံးရက်ထက် နောက်မကျရပါ။",
  "Supplier purchase cohort":"ရွေးထားသည့် ကုန်မှာစာများ", "Purchased pairs":"ဝယ်ယူပြီး အရေအတွက်",
  "Supplier-linked defects":"ပေးသွင်းသူနှင့် ချိတ်ဆက်ထားသော အနာပစ္စည်း", "Recorded defect ratio":"မှတ်တမ်းတင်ထားသော အနာပါမှုအချိုး",
  "Dispatched pairs":"ပြန်ပို့ပြီး အရေအတွက်", "Replacement pairs received":"ပြန်လဲပေး၍ ရရှိပြီး အရေအတွက်",
  "Outstanding replacements":"လဲပေးရန် ကျန်အရေအတွက်", "Recovery rate":"လဲပေးပစ္စည်း ပြန်ရနှုန်း",
  "Supplier comparison":"ပေးသွင်းသူအလိုက် နှိုင်းယှဉ်ချက်", "Supplier":"ပေးသွင်းသူ", "Purchased":"ဝယ်ယူပြီး", "Linked defects":"ပေးသွင်းသူသတ်မှတ်ပြီး အနာပစ္စည်း", "Defect ratio":"အနာပါမှုအချိုး", "Dispatched":"ပြန်ပို့ပြီး", "Received":"လက်ခံပြီး", "Outstanding":"ကျန်ရှိမှု", "Recovery":"ပြန်ရရှိမှုနှုန်း",
  "Search supplier":"ပေးသွင်းသူ ရှာရန်", "Sort by":"စီရန်", "Outstanding first":"ကျန်ရှိမှု အများဆုံး", "Highest defect ratio":"အနာပါမှုအချိုး အများဆုံး", "Most linked defects":"အနာပစ္စည်း အများဆုံး", "Lowest recovery rate":"ပြန်ရရှိမှုနှုန်း အနည်းဆုံး", "Supplier A–Z":"ပေးသွင်းသူ အမည်အစဉ်",
  "Customer return activity":"ဖောက်သည် ပြန်အပ်စာရင်း", "Returned pairs":"ပြန်အပ်သော အရေအတွက်", "Defective pairs":"အနာပစ္စည်း အရေအတွက်", "Unlinked defective pairs":"ပေးသွင်းသူ မချိတ်ဆက်ရသေးသော အနာပစ္စည်း", "Completed exchanges":"ပြီးစီးသော လဲလှယ်မှု", "Additional payments (MMK)":"ထပ်ပေးငွေ (ကျပ်)", "Current quarantine (all dates)":"လက်ရှိ သီးသန့်ထားသောပစ္စည်း (ကာလအားလုံး)",
  "Defects by product":"ကုန်ပစ္စည်းအလိုက် အနာပါမှု", "Defects by brand":"အမှတ်တံဆိပ်အလိုက် အနာပါမှု", "Defects by SKU":"SKU အလိုက် အနာပါမှု", "Product":"ပစ္စည်း", "Brand":"အမှတ်တံဆိပ်", "SKU":"SKU", "Unknown / unassigned":"မသိရ / မသတ်မှတ်ရသေး", "No matching records":"ကိုက်ညီသော မှတ်တမ်းမရှိပါ", "Showing up to 50 highest counts":"အရေအတွက် အများဆုံး ၅၀ အထိ", "Monthly return activity":"လစဉ် ပြန်အပ်မှု", "Month":"လ", "Returned":"ပြန်အပ်မှု", "Defective":"အနာပါမှု", "Latest 24 active months at most":"မှတ်တမ်းရှိသော နောက်ဆုံး ၂၄ လ အထိ",
  "Supplier figures select received POs by original order date and include all linked dispatches and receipts to date. They are not a receipt-date report.":"ပေးသွင်းသူစာရင်းသည် မူလမှာယူရက်အလိုက် လက်ခံပြီး PO များကို ရွေးချယ်ပြီး ယနေ့အထိ ချိတ်ဆက်ထားသော ပြန်ပို့မှုနှင့် ပြန်လက်ခံမှုအားလုံး ပါဝင်သည်။ ပစ္စည်းလက်ခံရက်အလိုက် စာရင်းမဟုတ်ပါ။",
  "The defect ratio counts confirmed defective dispatches only, not all manufacturing defects. Recovery includes all dispatch reasons. No denominator is shown as a dash.":"အနာပါမှုအချိုးသည် အတည်ပြုပြန်ပို့ပြီးသော အနာပစ္စည်းများသာ ရေတွက်သည်။ ပြန်ရရှိမှုနှုန်းတွင် ပြန်ပို့ရသည့် အကြောင်းရင်းအားလုံးပါဝင်သည်။ ပိုင်းခြေမရှိလျှင် မျဉ်းတိုဖြင့်ပြသည်။",
  "Activity dates use Myanmar time. Product and brand figures count customer-reported defective returns, not defect rates. Current quarantine is not date-filtered.":"လှုပ်ရှားမှုရက်များသည် မြန်မာစံတော်ချိန်ဖြစ်သည်။ ပစ္စည်းနှင့် အမှတ်တံဆိပ်စာရင်းသည် ဖောက်သည်ပြန်အပ်သော အနာပစ္စည်းအရေအတွက်သာ ဖြစ်ပြီး အနာပါမှုနှုန်း မဟုတ်ပါ။ လက်ရှိ သီးသန့်ပစ္စည်းစာရင်းကို ရက်ဖြင့် မစစ်ထုတ်ပါ။",
};
const financialLabels={"gross_sales": "Gross sales", "delivery_fees": "Delivery fees (separate from merchandise margin)", "upgrade_payments": "Exchange upgrade payments", "cheaper_exchange_allowances": "Cheaper exchange allowances", "exceptional_return_allowances": "Exceptional return allowances", "net_sales": "Adjusted sales", "original_sales_cost": "Original sales cost", "resalable_return_cost": "Resalable return cost recovered", "replacement_cost": "Replacement stock cost", "estimated_customer_stock_cost": "Estimated customer stock cost", "estimated_margin_before_supplier_recovery": "Estimated margin before supplier recovery", "customer_payment_receipts": "Recorded customer payments", "customer_refunds": "Customer refunds", "customer_net_receipts": "Net recorded customer receipts", "supplier_payments": "Recorded supplier payments", "supplier_refunds": "Supplier refunds received", "recorded_trade_cash_flow": "Recorded trade cash flow", "received_po_value_by_order_date": "Received PO value by order date", "supplier_allowances": "Supplier allowances", "purchase_activity_less_supplier_allowances": "Purchase activity less supplier allowances", "cheaper_exchange_debt_reduction": "Cheaper exchange debt reduction", "cheaper_exchange_refunds": "Cheaper exchange refunds"};
function exportFinancial(data,start,end){
  const rows=[["From",start||"All dates"],["To",end||"All dates"],["Metric","Value"],...Object.entries(financialLabels).map(([k,v])=>[v,data[k]]),["Unverified sales",data.unverified_sales_count],["Zero-cost sale lines",data.zero_cost_sale_lines],["Basis","Activity dates; estimates before supplier recovery, warehouse losses and overhead; purchases by PO date; recorded cash only"]];
  const csv="\uFEFF"+rows.map(row=>row.map(x=>'"'+String(x??"").replace(/"/g,'""')+'"').join(",")).join("\r\n");
  const url=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));const a=document.createElement("a");a.href=url;a.download="chue-financial-reconciliation.csv";document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
const fmt = n => Number(n ?? 0).toLocaleString("en-US",{maximumFractionDigits:2});
const pct = n => n==null ? "—" : `${fmt(n)}%`;
const gridStyle={display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(145px,1fr))",gap:10,margin:"12px 0"};
const cardStyle={padding:12,border:"1px solid #e2e8f0",borderRadius:10,background:"white",minWidth:0,overflowWrap:"anywhere"};
const sectionStyle={marginTop:24};
const smallTable={minWidth:380};

export default function ReturnsAnalyticsPanel(){
  const {language,t}=useLanguage();
  const tr=s=>language==="my"&&my[s]?my[s]:t(s);
  const [start,setStart]=useState(""),[end,setEnd]=useState(""),[revision,setRevision]=useState(0);
  const [result,setResult]=useState(null),[search,setSearch]=useState(""),[sort,setSort]=useState("outstanding");
  const key=JSON.stringify([start,end,revision]);
  const invalid=Boolean(start&&end&&start>end);
  useEffect(()=>{
    if(invalid)return;
    const controller=new AbortController();let live=true;
    api.get("sales/returns-analytics/",{params:{...(start?{start}:{}),...(end?{end}:{})},signal:controller.signal})
      .then(r=>{if(live)setResult({key,data:r.data});})
      .catch(e=>{if(live)setResult({key,error:e.response?.data?.detail||tr("Unable to load analytics")});});
    return ()=>{live=false;controller.abort();};
  },[start,end,revision,key,invalid]);
  const current=result?.key===key&&!invalid?result:null;
  const data=current?.data;
  const suppliers=(data?.suppliers||[]).filter(r=>r.name.toLowerCase().includes(search.trim().toLowerCase())).sort((a,b)=>{
    if(sort==="name")return a.name.localeCompare(b.name)||a.id-b.id;
    if(sort==="recovery")return (a.recovery_rate??Infinity)-(b.recovery_rate??Infinity)||a.id-b.id;
    if(sort==="ratio")return (b.defect_ratio??-1)-(a.defect_ratio??-1)||a.id-b.id;
    if(sort==="defects")return b.defects-a.defects||a.id-b.id;
    return b.outstanding-a.outstanding||a.id-b.id;
  });
  const metrics=rows=><div style={gridStyle}>{rows.map(([label,val])=><div style={cardStyle} key={label}><div style={{color:"#475569",fontSize:12}}>{tr(label)}</div><strong style={{fontSize:24,display:"block",marginTop:6,fontVariantNumeric:"tabular-nums"}}>{val}</strong></div>)}</div>;
  function ranking(title,rows,count,first){return <section style={sectionStyle}><h3>{tr(title)}</h3><p className="rc-hint">{tr("Showing up to 50 highest counts")} · {fmt(count)}</p><div className="rc-table-wrap"><table className="rc-table" style={smallTable}><thead><tr><th>{tr(first)}</th><th>{tr("Defective pairs")}</th></tr></thead><tbody>{rows.map((r,i)=><tr key={r.id??`unknown-${i}`}><td>{first==="SKU"?`${r.sku||tr("Unknown / unassigned")} · ${r.name||"—"}`:r.name||tr("Unknown / unassigned")}</td><td>{fmt(r.quantity)}</td></tr>)}</tbody></table>{!rows.length&&<p className="rc-empty">{tr("No matching records")}</p>}</div></section>}
  return <section>
    <h2>{tr("Supplier quality & returns analytics")}</h2>
    <div className="rc-filters"><label>{tr("From date")}<input type="date" value={start} onChange={e=>setStart(e.target.value)}/></label><label>{tr("To date")}<input type="date" value={end} onChange={e=>setEnd(e.target.value)}/></label><button type="button" onClick={()=>{setStart("");setEnd("");}}>{tr("All time")}</button><button type="button" onClick={()=>setRevision(x=>x+1)}>{tr("Refresh")}</button></div>
    {invalid&&<p className="rc-error" role="alert">{tr("Start date must not be after end date.")}</p>}
    {!current&&!invalid&&<p role="status">{tr("Loading...")}</p>}
    {current?.error&&<p className="rc-error" role="alert">{String(current.error)}</p>}
    {data&&<>
      <section style={sectionStyle}><h3>{tr("Supplier purchase cohort")}</h3><p className="rc-hint">{tr("Supplier figures select received POs by original order date and include all linked dispatches and receipts to date. They are not a receipt-date report.")}</p>
      {metrics([["Purchased pairs",fmt(data.cohort.purchased)],["Supplier-linked defects",fmt(data.cohort.defects)],["Recorded defect ratio",pct(data.cohort.defect_ratio)],["Dispatched pairs",fmt(data.cohort.dispatched)],["Replacement pairs received",fmt(data.cohort.received)],["Financially settled pairs",fmt(data.cohort.settled)],["Outstanding replacements",fmt(data.cohort.outstanding)],["Recovery rate",pct(data.cohort.recovery_rate)]])}
      <p className="rc-hint">{tr("The defect ratio counts confirmed defective dispatches only, not all manufacturing defects. Recovery includes all dispatch reasons. No denominator is shown as a dash.")}</p>
      <h3>{tr("Supplier comparison")}</h3><div className="rc-filters"><label className="rc-search">{tr("Search supplier")}<input value={search} onChange={e=>setSearch(e.target.value)}/></label><label>{tr("Sort by")}<select value={sort} onChange={e=>setSort(e.target.value)}>{[["outstanding","Outstanding first"],["ratio","Highest defect ratio"],["defects","Most linked defects"],["recovery","Lowest recovery rate"],["name","Supplier A–Z"]].map(([v,s])=><option key={v} value={v}>{tr(s)}</option>)}</select></label></div>
      <div className="rc-table-wrap"><table className="rc-table"><thead><tr>{["Supplier","Purchased","Linked defects","Defect ratio","Dispatched","Received","Financially settled pairs","Outstanding","Recovery"].map(x=><th key={x}>{tr(x)}</th>)}</tr></thead><tbody>{suppliers.map(r=><tr key={r.id}><td><strong>{r.name}</strong></td><td>{fmt(r.purchased)}</td><td>{fmt(r.defects)}</td><td>{pct(r.defect_ratio)}</td><td>{fmt(r.dispatched)}</td><td>{fmt(r.received)}</td><td>{fmt(r.settled)}</td><td>{fmt(r.outstanding)}</td><td>{pct(r.recovery_rate)}</td></tr>)}</tbody></table>{!suppliers.length&&<p className="rc-empty">{tr("No matching records")}</p>}</div></section>
      <section style={sectionStyle}><h3>{tr("Customer return activity")}</h3><p className="rc-hint">{tr("Activity dates use Myanmar time. Product and brand figures count customer-reported defective returns, not defect rates. Current quarantine is not date-filtered.")}</p>
      {metrics([["Returned pairs",fmt(data.activity.returned)],["Defective pairs",fmt(data.activity.defective)],["Unlinked defective pairs",fmt(data.activity.unlinked_defective)],["Completed exchanges",fmt(data.activity.exchanges)],["Additional payments (MMK)",fmt(data.activity.additional_paid)],["Current quarantine (all dates)",fmt(data.activity.quarantined_now)]])}</section>
      {data.activity.settlements!=null&&<section style={sectionStyle}><h3>{tr("Exceptional settlements")}</h3><p className="rc-hint">{tr("Settlement-date totals, separate from gross sales and profit reports.")}</p>{metrics([["Settled returns",fmt(data.activity.settlements)],["Return allowance (MMK)",fmt(data.activity.return_allowance)],["Debt reduction (MMK)",fmt(data.activity.debt_reduction)],["Refunds paid (MMK)",fmt(data.activity.refunds_paid)]])}</section>}
      {data.activity.supplier_settled_pairs!=null&&<section style={sectionStyle}><h3>{tr("Supplier settlements")}</h3>{metrics([["Financially settled pairs",fmt(data.activity.supplier_settled_pairs)],["Return allowance (MMK)",fmt(data.activity.supplier_allowance)],["Supplier debt reduction (MMK)",fmt(data.activity.supplier_credit)],["Supplier refunds received (MMK)",fmt(data.activity.supplier_refund)]])}</section>}
      {data.financial&&<section style={sectionStyle}><h3>{tr("Financial reconciliation")}</h3><p className="rc-hint">{tr("Activity-date report. Margin is an estimate before supplier recovery, warehouse losses and overhead. Purchase dates are PO dates, not receiving dates. Cash flow excludes opening entries and unverified payments; it is not a bank balance.")}</p><div className="rc-table-wrap"><table className="rc-table"><thead><tr><th>{tr("Metric")}</th><th>MMK</th></tr></thead><tbody>{Object.entries(financialLabels).map(([k,label])=><tr key={k}><td>{tr(label)}</td><td>{fmt(data.financial[k])}</td></tr>)}</tbody></table></div><p>{tr("Unverified sales")}: {fmt(data.financial.unverified_sales_count)} · {tr("Zero-cost sale lines")}: {fmt(data.financial.zero_cost_sale_lines)}</p><button type="button" onClick={()=>exportFinancial(data.financial,start,end)}>{tr("Export financial report (CSV)")}</button></section>}
      <section style={sectionStyle}><h3>{tr("Monthly return activity")}</h3><p className="rc-hint">{tr("Latest 24 active months at most")}</p><div className="rc-table-wrap"><table className="rc-table" style={smallTable}><thead><tr>{["Month","Returned","Defective"].map(x=><th key={x}>{tr(x)}</th>)}</tr></thead><tbody>{data.months.map(m=><tr key={m.month}><td>{m.month}</td><td>{fmt(m.returned)}</td><td>{fmt(m.defective)}<div aria-hidden="true" style={{height:6,background:"#e2e8f0",borderRadius:4,marginTop:4}}><div style={{height:6,background:"#b45309",width:`${m.returned?100*m.defective/m.returned:0}%`,borderRadius:4}}/></div></td></tr>)}</tbody></table>{!data.months.length&&<p className="rc-empty">{tr("No matching records")}</p>}</div></section>
      <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(min(100%,380px),1fr))",gap:14}}>{ranking("Defects by product",data.products,data.product_count,"Product")}{ranking("Defects by brand",data.brands,data.brand_count,"Brand")}{ranking("Defects by SKU",data.variants,data.variant_count,"SKU")}</div>
    </>}
  </section>;
}
