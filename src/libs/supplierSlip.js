// Shared presentation model for the supplier-facing preview, print and PNG.
// It uses validated ledger amounts, never reads transfer evidence or mutates records.
import { cents, money, validateStatement } from "./supplierStatement.js";

const labels = {
  CASH: ["Cash","ငွေသား"], BANK: ["Bank transfer","ဘဏ်ငွေလွှဲ"],
  KPAY: ["KPay","KPay"], AYA_PAY: ["AYA Pay","AYA Pay"],
  CARD: ["Card","ကတ်"], OTHER: ["Other","အခြား"],
};
const adjustment = {
  LEGACY_PO_PAYMENT: ["Previously paid","ယခင်ပေးချေပြီးငွေ"],
  PAPER_ADJUSTMENT: ["Paper balance / correction","စာရင်းဟောင်း / ပြင်ဆင်ငွေ"],
  RETURN_ALLOWANCE: ["Return allowance","ကုန်ပြန်အမ်း လျှော့ငွေ"],
  SUPPLIER_REFUND: ["Refund received","ပြန်ရငွေ"],
};
function shortDate(value) {
  if (typeof value!=="string" || !/^\d{4}-\d{2}-\d{2}/.test(value)) throw new Error("Invalid date");
  const [y,m,d]=value.slice(0,10).split("-");
  return d+"/"+m+"/"+y;
}
function decimal(n) {
  const v=(n<0n?-n:n).toString().padStart(3,"0");
  return (n<0n?"-":"")+v.slice(0,-2)+"."+v.slice(-2);
}
const number = n => money(decimal(n)).replace(/ MMK$/,"").replace("−","-");
const signed = n => (n>0n?"+":"")+number(n);

