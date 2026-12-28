/**
 * Excel reports for the current django-tenants store.
 * API calls deliberately use the authenticated Axios client (no hardcoded host).
 * All pages are fetched; missing pages produce errors rather than partial reports.
 */
import api from "../libs/api";
import { openingCents, sumOpeningCents } from "../libs/openingPayables";

const PAGE_LIMIT = 250;

export const cents = (value) => {
  const amount = Number(value);
  return Number.isFinite(amount) ? Math.round(amount * 100) : 0;
};

const amount = (value) => (value === null || value === undefined || value === "" ? null : cents(value) / 100);
const str = (value) => (value === null || value === undefined ? "" : String(value));

export async function fetchAllPages(path, pageSize = 100) {
  const records = [];
  for (let page = 1; page <= PAGE_LIMIT; page += 1) {
    const response = await api.get(path, { params: { page, page_size: pageSize } });
    const data = response.data;
    if (Array.isArray(data)) {
      if (page !== 1) throw new Error(`Unexpected unpaginated response from ${path}`);
      return data;
    }
    if (!data || !Array.isArray(data.results)) {
      throw new Error(`Invalid paginated response from ${path}`);
    }
    records.push(...data.results);
    if (!data.next) {
      if (typeof data.count === "number" && data.count > records.length) {
        throw new Error(`Incomplete download: ${records.length} of ${data.count} records from ${path}`);
      }
      return records;
    }
    if (data.results.length === 0) throw new Error(`Unexpected empty pagination page from ${path}`);
  }
  throw new Error(`Report is too large (${PAGE_LIMIT} pages). Use a server-side export for this dataset.`);
}

export async function fetchFinanceSnapshot() {
  const [orders, purchases, customers, suppliers] = await Promise.all([
    fetchAllPages("sales/orders/", 100),
    fetchAllPages("purchasing/purchase-orders/", 50),
    fetchAllPages("sales/customers/", 100),
    fetchAllPages("purchasing/suppliers/", 100),
  ]);
  return { orders, purchases, customers, suppliers };
}

export function outstandingBalance(item) {
  if (item.payment_status === "UNVERIFIED" || item.balance_due === null || item.balance_due === undefined) return null;
  return amount(item.balance_due);
}

export function summariseFinances({ orders, purchases, customers = [], suppliers = [] }) {
  const today = new Date();
  const localToday = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
  const sales = orders.filter((order) => order.status === "COMPLETED");
  const buying = purchases.filter((order) => ["ORDERED", "RECEIVED"].includes(order.status));
  // Never show an incomplete sum as a trustworthy financial KPI.
  const missing = [...sales, ...buying].filter((row) =>
    row.payment_status !== "UNVERIFIED" && (row.balance_due === null || row.balance_due === undefined)
  );
  if (missing.length) throw new Error(`${missing.length} records lack balance_due. Verify the sales/purchasing API versions.`);
  const getOutstanding = (row) => outstandingBalance(row);
  const receivables = sales.filter((row) => getOutstanding(row) !== null && cents(getOutstanding(row)) > 0);
  const payables = buying.filter((row) => getOutstanding(row) !== null && cents(getOutstanding(row)) > 0);
  const customerOpeningCents = sumOpeningCents(customers);
  const supplierOpeningCents = sumOpeningCents(suppliers);
  const customerCents = receivables.reduce((sum, row) => sum + cents(getOutstanding(row)), customerOpeningCents);
  const supplierCents = payables.reduce((sum, row) => sum + cents(getOutstanding(row)), supplierOpeningCents);
  const overdueCustomers = receivables.filter((row) => row.payment_due_date && row.payment_due_date < localToday);
  const overdueSuppliers = payables.filter((row) => row.payment_due_date && row.payment_due_date < localToday);
  const overdueCustomerCents = overdueCustomers.reduce((sum, row) => sum + cents(getOutstanding(row)), 0);
  const overdueSupplierCents = overdueSuppliers.reduce((sum, row) => sum + cents(getOutstanding(row)), 0);
  return {
    customerOpening: customerOpeningCents / 100,
    supplierOpening: supplierOpeningCents / 100,
    customerOutstanding: customerCents / 100,
    supplierOutstanding: supplierCents / 100,
    netPosition: (customerCents - supplierCents) / 100,
    overdueCustomerAmount: overdueCustomerCents / 100,
    overdueSupplierAmount: overdueSupplierCents / 100,
    overdueCustomerCount: overdueCustomers.length,
    overdueSupplierCount: overdueSuppliers.length,
    unverifiedSales: sales.filter((row) => row.payment_status === "UNVERIFIED").length,
    unverifiedPurchases: buying.filter((row) => row.payment_status === "UNVERIFIED").length,
    dueCustomers: receivables.sort((a, b) => cents(getOutstanding(b)) - cents(getOutstanding(a))).slice(0, 5),
    dueSuppliers: payables.sort((a, b) => cents(getOutstanding(b)) - cents(getOutstanding(a))).slice(0, 5),
  };
}

