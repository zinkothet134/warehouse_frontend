import test from "node:test";
import assert from "node:assert/strict";
import {AMOUNTS,METHODS,cents,money,periodFor,validRange,bucketFor,validateDashboard,filterSuppliers,excelAmount} from "./supplierPayableDashboard.js";
import {reportSections,reportMeta,buildPayableWorkbook} from "./supplierPayableExport.js";
const zero=Object.fromEntries(AMOUNTS.map(k=>[k,"0.00"]));
const first={id:1,name:"=Supplier One",...zero,opening_due:"4000.00",po_due:"18004.50",total_due:"22004.50",overdue:"8002.00",undated_po:"10002.50",undated_total:"14002.50",period_po_paid:"2000.50",period_opening_paid:"1000.00",period_paid:"3000.50",unverified_po_count:1,open_po_count:2,overdue_po_count:1};
const second={id:2,name:"Supplier Two",...zero,unverified_po_count:0,open_po_count:0,overdue_po_count:0};
const summary={...Object.fromEntries(AMOUNTS.map(k=>[k,first[k]])),unverified_po_count:1,open_po_count:2,overdue_po_count:1,supplier_count:2,outstanding_supplier_count:1,overdue_supplier_count:1,excluded_legacy_paid:"100.00"};
const methods=METHODS.map(method=>({method,po_paid:method==="KPAY"?"2000.50":"0.00",opening_paid:method==="BANK"?"1000.00":"0.00",total_paid:method==="KPAY"?"2000.50":method==="BANK"?"1000.00":"0.00"}));
const orders=[
  {id:1,supplier_id:1,supplier_name:first.name,order_date:"2026-12-01",payment_due_date:"2026-12-28",status:"RECEIVED",bucket:"overdue",days_overdue:3,total:"10002.50",paid:"2000.50",allowance:"0.00",refund:"0.00",due:"8002.00"},
  {id:2,supplier_id:1,supplier_name:first.name,order_date:"2026-12-01",payment_due_date:null,status:"ORDERED",bucket:"undated_po",days_overdue:0,total:"10002.50",paid:"0.00",allowance:"0.00",refund:"0.00",due:"10002.50"},
];
const fixture={business_name:"CHUE Test",as_of:"2026-12-31",generated_at:"2026-12-31T12:00:00+06:30",start:"2026-12-01",end:"2026-12-31",currency:"MMK",summary,suppliers:[first,second],open_orders:orders,payment_methods:methods,supplier_payment_methods:methods.filter(r=>cents(r.total_paid)>0n).map(r=>({...r,supplier_id:1,supplier_name:first.name}))};
const clone=()=>structuredClone(fixture);
test("amounts preserve exact cents and huge balances",()=>{assert.equal(cents("9999999999999999.99"),999999999999999999n);assert.equal(money("10002.50"),"10,002.50");assert.throws(()=>cents("1.1"));assert.throws(()=>cents("-0.01"));});
test("Myanmar week starts Monday, period is limited to 366 inclusive days",()=>{assert.deepEqual(periodFor("week","2026-12-31"),{start:"2026-12-28",end:"2026-12-31"});assert.deepEqual(periodFor("month","2026-12-31"),{start:"2026-12-01",end:"2026-12-31"});assert.equal(validRange("2026-12-01","2026-12-31","2026-12-31"),true);assert.equal(validRange("2026-02-30","2026-03-01","2026-12-31"),false);assert.equal(validRange("2025-01-01","2026-12-31","2026-12-31"),false);assert.equal(validRange("2026-12-31","2027-01-01","2026-12-31"),false);});
test("due-date buckets do not infer a deadline for undated POs",()=>{assert.equal(bucketFor(null,"2026-12-31"),"undated_po");assert.equal(bucketFor("2026-12-31","2026-12-31"),"due_today");assert.equal(bucketFor("2027-01-01","2026-12-31"),"upcoming");assert.equal(bucketFor("2026-12-30","2026-12-31"),"overdue");});
test("reconciles all supplier, PO and method totals",()=>assert.equal(validateDashboard(fixture,{start:fixture.start,end:fixture.end}),fixture));
test("rejects overstated totals, undated classified as overdue, and duplicate POs",()=>{const a=clone();a.summary.total_due="22005.50";assert.throws(()=>validateDashboard(a));const b=clone();b.open_orders[1].bucket="overdue";assert.throws(()=>validateDashboard(b));const c=clone();c.open_orders.push(c.open_orders[0]);assert.throws(()=>validateDashboard(c));});
test("rejects missing or double-counted payment allocations",()=>{const a=clone();a.payment_methods[0].total_paid="1000.00";assert.throws(()=>validateDashboard(a));const b=clone();b.supplier_payment_methods=[];assert.throws(()=>validateDashboard(b));const c=clone();c.supplier_payment_methods.push(c.supplier_payment_methods[0]);assert.throws(()=>validateDashboard(c));});
test("supplier filters find by name and overdue status without mutating report",()=>{assert.equal(filterSuppliers(fixture.suppliers,"one","overdue").length,1);assert.equal(filterSuppliers(fixture.suppliers,"two","outstanding").length,0);assert.equal(filterSuppliers(fixture.suppliers,"","all").length,2);assert.equal(fixture.suppliers.length,2);});
test("exports contain all five sections and unverified/excluded metadata",()=>{const tabs=reportSections(fixture,"my");assert.deepEqual(tabs.map(t=>t.sheet),["Summary","Suppliers","Open POs","Payment methods","Supplier by method"]);assert.equal(tabs[1].rows.length,2);assert.equal(tabs[2].rows.length,2);assert.ok(reportMeta(fixture,"en").some(x=>x.includes("Unverified")));});
test("normal Excel currency is numeric; unusually large values retain exact text",()=>{assert.equal(excelAmount("10002.50"),10002.5);assert.equal(excelAmount("123456789012345.67"),"123456789012345.67");});
test("Excel workbook includes correct amounts, stays formula-safe and opens on readback",async()=>{
  const book=await buildPayableWorkbook(fixture,"en"),bytes=await book.xlsx.writeBuffer();
  const module=await import("exceljs");const ExcelJS=module.default||module;
  const reopened=new ExcelJS.Workbook();await reopened.xlsx.load(bytes);
  assert.equal(reopened.worksheets.length,5);
  const sheet=reopened.getWorksheet("Suppliers");
  const row=sheet.getRow(reportMeta(fixture,"en").length+2);
  assert.equal(row.getCell(1).value,"=Supplier One");
  assert.equal(row.getCell(1).type,ExcelJS.ValueType.String);
  assert.equal(row.getCell(4).value,22004.5);
  assert.equal(row.getCell(5).value,8002);
});
test("exports are not silently limited to the first 100 suppliers or POs",()=>{
  const data=clone();data.suppliers=Array.from({length:140},(_,i)=>({...second,id:i+1,name:"Shop "+i}));data.open_orders=Array.from({length:130},(_,i)=>({...orders[0],id:i+1}));
  const sections=reportSections(data,"en");assert.equal(sections[1].rows.length,140);assert.equal(sections[2].rows.length,130);
});