export function buildSupplierSlip(report, language="en") {
  validateStatement(report,report.supplier.id,report.start,report.end);
  if (!["selected","period"].includes(report.scope)) throw new Error("Unknown statement scope");
  const tr=(en,my)=>language==="my"?my:en;
  const selected=report.scope==="selected";
  const dates=shortDate(report.start)+(report.start===report.end?"":" – "+shortDate(report.end));
  const orders=new Map(report.orders.map(po=>[po.id,po]));
  const purchases=[];
  let totalPurchase=0n;
  for (const e of report.events.filter(e=>e.kind==="PURCHASE")) {
    const po=orders.get(e.po_id);
    if (!po || cents(po.total)!==cents(e.delta)) throw new Error("Missing purchase detail");
    const recorded=po.items.reduce((sum,i)=>sum+cents(i.line_total),0n);
    if (recorded!==cents(e.delta) || po.items.some(i=>BigInt(i.quantity)*cents(i.unit_cost)!==cents(i.line_total))) throw new Error("Purchase details do not reconcile");
    totalPurchase+=recorded;
    for (const i of po.items) {
      purchases.push(["#"+po.id+"\n"+shortDate(e.date),String(i.name||i.sku||tr("Unnamed item","ပစ္စည်းအမည်မရှိ")),String(i.quantity),number(cents(i.unit_cost)),number(cents(i.line_total))]);
    }
    if (!po.items.length) purchases.push(["#"+po.id+"\n"+shortDate(e.date),tr("No items","ပစ္စည်းမရှိ"),"—","—","0"]);
  }
  const s=report.summary;
  if (totalPurchase!==cents(s.purchases)) throw new Error("Purchase total mismatch");
  const transactions=[];
  for (const e of report.events) {
    if (e.kind==="PURCHASE") continue;
    const n=cents(e.delta);
    // The supplier does not need zero-amount rows, private refs or proof metadata.
    if (n===0n) continue;
    let description;
    if (["PO_PAYMENT","OPENING_PAYMENT"].includes(e.kind)) {
      const method=labels[e.method] ? tr(...labels[e.method]) : String(e.method||tr("Other","အခြား"));
      description=tr("Payment","ငွေပေးချေမှု")+" · "+method;
    } else {
      if (!adjustment[e.kind]) throw new Error("Unknown transaction");
      description=tr(...adjustment[e.kind]);
    }
    transactions.push([shortDate(e.date),e.po_id!=null?"#"+e.po_id:tr("Paper","စာရင်းဟောင်း"),description,signed(n)]);
  }
  // All non-zero adjustments are retained. Signs represent effects on payable.
  const summary=[];
  const add=(label,value,always=false) => {if(always||value!==0n) summary.push([label,number(value)]);};
  if (!selected) add(tr("Previous balance","ယခင်လက်ကျန်"),cents(s.opening));
  add(tr("Total purchases","ကုန်ဝယ်ငွေစုစုပေါင်း"),cents(s.purchases),true);
  add(tr("Total payments","ပေးချေပြီးငွေစုစုပေါင်း"),-cents(s.payments),true);
  add(tr(...adjustment.LEGACY_PO_PAYMENT),-cents(s.legacy_paid));
  add(tr(...adjustment.PAPER_ADJUSTMENT),cents(s.paper_adjustments));
  add(tr(...adjustment.RETURN_ALLOWANCE),-cents(s.allowances));
  add(tr(...adjustment.SUPPLIER_REFUND),cents(s.refunds));
  const due=cents(selected?s.current_due:s.closing);
  const shownTotal=cents(s.opening)+cents(s.purchases)-cents(s.payments)-cents(s.legacy_paid)+cents(s.paper_adjustments)-cents(s.allowances)+cents(s.refunds);
  if (shownTotal!==cents(s.closing)) throw new Error("Statement total mismatch");
  const warnings=[];
  if (selected && shownTotal!==due) {
    // Do not silently hide a clamping/reconciliation difference.
    summary.push([tr("Calculated ledger balance","တွက်ချက်ရရှိသော စာရင်းလက်ကျန်"),number(shownTotal)]);
    warnings.push(tr("Ledger balance differs from the recorded payable. Verify before payment.","စာရင်းလက်ကျန်နှင့် ပေးရန်ငွေ မကိုက်ပါ။ မပေးချေမီ စစ်ဆေးပါ။"));
  }
  if (report.balance_mismatch && !(selected&&shownTotal!==due)) warnings.push(tr("Review the ledger before payment.","မပေးချေမီ စာရင်းပြန်စစ်ပါ။"));
  if (report.future_event_count) warnings.push(tr("Future-dated records included in the recorded balance.","အနာဂတ်ရက်စွဲ မှတ်တမ်းရှိပါသည်။"));
  if (report.unverified.length) warnings.push(tr("Unverified POs excluded: ","မစစ်ဆေးရသေးသော PO မပါဝင်ပါ - ")+report.unverified.length);
  if (report.excluded_payments.length) warnings.push(tr("Draft/cancelled PO payments excluded: ","မူကြမ်း/ပယ်ဖျက် PO ပေးချေမှု မပါဝင်ပါ - ")+report.excluded_payments.length);
  const paper=report.includes_paper_balance?tr("Paper balance included","စာရင်းဟောင်း ပါဝင်"):tr("Paper balance excluded","စာရင်းဟောင်း မပါဝင်");
  const scope=selected ? tr("Selected POs only","ရွေးထားသော PO များသာ")+" ("+report.selected_po_ids.length+") · "+paper :
    tr("Activity during this period","သတ်မှတ်ကာလအတွင်း စာရင်း")+" · "+paper;
  const currentDue=!selected&&cents(s.current_due)!==due
    ? [tr("Current known payable (today)","လက်ရှိ သိရှိထားသော ပေးရန်ငွေ"),number(cents(s.current_due))] : null;
  return {
    language,businessName:report.business_name,supplierName:report.supplier.name,
    title:tr("SUPPLIER STATEMENT","ပေးသွင်းသူ စာရင်းရှင်းတမ်း"),
    supplierLabel:tr("Supplier","ပေးသွင်းသူ"), issuedLabel:tr("Issued","ထုတ်သည့်ရက်"),
    issued:shortDate(report.generated_at),datesLabel:selected?tr("Recorded dates","မှတ်တမ်းရက်စွဲ"):tr("Period","ကာလ"),dates,scope,
    currency:tr("MMK","ကျပ်"),
    purchaseTitle:tr("Purchases","ကုန်ဝယ်စာရင်း"),
    purchaseHeaders:[tr("PO / Date","PO / ရက်စွဲ"),tr("Product","ပစ္စည်းအမည်"),tr("Pairs","ရံရေ"),tr("Unit cost","တစ်ရံဈေး"),tr("Amount","ငွေပမာဏ")],
    purchases,
    transactionTitle:tr("Payments & adjustments","ငွေပေးချေမှုနှင့် စာရင်းပြင်ဆင်မှု"),
    transactionHeaders:[tr("Date","ရက်စွဲ"),"PO",tr("Type / Method","အမျိုးအစား"),tr("Amount","ငွေပမာဏ")],
    transactions, empty:tr("No records","မှတ်တမ်းမရှိပါ"),
    summaryTitle:tr("Balance summary","စာရင်းချုပ်"),
    summary,dueLabel:selected?tr("PAYABLE FOR THIS STATEMENT","ဤစာရင်းအတွက် ပေးရန်ကျန်ငွေ"):tr("CLOSING BALANCE","ကာလအဆုံး လက်ကျန်ငွေ"),
    due:number(due),currentDue,
    warnings,
    note:selected?tr("Only the selected POs are included. This is not a payment receipt.","ရွေးထားသော PO များအတွက်သာ ဖြစ်သည်။ ငွေလက်ခံဖြတ်ပိုင်း မဟုတ်ပါ။"):
      tr("Reconstructed from recorded dates and current PO records; not a historical invoice snapshot.","မှတ်တမ်းရက်စွဲနှင့် လက်ရှိ PO အချက်အလက်များအရ တွက်ချက်ထားပါသည်။"),
  };
}
