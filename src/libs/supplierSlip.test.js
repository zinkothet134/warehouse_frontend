import test from "node:test";
import assert from "node:assert/strict";
import {buildSupplierSlip} from "./supplierSlip.js";

const day="2026-12-09";
function report(){
  return {
    scope:"selected", selected_po_ids:[4,5], includes_paper_balance:false,
    supplier:{id:1,name:"Demo Supplier"}, business_name:"ကိုသက်+မခိုင်",
    generated_at:"2026-12-30T23:24:21.284849+06:30",start:day,end:day,
    summary:{opening:"0.00",purchases:"10999998.60",payments:"5999998.00",po_payments:"5999998.00",paper_payments:"0.00",legacy_paid:"0.00",paper_adjustments:"0.00",allowances:"5000000.00",refunds:"0.00",closing:"0.60",current_due:"0.60",current_po_due:"0.60",current_opening_due:"0.00"},
    orders:[
      {id:4,date:day,status:"RECEIVED",total:"999998.60",paid:"999998.00",allowance:"0.00",refund:"0.00",current_due:"0.60",items:[{name:"Sogolite K10",sku:"INTERNAL-SKU-A",quantity:10,unit_cost:"99999.86",line_total:"999998.60"}]},
      {id:5,date:day,status:"RECEIVED",total:"10000000.00",paid:"5000000.00",allowance:"5000000.00",refund:"0.00",current_due:"0.00",items:[{name:"Micron ဖိနပ်",sku:"INTERNAL-SKU-B",quantity:100,unit_cost:"100000.00",line_total:"10000000.00"}]}
    ],
    events:[
      {kind:"PO_PAYMENT",date:day,delta:"-999998.00",po_id:4,method:"CASH",payment_id:1,proof_kind:"po",proof_available:true,reference:"PRIVATE-BANK-REF"},
      {kind:"PURCHASE",date:day,delta:"999998.60",po_id:4},
      {kind:"PO_PAYMENT",date:day,delta:"-5000000.00",po_id:5,method:"BANK",payment_id:2,proof_kind:"po",proof_available:false},
      {kind:"PURCHASE",date:day,delta:"10000000.00",po_id:5},
      {kind:"RETURN_ALLOWANCE",date:day,delta:"-5000000.00",po_id:5}
    ],unverified:[],excluded_payments:[],future_event_count:0,balance_mismatch:false,
  };
}

test("compact slip preserves exact 0.60 balance and reduction without duplicate internal rows",()=>{
  const r=report();const slip=buildSupplierSlip(r,"my");
  assert.equal(slip.due,"0.60");
  assert.deepEqual(slip.summary.map(r=>r[1]),["10,999,998.60","-5,999,998","-5,000,000"]);
  assert.equal(slip.purchases.length,2);
  assert.equal(slip.transactions.length,3);
  assert.equal(slip.purchases[0][3],"99,999.86");
  assert.equal(slip.issued,"30/12/2026");
  assert.equal(slip.dates,"09/12/2026");
  assert.match(slip.scope,/PO/);
  assert.equal(r.events.length,5);
});
test("share model has no private screenshot references and uses product names",()=>{
  const slip=buildSupplierSlip(report());
  const json=JSON.stringify(slip);
  assert.ok(!json.includes("PRIVATE-BANK-REF"));
  assert.ok(!json.includes("proof_available"));
  assert.ok(!json.includes("INTERNAL-SKU"));
  assert.ok(json.includes("Sogolite K10"));
});
test("paper ledger and prior payments shown only when nonzero, no double counting",()=>{
  const r=report();r.includes_paper_balance=true;
  Object.assign(r.summary,{paper_adjustments:"4000.00",paper_payments:"1000.00",payments:"6000998.00",closing:"3000.60",current_due:"3000.60",current_opening_due:"3000.00"});
  r.events.push({kind:"PAPER_ADJUSTMENT",date:day,delta:"4000.00"},{kind:"OPENING_PAYMENT",date:day,delta:"-1000.00",payment_id:3,method:"KPAY",proof_available:true,proof_kind:"opening"});
  const slip=buildSupplierSlip(r);
  assert.equal(slip.due,"3,000.60");
  assert.equal(slip.transactions.length,5);
  assert.match(slip.scope,/Paper balance included/);
  assert.deepEqual(slip.summary.map(r=>r[1]),["10,999,998.60","-6,000,998","4,000","-5,000,000"]);
});
test("period statement does not duplicate old outstanding inventory as new purchases",()=>{
  const r=report();r.scope="period";r.selected_po_ids=[];r.includes_paper_balance=true;
  r.orders.push({...r.orders[0],id:3,date:"2026-12-08"});
  Object.assign(r.summary,{opening:"1000.00",closing:"1000.60",current_due:"2000.60",current_po_due:"2000.60"});
  const slip=buildSupplierSlip(r);
  assert.equal(slip.purchases.length,2);
  assert.equal(slip.due,"1,000.60");
  assert.equal(slip.currentDue[1],"2,000.60");
});
test("incorrect detail totals are blocked instead of printing misleading values",()=>{
  let r=report();r.orders[0].items[0].quantity=1;assert.throws(()=>buildSupplierSlip(r),/reconcile/);
  r=report();r.orders.shift();assert.throws(()=>buildSupplierSlip(r),/Missing purchase/);
});
test("non-zero discrepancies, unverified or future records retain warnings",()=>{
  const r=report();r.balance_mismatch=true;r.future_event_count=1;r.summary.current_due="1.00";r.summary.current_po_due="1.00";
  const slip=buildSupplierSlip(r);
  assert.equal(slip.due,"1");
  assert.ok(slip.summary.some(row=>row[1]==="0.60"));
  assert.equal(slip.warnings.length,2);
});
test("old period with no purchases still shows payment and correct balance",()=>{
  const r=report();r.scope="period";r.selected_po_ids=[];r.includes_paper_balance=true;
  r.orders=[r.orders[0]];r.events=[r.events[0]];
  Object.assign(r.summary,{opening:"999998.60",purchases:"0.00",payments:"999998.00",po_payments:"999998.00",allowances:"0.00",closing:"0.60",current_due:"0.60",current_po_due:"0.60"});
  const slip=buildSupplierSlip(r);
  assert.equal(slip.purchases.length,0);
  assert.equal(slip.transactions.length,1);
  assert.equal(slip.due,"0.60");
});

import {renderSupplierSlipPNG} from "./supplierSlipCanvas.js";
test("canvas uses same compact values and never draws private transfer identifiers",()=>{
  const slip=buildSupplierSlip(report(),"en");
  const rendered=[];
  const context={font:"",fillStyle:"",textAlign:"",textBaseline:"",fillRect(){},measureText(t){return {width:[...t].length*15}},fillText(t,x,y){rendered.push({t,x,y})}};
  const canvas={width:0,height:0,getContext(){return context}};
  renderSupplierSlipPNG(canvas,slip);
  assert.equal(canvas.width,1080);
  assert.ok(canvas.height>0&&canvas.height<=12000);
  assert.ok(rendered.some(r=>r.t==="0.60 MMK"));
  assert.ok(rendered.some(r=>r.t==="-5,000,000"));
  assert.ok(rendered.every(r=>!r.t.includes("PRIVATE-BANK-REF")));
});