function columnsFor(headers) {
  return headers.map(([key, title, width, isMoney]) => ({ key, header: title, width: width || 20, isMoney: Boolean(isMoney) }));
}

function sheet(book, name, headers, rows) {
  const ws = book.addWorksheet(name.slice(0, 31), { views: [{ state: "frozen", ySplit: 1 }] });
  const colDefs = columnsFor(headers);
  ws.columns = colDefs.map(({ key, header, width }) => ({ key, header, width }));
  ws.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
  ws.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF17365D" } };
  ws.getRow(1).height = 26;
  ws.getRow(1).alignment = { vertical: "middle", wrapText: true };
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: colDefs.length } };
  rows.forEach((r) => ws.addRow(r));
  colDefs.forEach((col, index) => {
    const excelCol = ws.getColumn(index + 1);
    if (col.isMoney) excelCol.numFmt = '#,##0.00;[Red](#,##0.00)';
    // Identifiers, phone numbers, and SKUs stay text (leading zeros preserved).
    if (col.key.includes("phone") || col.key.includes("sku") || col.key === "reference") excelCol.numFmt = "@";
  });
  return ws;
}

const h = {
  orders: [
    ["order_id", "Sale ID", 12], ["created_at", "Date / time", 25], ["order_type", "Sale type", 15],
    ["customer", "Customer", 28], ["phone", "Customer phone", 22], ["status", "Order status", 16],
    ["total", "Total (MMK)", 20, true], ["paid", "Paid (MMK)", 20, true], ["balance", "Balance (MMK)", 20, true],
    ["payment_status", "Payment status", 18], ["due_date", "Due date", 18],
    ["payment_method", "Payment method", 18], ["cashier", "Cashier", 18], ["notes", "Notes", 35],
  ],
  orderItems: [
    ["order_id", "Sale ID", 12], ["sku", "SKU", 26], ["product", "Product", 30], ["quantity", "Qty", 10],
    ["unit_price", "Unit price (MMK)", 22, true], ["line_total", "Line total (MMK)", 22, true],
  ],
  payments: [
    ["order_id", "Sale ID", 12], ["created_at", "Collected on", 25], ["amount", "Amount (MMK)", 20, true],
    ["method", "Payment method", 18], ["source", "Source", 15], ["received_by", "Received by", 20],
    ["reference", "Reference", 40], ["notes", "Notes", 35],
  ],
  purchasing: [
    ["po_id", "Purchase ID", 14], ["order_date", "Date", 25], ["supplier", "Supplier", 28],
    ["status", "PO status", 16], ["total", "PO total (MMK)", 22, true],
    ["paid", "Paid (MMK)", 22, true], ["balance", "Balance (MMK)", 22, true],
    ["payment_status", "Payment status", 18], ["due_date", "Payment due date", 20],
    ["delivery", "Expected delivery", 21], ["notes", "Notes", 38],
  ],
  purchaseItems: [
    ["po_id", "Purchase ID", 14], ["sku", "SKU", 27], ["quantity", "Qty", 12],
    ["unit_cost", "Unit cost (MMK)", 22, true], ["line_total", "Line total (MMK)", 22, true],
  ],
  supplierPayments: [
    ["po_id", "Purchase ID", 14], ["supplier", "Supplier", 28], ["paid_on", "Paid on", 20],
    ["amount", "Amount (MMK)", 20, true], ["method", "Method", 16],
    ["reference", "Reference", 38], ["notes", "Notes", 35],
  ],
  returns: [
    ["return_id", "Return ID", 12], ["po_id", "Purchase ID", 14], ["supplier", "Supplier", 28],
    ["created_at", "Requested on", 25], ["sku", "SKU", 27], ["quantity", "Qty", 10],
    ["reason", "Reason", 18], ["status", "Return status", 16],
    ["value", "Estimated return value (MMK)", 28, true], ["location", "Dispatched from", 23],
    ["dispatched_at", "Dispatched on", 25], ["notes", "Notes", 35],
  ],
  customers: [
    ["customer_id", "Customer ID", 14], ["name", "Name", 30],
    ["phone", "Phone number", 24], ["email", "Email", 32], ["address", "Address", 45],
    ["total_orders", "Completed orders", 18], ["total_spent", "Total spent (MMK)", 24, true],
    ["outstanding", "Outstanding (MMK)", 24, true],
    ["latest_pos_remark", "Latest POS remark", 60],
    ["remark_order_id", "Remark sale ID", 16],
    ["remark_date", "Remark sale date / time", 26],
  ],
  customerRemarks: [
    ["customer_id", "Customer ID", 14], ["name", "Customer", 30],
    ["phone", "Phone number", 24], ["order_id", "Sale ID", 14],
    ["created_at", "Sale date / time", 26], ["cashier", "Cashier", 24],
    ["status", "Order status", 18], ["due_date", "Payment due date", 20],
    ["remark", "POS remark", 70],
  ],
  customerTotals: [
    ["customer", "Customer", 30], ["phone", "Phone number", 24],
    ["orders", "Unpaid orders", 17], ["opening", "Opening receivable (MMK)", 28, true], ["outstanding", "Total outstanding (MMK)", 28, true],
  ],
  supplierTotals: [
    ["supplier", "Supplier", 33], ["orders", "Unpaid POs", 18],
    ["opening", "Opening payable (MMK)", 28, true], ["outstanding", "Total payable (MMK)", 28, true],
  ],
  outstandingCustomers: [
    ["order_id", "Sale ID", 12], ["customer", "Customer", 28], ["phone", "Phone number", 24],
    ["order_date", "Sale date", 25], ["total", "Order total (MMK)", 22, true],
    ["paid", "Paid (MMK)", 22, true], ["balance", "Balance (MMK)", 22, true],
    ["due", "Due date", 20], ["status", "Payment status", 20],
  ],
  outstandingSuppliers: [
    ["po_id", "Purchase ID", 14], ["supplier", "Supplier", 30], ["order_date", "PO date", 25],
    ["total", "Purchase total (MMK)", 25, true], ["paid", "Paid (MMK)", 23, true],
    ["balance", "Balance (MMK)", 23, true], ["due", "Due date", 20], ["status", "Payment status", 20],
  ],
  unverified: [
    ["kind", "Record type", 19], ["id", "ID", 14], ["name", "Customer / supplier", 30],
    ["date", "Date", 25], ["total", "Total (MMK)", 24, true], ["payment_status", "Payment status", 22],
  ],
};

