// Financial summaries are never calculated with floating-point arithmetic.
export const BUCKETS=["overdue","due_today","upcoming","undated_po"];
export const METHODS=["CASH","BANK","KPAY","AYA_PAY","CARD","OTHER","UNKNOWN"];
export const AMOUNTS=["opening_due","po_due","total_due",...BUCKETS,"undated_total","period_po_paid","period_opening_paid","period_paid"];
const COUNTS=["unverified_po_count","open_po_count","overdue_po_count"];
const PAYMENT_FIELDS=["po_paid","opening_paid","total_paid"];
export const dateOK=d=>typeof d==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d+"T00:00:00Z"))&&new Date(d+"T00:00:00Z").toISOString().slice(0,10)===d;
export function cents(value) {
  if(typeof value!=="string"||!/^\d+\.\d{2}$/.test(value))throw new Error("Invalid dashboard money");
  return BigInt(value.replace(".",""));
}
export function money(value) {
  const n=typeof value==="bigint"?value:cents(value);
  const digits=n.toString().padStart(3,"0");
  return digits.slice(0,-2).replace(/\B(?=(\d{3})+(?!\d))/g,",")+(digits.endsWith("00")?"":"."+digits.slice(-2));
}
export function todayMyanmar(now=new Date()) {
  const parts=Object.fromEntries(new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Yangon",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(now).map(p=>[p.type,p.value]));
  return parts.year+"-"+parts.month+"-"+parts.day;
}
export function periodFor(preset,today) {
  if(!dateOK(today))throw new Error("Invalid date");
  let start=today;
  if(preset==="month")start=today.slice(0,8)+"01";
  else if(preset==="week") {
    const d=new Date(today+"T00:00:00Z");d.setUTCDate(d.getUTCDate()-((d.getUTCDay()+6)%7));start=d.toISOString().slice(0,10);
  } else if(preset!=="today")throw new Error("Invalid preset");
  return {start,end:today};
}
export function validRange(start,end,today) {
  return dateOK(start)&&dateOK(end)&&dateOK(today)&&start<=end&&end<=today&&(Date.parse(end)-Date.parse(start))<=365*86400000;
}
export function bucketFor(due,today) {
  if(due===null)return "undated_po";
  if(!dateOK(due))throw new Error("Invalid due date");
  return due<today?"overdue":due===today?"due_today":"upcoming";
}
const demand=condition=>{if(!condition)throw new Error("Inconsistent payable report");};
const sum=(rows,key)=>rows.reduce((s,r)=>s+cents(r[key]),0n);
const countOK=n=>Number.isSafeInteger(n)&&n>=0;
function validateAmounts(r) {
  const v=Object.fromEntries(AMOUNTS.map(k=>[k,cents(r[k])]));
  demand(v.po_due===BUCKETS.reduce((s,k)=>s+v[k],0n));
  demand(v.total_due===v.opening_due+v.po_due&&v.undated_total===v.opening_due+v.undated_po);
  demand(v.period_paid===v.period_po_paid+v.period_opening_paid);
  COUNTS.forEach(k=>demand(countOK(r[k])));
  return v;
}
function validatePayment(r) {
  demand(METHODS.includes(r.method)&&cents(r.total_paid)===cents(r.po_paid)+cents(r.opening_paid));
}
export function validateDashboard(data,requested) {
  demand(data&&typeof data.business_name==="string"&&data.currency==="MMK"&&typeof data.generated_at==="string"&&validRange(data.start,data.end,data.as_of));
  if(requested)demand(data.start===requested.start&&data.end===requested.end);
  const {summary,suppliers,open_orders:orders,payment_methods:methods,supplier_payment_methods:details}=data;
  demand([suppliers,orders,methods,details].every(Array.isArray));
  validateAmounts(summary);
  cents(summary.excluded_legacy_paid);
  const byId=new Map();
  const poTotals=new Map();
  for(const r of suppliers) {
    demand(Number.isSafeInteger(r.id)&&!byId.has(r.id)&&typeof r.name==="string");
    validateAmounts(r);byId.set(r.id,r);
    poTotals.set(r.id,{...Object.fromEntries(BUCKETS.map(k=>[k,0n])),open_po_count:0,overdue_po_count:0});
  }
  for(const k of AMOUNTS)demand(sum(suppliers,k)===cents(summary[k]));
  for(const k of COUNTS)demand(suppliers.reduce((s,r)=>s+r[k],0)===summary[k]);
  demand(summary.supplier_count===suppliers.length&&summary.outstanding_supplier_count===suppliers.filter(r=>cents(r.total_due)>0n).length&&summary.overdue_supplier_count===suppliers.filter(r=>cents(r.overdue)>0n).length);
  const ids=new Set();
  for(const p of orders) {
    demand(Number.isSafeInteger(p.id)&&!ids.has(p.id)&&byId.has(p.supplier_id)&&p.supplier_name===byId.get(p.supplier_id).name&&["ORDERED","RECEIVED"].includes(p.status)&&dateOK(p.order_date));
    ids.add(p.id);
    demand(p.bucket===bucketFor(p.payment_due_date,data.as_of));
    demand(p.days_overdue===(p.bucket==="overdue"?(Date.parse(data.as_of)-Date.parse(p.payment_due_date))/86400000:0));
    const due=cents(p.due);
    const balance=cents(p.total)-cents(p.paid)-cents(p.allowance)+cents(p.refund);
    demand(due>0n&&due===balance);
    const row=poTotals.get(p.supplier_id);row[p.bucket]+=due;row.open_po_count++;if(p.bucket==="overdue")row.overdue_po_count++;
  }
  for(const r of suppliers) {
    const row=poTotals.get(r.id);
    BUCKETS.forEach(k=>demand(row[k]===cents(r[k])));
    demand(row.open_po_count===r.open_po_count&&row.overdue_po_count===r.overdue_po_count);
  }
  demand(methods.length===METHODS.length&&new Set(methods.map(m=>m.method)).size===METHODS.length);
  methods.forEach(validatePayment);
  const seen=new Set();
  const groupedMethods=new Map(METHODS.map(m=>[m,Object.fromEntries(PAYMENT_FIELDS.map(k=>[k,0n]))]));
  const groupedSuppliers=new Map(suppliers.map(r=>[r.id,Object.fromEntries(PAYMENT_FIELDS.map(k=>[k,0n]))]));
  for(const d of details) {
    validatePayment(d);
    const key=d.supplier_id+":"+d.method;
    demand(byId.has(d.supplier_id)&&d.supplier_name===byId.get(d.supplier_id).name&&!seen.has(key));
    seen.add(key);
    for(const k of PAYMENT_FIELDS){groupedMethods.get(d.method)[k]+=cents(d[k]);groupedSuppliers.get(d.supplier_id)[k]+=cents(d[k]);}
  }
  for(const r of methods)for(const k of PAYMENT_FIELDS)demand(cents(r[k])===groupedMethods.get(r.method)[k]);
  for(const r of suppliers) {
    const v=groupedSuppliers.get(r.id);
    demand(v.po_paid===cents(r.period_po_paid)&&v.opening_paid===cents(r.period_opening_paid)&&v.total_paid===cents(r.period_paid));
  }
  demand(sum(methods,"po_paid")===cents(summary.period_po_paid)&&sum(methods,"opening_paid")===cents(summary.period_opening_paid)&&sum(methods,"total_paid")===cents(summary.period_paid));
  return data;
}
export function filterSuppliers(rows,search,filter) {
  const q=search.trim().toLowerCase();
  return rows.filter(s=>s.name.toLowerCase().includes(q)&&(filter==="all"||filter==="outstanding"&&cents(s.total_due)>0n||filter==="overdue"&&cents(s.overdue)>0n||filter==="unverified"&&s.unverified_po_count>0))
    .sort((a,b)=>{const x=cents(a.total_due),y=cents(b.total_due);return x===y?a.name.localeCompare(b.name):x>y?-1:1;});
}
// Excel supports 15 significant digits. Preserve exceptionally large totals as
// decimal text instead of silently rounding them; normal MMK cells are numeric.
export function excelAmount(value) {
  const n=cents(value);
  return n<=999999999999999n?Number(n)/100:value;
}
export const methodsText={CASH:["Cash","ငွေသား"],BANK:["Bank transfer","ဘဏ်ငွေလွှဲ"],KPAY:["KPay","KPay"],AYA_PAY:["AYA Pay","AYA Pay"],CARD:["Card","ကတ်"],OTHER:["Other","အခြား"],UNKNOWN:["Unknown","မသိရသေး"]};
export const bucketText={overdue:["Overdue","ရက်ကျော်"],due_today:["Due today","ယနေ့ပေးရန်"],upcoming:["Upcoming","ရက်မကျော်သေး"],undated_po:["No due date","သတ်မှတ်ရက်မရှိ"]};
