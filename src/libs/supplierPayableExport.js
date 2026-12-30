import {excelAmount,methodsText,bucketText,money} from "./supplierPayableDashboard.js";
const pick=(pair,lang)=>pair[lang==="my"?1:0];
export function reportSections(data,language) {
  const t=(en,my)=>language==="my"?my:en;
  const m=(key,en,my,width=19)=>({key,label:t(en,my),width,type:"money"});
  const c=(key,en,my,width=20)=>({key,label:t(en,my),width,type:"text"});
  const n=(key,en,my,width=13)=>({key,label:t(en,my),width,type:"number"});
  const valueLabel=t("Amount (MMK)","ငွေပမာဏ (ကျပ်)");
  const s=data.summary;
  const summaryRows=[
    [t("Known outstanding","စုစုပေါင်း ပေးရန်ကျန်ငွေ"),s.total_due],
    [t("Verified PO payable","ကုန်မှာစာ ပေးရန်ငွေ"),s.po_due],
    [t("Opening payable (no due date)","စာရင်းဟောင်း ပေးရန်ငွေ (ရက်မရှိ)"),s.opening_due],
    [t("Overdue","ရက်ကျော် ပေးရန်ငွေ"),s.overdue],
    [t("Due today","ယနေ့ ပေးရန်ငွေ"),s.due_today],
    [t("Upcoming","ရက်မကျော်သေး"),s.upcoming],
    [t("POs without due date","သတ်မှတ်ရက်မရှိသော ကုန်မှာစာ"),s.undated_po],
    [t("Total without due date","သတ်မှတ်ရက်မရှိသော စုစုပေါင်း"),s.undated_total],
    [t("Recorded payments during period","ရွေးထားသောကာလ ပေးချေငွေ"),s.period_paid],
    [t("PO payments during period","ကာလအတွင်း ကုန်မှာစာ ပေးချေငွေ"),s.period_po_paid],
    [t("Opening payments during period","ကာလအတွင်း စာရင်းဟောင်း ပေးချေငွေ"),s.period_opening_paid],
    [t("Historical acknowledgements excluded","မပါဝင်သော ယခင်ပေးချေပြီးငွေ"),s.excluded_legacy_paid],
  ].map(([label,value])=>({label,value}));
  return [
    {sheet:"Summary",title:t("Payable summary","ပေးရန်ကျန်ငွေ အနှစ်ချုပ်"),columns:[c("label","Description","အကြောင်းအရာ",54),{key:"value",label:valueLabel,width:25,type:"money"}],rows:summaryRows},
    {sheet:"Suppliers",title:t("Supplier balances","ပေးသွင်းသူအလိုက် ပေးရန်ကျန်ငွေ"),
      columns:[c("name","Supplier","ပေးသွင်းသူ",30),m("opening_due","Opening","စာရင်းဟောင်း"),m("po_due","PO payable","ကုန်မှာစာ"),m("total_due","Total due","ပေးရန်ကျန်"),m("overdue","Overdue","ရက်ကျော်"),m("due_today","Due today","ယနေ့ပေးရန်"),m("upcoming","Upcoming","ရက်မကျော်သေး"),m("undated_total","No due date","ရက်မရှိ"),m("period_paid","Period paid","ကာလပေးချေငွေ"),n("unverified_po_count","Unverified POs","မစစ်ရသေးသော PO",16)],rows:data.suppliers},
    {sheet:"Open POs",title:t("Outstanding PO details","ပေးရန်ကျန် ကုန်မှာစာများ"),
      columns:[n("id","PO #","ကုန်မှာစာ #"),c("supplier_name","Supplier","ပေးသွင်းသူ",28),c("order_date","Order date","မှာယူရက်",16),c("payment_due_date","Payment due","ပေးရန်ရက်",18),c("bucket_label","Due status","ပေးရန်အခြေအနေ",18),n("days_overdue","Days overdue","ရက်ကျော်",14),m("total","PO total","ကုန်မှာစာတန်ဖိုး"),m("paid","Paid","ပေးပြီး"),m("allowance","Return allowance","လျှော့ငွေ"),m("refund","Refund received","ပြန်ရငွေ"),m("due","Outstanding","ပေးရန်ကျန်")],rows:data.open_orders.map(p=>({...p,bucket_label:pick(bucketText[p.bucket],language)}))},
    {sheet:"Payment methods",title:t("Payment methods — selected period","ငွေပေးချေမှုနည်းလမ်းအလိုက်"),
      columns:[c("label","Method","ငွေပေးချေမှုနည်းလမ်း",25),m("po_paid","PO payments","ကုန်မှာစာပေးချေငွေ"),m("opening_paid","Opening payments","စာရင်းဟောင်းပေးချေငွေ"),m("total_paid","Total paid","စုစုပေါင်းပေးချေငွေ")],rows:data.payment_methods.map(r=>({...r,label:pick(methodsText[r.method],language)}))},
    {sheet:"Supplier by method",title:t("Payment methods by supplier — selected period","ပေးသွင်းသူနှင့် ငွေပေးချေမှုနည်းလမ်းအလိုက်"),
      columns:[c("supplier_name","Supplier","ပေးသွင်းသူ",30),c("label","Method","ငွေပေးချေမှုနည်းလမ်း",25),m("po_paid","PO payments","ကုန်မှာစာပေးချေငွေ"),m("opening_paid","Opening payments","စာရင်းဟောင်းပေးချေငွေ"),m("total_paid","Total paid","စုစုပေါင်းပေးချေငွေ")],rows:data.supplier_payment_methods.map(r=>({...r,label:pick(methodsText[r.method],language)}))},
  ];
}
export function reportMeta(data,language) {
  const t=(en,my)=>language==="my"?my:en;
  return [
    data.business_name,
    t("Supplier Payable Dashboard (MMK)","ပေးသွင်းသူ ပေးရန်ကျန်ငွေစာရင်း (ကျပ်)"),
    t("Current balances on ","လက်ရှိစာရင်း ရက်စွဲ ")+data.as_of+" · "+t("Payments ","ပေးချေမှု ")+data.start+" — "+data.end,
    t("Generated: ","ထုတ်ယူချိန်: ")+data.generated_at,
    t("Unverified POs excluded from known payable: ","ပေးရန်ငွေတွင် မပါဝင်သော မစစ်ဆေးရသေးသည့် PO: ")+data.summary.unverified_po_count,
    t("Opening balance and POs without a payment due date are not overdue. Payment totals exclude legacy acknowledgements and are gross payments, not net of refunds.",
      "စာရင်းဟောင်းနှင့် ရက်မသတ်မှတ်သည့် PO များကို ရက်ကျော်စာရင်းတွင် မထည့်ပါ။ ပေးချေငွေတွင် ယခင်ပေးပြီးဟု မှတ်သားခဲ့သောငွေ မပါဝင်ပါ။ ပြန်ရငွေ မနုတ်ထားသော ပေးချေငွေဖြစ်ပါသည်။"),
    t("Full tenant report; table searches do not filter exports. Extremely large amounts may be stored as decimal text in Excel to preserve precision.",
      "လုပ်ငန်း၏ စာရင်းအပြည့်အစုံဖြစ်ပါသည်။ ရှာဖွေမှုများကြောင့် ထုတ်ယူစာရင်း မပြောင်းပါ။ အလွန်ကြီးသော ငွေပမာဏများကို တိကျမှုအတွက် Excel တွင် စာသားအဖြစ် သိမ်းထားနိုင်ပါသည်။"),
  ];
}
export function printCell(row,column) {
  const value=row[column.key];
  return column.type==="money"?money(value):value??"—";
}
export async function buildPayableWorkbook(data,language) {
  const module=await import("exceljs");
  const ExcelJS=module.default||module;
  const book=new ExcelJS.Workbook();
  book.creator=data.business_name;
  for(const section of reportSections(data,language)) {
    const sheet=book.addWorksheet(section.sheet);
    const cols=section.columns;
    sheet.columns=cols.map(col=>({width:col.width}));
    const meta=reportMeta(data,language);
    meta.forEach((line,index)=>{
      const row=sheet.addRow([line]);
      if(cols.length>1)sheet.mergeCells(index+1,1,index+1,cols.length);
      row.getCell(1).alignment={wrapText:true,vertical:"middle"};
      row.getCell(1).font={bold:index<2,color:{argb:"FF173E35"}};
      row.height=index>=5?(cols.length<=2?60:42):24;
    });
    const header=sheet.addRow(cols.map(col=>col.label));
    header.height=36;
    header.eachCell(cell=>{cell.font={bold:true,color:{argb:"FFFFFFFF"}};cell.fill={type:"pattern",pattern:"solid",fgColor:{argb:"FF16473C"}};cell.alignment={wrapText:true,vertical:"middle"};});
    for(const item of section.rows) {
      const row=sheet.addRow(cols.map(col=>col.type==="money"?excelAmount(item[col.key]):item[col.key]??""));
      cols.forEach((col,index)=>{
        const cell=row.getCell(index+1);
        if(col.type==="money"&&typeof cell.value==="number")cell.numFmt="#,##0.00";
        cell.alignment={vertical:"middle",wrapText:col.type==="text"};
      });
    }
    sheet.views=[{state:"frozen",ySplit:header.number}];
    if(section.rows.length)sheet.autoFilter={from:{row:header.number,column:1},to:{row:header.number,column:cols.length}};
  }
  return book;
}
export async function downloadPayableWorkbook(data,language) {
  const book=await buildPayableWorkbook(data,language);
  const bytes=await book.xlsx.writeBuffer();
  const url=URL.createObjectURL(new Blob([bytes],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"}));
  const a=document.createElement("a");a.href=url;a.download="CHUE-Supplier-Payables-"+data.as_of+".xlsx";
  document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
}