function mappedCustomers(customers) {
  return new Map(customers.map((c) => [String(c.id), c]));
}
function rowForOrder(o, byId) {
  return {
    order_id: str(o.id), created_at: str(o.created_at), order_type: str(o.order_type),
    customer: str(o.customer_name || byId.get(String(o.customer))?.name),
    phone: str(byId.get(String(o.customer))?.phone), status: str(o.status),
    total: amount(o.total_amount), paid: amount(o.amount_paid), balance: outstandingBalance(o),
    payment_status: str(o.payment_status), due_date: str(o.payment_due_date),
    payment_method: str(o.payment_method), cashier: str(o.cashier_name || o.cashier), notes: str(o.payment_notes),
  };
}
function rowForPurchase(o) {
  return {
    po_id: str(o.id), order_date: str(o.order_date), supplier: str(o.supplier_name), status: str(o.status),
    total: amount(o.total_amount), paid: amount(o.amount_paid), balance: outstandingBalance(o),
    payment_status: str(o.payment_status), due_date: str(o.payment_due_date),
    delivery: str(o.expected_delivery), notes: str(o.notes),
  };
}
function rowForReturn(o, req) {
  const line = (o.items || []).find((item) => String(item.id) === String(req.purchase_order_item));
  return {
    return_id: str(req.id), po_id: str(o.id), supplier: str(o.supplier_name),
    created_at: str(req.created_at), sku: str(line?.variant_sku), quantity: Number(req.quantity),
    reason: str(req.reason), status: str(req.status), value: amount(req.estimated_value),
    location: str(req.dispatch?.location_name), dispatched_at: str(req.dispatch?.processed_at), notes: str(req.notes),
  };
}

