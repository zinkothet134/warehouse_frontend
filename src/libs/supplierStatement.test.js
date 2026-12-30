import test from "node:test";
import assert from "node:assert/strict";
import { cents, money, dateRange, todayMyanmar, validateStatement } from "./supplierStatement.js";
const start="2026-12-17", end="2026-12-30";
function report() {
  return {supplier:{id:1,name:"Supplier"},business_name:"CHUE",generated_at:"2026-12-30T21:00:00+06:30",start,end,
    summary:{opening:"50000.00",purchases:"10002.50",payments:"7000.50",po_payments:"2000.50",paper_payments:"5000.00",legacy_paid:"0.00",paper_adjustments:"0.00",allowances:"0.00",refunds:"0.00",closing:"53002.00",current_due:"53002.00",current_po_due:"8002.00",current_opening_due:"45000.00"},
    events:[{kind:"PURCHASE",date:end,delta:"10002.50"},{kind:"PO_PAYMENT",date:end,delta:"-2000.50",payment_id:1,proof_kind:"po",proof_available:false},{kind:"OPENING_PAYMENT",date:end,delta:"-5000.00",payment_id:1,proof_kind:"opening",proof_available:true}],
    orders:[],unverified:[],excluded_payments:[],future_event_count:0,balance_mismatch:false};
}
test("currency avoids float rounding and preserves cents",()=>{assert.equal(cents("9007199254740993.11"),900719925474099311n);assert.equal(money("123456.12"),"123,456.12 MMK");assert.equal(money("-100.00"),"−100 MMK");});
test("missing or malformed currency fails closed",()=>{for(const v of [undefined,null,"123.001","NaN",1.2,"1e2"])assert.throws(()=>money(v));});
test("Yangon local midnight and inclusive 14 day window",()=>{const now=new Date("2026-12-29T18:00:00Z");assert.equal(todayMyanmar(now),end);assert.deepEqual(dateRange(14,now),{start,end});});
test("balanced report accepted",()=>{const r=report();assert.equal(validateStatement(r,1,start,end),r);});
test("reject bad balances, dates, totals and mixed suppliers",()=>{assert.throws(()=>validateStatement(report(),2,start,end));assert.throws(()=>validateStatement(report(),1,"2026-12-18",end));for(const key of ["closing","current_due","payments","po_payments"]){const r=report();r.summary[key]="0.00";assert.throws(()=>validateStatement(r,1,start,end));}});
test("reject missing payment proof metadata and inconsistent movements",()=>{let r=report();r.events[1].proof_kind="opening";assert.throws(()=>validateStatement(r,1,start,end));r=report();r.events[2].delta="-1.00";assert.throws(()=>validateStatement(r,1,start,end));});

import {validateSelectedStatement,validateChoices,filterChoices} from "./supplierStatement.js";
function selectedReport() {
  const r=report();
  r.scope="selected";r.selected_po_ids=[8];r.includes_paper_balance=false;
  r.summary={opening:"0.00",purchases:"10002.50",payments:"2000.50",po_payments:"2000.50",paper_payments:"0.00",legacy_paid:"0.00",paper_adjustments:"0.00",allowances:"0.00",refunds:"0.00",closing:"8002.00",current_due:"8002.00",current_po_due:"8002.00",current_opening_due:"0.00"};
  r.events=r.events.slice(0,2).map(e=>({...e,po_id:8}));
  r.orders=[{id:8,status:"RECEIVED",total:"10002.50",paid:"2000.50",allowance:"0.00",refund:"0.00",current_due:"8002.00",items:[]}];
  return r;
}
test("selected statement only accepts exactly the requested PO ids",()=>{
  const r=selectedReport();assert.equal(validateSelectedStatement(r,1,[8],false),r);
  assert.throws(()=>validateSelectedStatement(r,1,[9],false));
  assert.throws(()=>validateSelectedStatement(r,1,[8,8],false));
  assert.throws(()=>validateSelectedStatement(r,1,[],false));
  r.events[1].po_id=9;assert.throws(()=>validateSelectedStatement(r,1,[8],false));
});
test("selected statement prevents unexpected paper balance and mismatched payable",()=>{
  let r=selectedReport();assert.throws(()=>validateSelectedStatement(r,1,[8],true));
  r.orders[0].current_due="999.00";assert.throws(()=>validateSelectedStatement(r,1,[8],false));
  r=selectedReport();r.includes_paper_balance=true;
  assert.throws(()=>validateSelectedStatement(r,1,[8],false));
});
test("paper ledger explicitly included only on request",()=>{
  const r=selectedReport();r.includes_paper_balance=true;
  Object.assign(r.summary,{paper_adjustments:"1000.00",paper_payments:"100.00",payments:"2100.50",closing:"8902.00",current_due:"8902.00",current_opening_due:"900.00"});
  r.events.push({kind:"PAPER_ADJUSTMENT",date:end,delta:"1000.00"},{kind:"OPENING_PAYMENT",date:end,delta:"-100.00",payment_id:22,proof_kind:"opening",proof_available:false});
  assert.equal(validateSelectedStatement(r,1,[8],true),r);
});
test("choice search retains all 129 POs and distinguishes verified status",()=>{
  const rows=Array.from({length:129},(_,i)=>({id:i+1,date:"2026-12-30",status:"RECEIVED",verified:i!==0,selectable:i!==0,total:"100.00",current_due:i===0?null:"100.00",products:["Shoe "+(i+1)+" · SKU-"+(i+1)]}));
  assert.equal(validateChoices({supplier_id:1,orders:rows},1).length,129);
  assert.equal(filterChoices(rows,"PO #129").length,1);
  assert.equal(filterChoices(rows,"SKU-129")[0].id,129);
  assert.equal(filterChoices(rows,"").length,129);
  rows[0].selectable=true;assert.throws(()=>validateChoices({supplier_id:1,orders:rows},1));
});
test("selected report rejects inconsistent individual PO purchase/payment totals",()=>{
  let r=selectedReport();r.orders[0].paid="1000.00";assert.throws(()=>validateSelectedStatement(r,1,[8],false));
  r=selectedReport();r.orders[0].total="10000.00";assert.throws(()=>validateSelectedStatement(r,1,[8],false));
});