const datedName = (prefix) => {
  const d = new Date();
  return `${prefix}_${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}.xlsx`;
};

async function saveXlsx(book, filename) {
  // This dynamic import keeps the Excel library out of the initial dashboard bundle.
  const buffer = await book.xlsx.writeBuffer();
  const blob = new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  const url = URL.createObjectURL(blob);
  const element = document.createElement("a");
  element.href = url;
  element.download = filename;
  document.body.appendChild(element);
  element.click();
  element.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Fetch fresh data before every export so it includes subsequent collections. */
export async function exportBusinessReport(kind) {
  const ExcelJSImport = await import("exceljs");
  const ExcelJS = ExcelJSImport.default || ExcelJSImport;
  const book = new ExcelJS.Workbook();
  book.creator = "Footwear ERP - Tenant Reports";
  book.created = new Date();
  book.modified = new Date();
  let filename;
  if (kind === "orders") {
    const [orders, customers] = await Promise.all([
      fetchAllPages("sales/orders/", 100), fetchAllPages("sales/customers/", 100),
    ]);
    const byId = mappedCustomers(customers);
    sheet(book, "Sales Orders", h.orders, orders.map((o) => rowForOrder(o, byId)));
    sheet(book, "Sale Items", h.orderItems, orders.flatMap((o) => (o.items || []).map((line) => ({
      order_id: str(o.id), sku: str(line.sku), product: str(line.product_name), quantity: Number(line.quantity),
      unit_price: amount(line.price_at_sale), line_total: amount(line.line_total ?? Number(line.quantity) * Number(line.price_at_sale)),
    }))));
    sheet(book, "Customer Payments", h.payments, orders.flatMap((o) => (o.payments || []).map((p) => ({
      order_id: str(o.id), created_at: str(p.created_at), amount: amount(p.amount), method: str(p.payment_method),
      source: str(p.source), received_by: str(p.received_by), reference: str(p.client_reference), notes: str(p.notes),
    }))));
    filename = datedName("sales_order_history");
  } else if (kind === "purchases") {
    const purchases = await fetchAllPages("purchasing/purchase-orders/", 50);
    sheet(book, "Purchase Orders", h.purchasing, purchases.map(rowForPurchase));
    sheet(book, "PO Items", h.purchaseItems, purchases.flatMap((o) => (o.items || []).map((line) => ({
      po_id: str(o.id), sku: str(line.variant_sku), quantity: Number(line.quantity), unit_cost: amount(line.unit_cost),
      line_total: amount(line.line_total ?? Number(line.quantity) * Number(line.unit_cost)),
    }))));
    sheet(book, "Supplier Payments", h.supplierPayments, purchases.flatMap((o) => (o.payments || []).map((p) => ({
      po_id: str(o.id), supplier: str(o.supplier_name), paid_on: str(p.paid_on), amount: amount(p.amount),
      method: str(p.method), reference: str(p.reference), notes: str(p.notes),
    }))));
    filename = datedName("purchase_order_history");
  } else if (kind === "outstanding") {
    const { orders, purchases, customers, suppliers } = await fetchFinanceSnapshot();
    const byId = mappedCustomers(customers);
    const customerDue = orders.filter((o) => o.status === "COMPLETED" && outstandingBalance(o) !== null && cents(outstandingBalance(o)) > 0);
    const supplierDue = purchases.filter((o) => ["ORDERED", "RECEIVED"].includes(o.status) && outstandingBalance(o) !== null && cents(outstandingBalance(o)) > 0);
    const groupedCustomers = new Map();
    customerDue.forEach((o) => {
      const customer = byId.get(String(o.customer));
      const customerName = str(o.customer_name || customer?.name || "Unknown customer");
      const key = o.customer ? `id:${o.customer}` : `name:${customerName}`;
      const existing = groupedCustomers.get(key) || { customer: customerName, phone: str(customer?.phone), orders: 0, outstandingCents: 0 };
      existing.orders += 1;
      existing.outstandingCents += cents(outstandingBalance(o));
      groupedCustomers.set(key, existing);
    });
    const groupedSuppliers = new Map();
    supplierDue.forEach((o) => {
      const key = str(o.supplier || o.supplier_name || "Unknown supplier");
      const existing = groupedSuppliers.get(key) || { supplier: str(o.supplier_name || "Unknown supplier"), orders: 0, outstandingCents: 0 };
      existing.orders += 1;
      existing.outstandingCents += cents(outstandingBalance(o));
      groupedSuppliers.set(key, existing);
    });
    customers.forEach((c) => {
      const opening = openingCents(c);
      if (!opening) return;
      const key = `id:${c.id}`;
      const row = groupedCustomers.get(key) || { customer: str(c.name), phone: str(c.phone), orders: 0, outstandingCents: 0 };
      row.openingCents = opening;
      row.outstandingCents += opening;
      groupedCustomers.set(key, row);
    });
    suppliers.forEach((s) => {
      const opening = openingCents(s);
      if (!opening) return;
      const key = str(s.id);
      const row = groupedSuppliers.get(key) || { supplier: str(s.name), orders: 0, outstandingCents: 0 };
      row.openingCents = opening;
      row.outstandingCents += opening;
      groupedSuppliers.set(key, row);
    });
    sheet(book, "Customer Totals", h.customerTotals, [...groupedCustomers.values()].map((r) => ({
      customer: r.customer, phone: r.phone, orders: r.orders, opening: (r.openingCents || 0) / 100, outstanding: r.outstandingCents / 100,
    })));
    sheet(book, "Supplier Totals", h.supplierTotals, [...groupedSuppliers.values()].map((r) => ({
      supplier: r.supplier, orders: r.orders, opening: (r.openingCents || 0) / 100, outstanding: r.outstandingCents / 100,
    })));
    sheet(book, "Customer Outstanding", h.outstandingCustomers, customerDue.map((o) => ({
      order_id: str(o.id), customer: str(o.customer_name || byId.get(String(o.customer))?.name),
      phone: str(byId.get(String(o.customer))?.phone), order_date: str(o.created_at),
      total: amount(o.total_amount), paid: amount(o.amount_paid), balance: outstandingBalance(o),
      due: str(o.payment_due_date), status: str(o.payment_status),
    })));
    sheet(book, "Supplier Outstanding", h.outstandingSuppliers, supplierDue.map((o) => ({
      po_id: str(o.id), supplier: str(o.supplier_name), order_date: str(o.order_date),
      total: amount(o.total_amount), paid: amount(o.amount_paid), balance: outstandingBalance(o),
      due: str(o.payment_due_date), status: str(o.payment_status),
    })));
    const unverified = [
      ...orders.filter((o) => o.status === "COMPLETED" && o.payment_status === "UNVERIFIED").map((o) => ({
        kind: "Sale", id: str(o.id), name: str(o.customer_name), date: str(o.created_at),
        total: amount(o.total_amount), payment_status: "UNVERIFIED",
      })),
      ...purchases.filter((o) => ["ORDERED", "RECEIVED"].includes(o.status) && o.payment_status === "UNVERIFIED").map((o) => ({
        kind: "Purchase", id: str(o.id), name: str(o.supplier_name), date: str(o.order_date),
        total: amount(o.total_amount), payment_status: "UNVERIFIED",
      })),
    ];
    sheet(book, "Unverified History", h.unverified, unverified);
    filename = datedName("customer_supplier_outstanding");
  } else if (kind === "returns") {
    const purchases = await fetchAllPages("purchasing/purchase-orders/", 50);
    sheet(book, "Supplier Returns", h.returns, purchases.flatMap((o) => (o.return_requests || []).map((req) => rowForReturn(o, req))));
    filename = datedName("supplier_returns");
  } else if (kind === "contacts") {
    const [customers, orders] = await Promise.all([
      fetchAllPages("sales/customers/", 100), fetchAllPages("sales/orders/", 100),
    ]);
    // POS stores checkout remarks on orders, not on the customer profile.
    // Fail explicitly if an older API omits the field; never silently export blanks.
    if (orders.some((o) => !Object.prototype.hasOwnProperty.call(o, "payment_notes"))) {
      throw new Error("Sales API does not expose payment_notes. Cannot export POS remarks.");
    }
    const byId = mappedCustomers(customers);
    const remarks = orders.filter((o) => str(o.payment_notes).trim() !== "")
      .sort((a, b) => (Date.parse(b.created_at) || 0) - (Date.parse(a.created_at) || 0)
        || String(b.id).localeCompare(String(a.id), "en", { numeric: true }));
    // Excel cannot store more than 32,767 characters in a cell.
    if (remarks.some((o) => str(o.payment_notes).length > 32767)) {
      throw new Error("A POS remark exceeds Excel's cell limit. Export stopped to avoid losing text.");
    }
    const latest = new Map();
    for (const o of remarks) {
      const key = str(o.customer);
      // Join by customer ID only. Voided orders are not used in the summary.
      if (o.status === "COMPLETED" && byId.has(key) && !latest.has(key)) latest.set(key, o);
    }
    const contacts = sheet(book, "Customer Contacts", h.customers, customers.map((c) => {
      const o = latest.get(str(c.id));
      return {
        customer_id: str(c.id), name: str(c.name), phone: str(c.phone), email: str(c.email),
        address: str(c.address), total_orders: Number(c.total_orders || 0),
        total_spent: amount(c.total_spent), outstanding: amount(c.outstanding_balance),
        latest_pos_remark: str(o?.payment_notes), remark_order_id: str(o?.id),
        remark_date: str(o?.created_at),
      };
    }));
    const history = sheet(book, "POS Remarks", h.customerRemarks, remarks.map((o) => {
      const c = byId.get(str(o.customer));
      return {
        customer_id: str(o.customer), name: str(o.customer_name || c?.name),
        phone: str(c?.phone), order_id: str(o.id), created_at: str(o.created_at),
        cashier: str(o.cashier_name || o.cashier), status: str(o.status),
        due_date: str(o.payment_due_date), remark: str(o.payment_notes),
      };
    }));
    // Keep remarks as literal text, including Burmese and multiline content.
    for (const [ws, key] of [[contacts, "latest_pos_remark"], [history, "remark"]]) {
      const col = ws.getColumn(key);
      col.numFmt = "@";
      col.alignment = { vertical: "top", wrapText: true };
      col.eachCell({ includeEmpty: false }, (cell, rowNumber) => {
        if (rowNumber === 1) return;
        const text = str(cell.value);
        const lines = text.split(/\r?\n/).reduce((n, line) => n + Math.max(1, Math.ceil(line.length / 45)), 0);
        ws.getRow(rowNumber).height = Math.min(409, Math.max(18, lines * 19));
      });
    }
    filename = datedName("customer_contacts");
  } else {
    throw new Error(`Unknown report type: ${kind}`);
  }
  if (!book.worksheets.length) throw new Error("No sheets were generated.");
  await saveXlsx(book, filename);
  return filename;
}
