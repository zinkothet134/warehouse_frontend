import { useBusinessBranding } from "../../libs/businessBranding";
import { T, useLanguage } from "../../i18n/LanguageContext";
import React, { useEffect, useState, useRef } from "react";
import api from "../../libs/api";
import { nativePrintMode, printNativeReceipt, nativeWidthSupported } from "../../libs/nativePrint";
import { createPortal } from "react-dom";
import { X, Printer, Receipt } from "lucide-react";

// Fixed printed name for this business, independent of UI language.
const PAPER_STORAGE_KEY = "footwear_pos_receipt_paper_mm";
const CURRENCY_LABEL = "MMK";

const formatAmount = (value) =>
  Number(value || 0).toLocaleString("en-US", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });
const formatMoney = (value) => `${formatAmount(value)} ${CURRENCY_LABEL}`;

export default function ReceiptModal({ order, onClose }) {
  const { business, brandingError } = useBusinessBranding(); // CHUE_BUSINESS_BRANDING_V1
  const { t, language } = useLanguage();
  const mm = language === "my";
  const nativeMode = nativePrintMode();
  const label = (en, my) => mm ? my : en;
  const states = { PENDING: "စောင့်ဆိုင်းနေသည်", PROCESSING: "ထုတ်ရန် ပြင်ဆင်နေသည်", SENT: "ပရင်တာသို့ ပို့ပြီး (စာရွက်စစ်ပါ)", FAILED: "မအောင်မြင်ပါ", UNKNOWN: "အခြေအနေ မသေချာပါ" };
  const formatMoney = (value) => `${formatAmount(value)} ${mm ? "ကျပ်" : "MMK"}`;
  // Xprinter mini models vary: default to 58 mm, with an 80 mm option.
  const [paperSize, setPaperSize] = useState(() => {
    try {
      return localStorage.getItem(PAPER_STORAGE_KEY) === "80" ? "80" : "58";
    } catch {
      return "58";
    }
  });
  const is58mm = paperSize === "58";
  const paperWidth = is58mm ? 58 : 80;

  useEffect(() => {
    try {
      localStorage.setItem(PAPER_STORAGE_KEY, paperSize);
    } catch {
      // Preferences still work for this session when storage is unavailable.
    }
  }, [paperSize]);

  // Close on Escape key
  useEffect(() => {
    const handleEsc = (e) => {
      if (e.key === "Escape" && (!nativeMode || !inFlight.current)) onClose();
    };
    window.addEventListener("keydown", handleEsc);
    return () => window.removeEventListener("keydown", handleEsc);
  }, [onClose, nativeMode]);

  const [job, setJob] = useState(null);
  const [nativeResult, setNativeResult] = useState(null);
  const [printError, setPrintError] = useState("");
  const [busy, setBusy] = useState(false);
  const requestId = useRef(null);
  const inFlight = useRef(false);
  const orderId = order?.id;
  const [includeCustomerBalance, setIncludeCustomerBalance] = useState(false);
  const [accountData, setAccountData] = useState(null);
  const [accountError, setAccountError] = useState(false);
  const [accountRefresh, setAccountRefresh] = useState(0);
  useEffect(() => {
    let active = true;
    setAccountData(null); setAccountError(false);
    if (orderId && order?.status === "COMPLETED") {
      api.get(`sales/orders/${orderId}/receipt-balance/`).then(({data}) => {
        if (active && String(data.id) === String(orderId) && data.account_balance) setAccountData(data);
      }).catch(() => { if (active) setAccountError(true); });
    }
    return () => { active = false; };
  }, [orderId, order?.status, accountRefresh]);
  useEffect(() => {
    setJob(null);
    setNativeResult(null);
    setPrintError("");
    setIncludeCustomerBalance(false);
    requestId.current = null;
  }, [orderId]);
  const safeClose = () => { if (!nativeMode || !inFlight.current) onClose(); };
  const thermalPrint = async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setPrintError("");
    try {
      if (nativeMode || nativePrintMode()) {
        const result = await printNativeReceipt(orderId, language, includeCustomerBalance, paperSize);
        setNativeResult(result);
        return;
      }
      requestId.current ||= crypto.randomUUID();
      const response = await api.post(`sales/orders/${orderId}/receipt-print/`, {request_id: requestId.current, language, include_customer_balance: includeCustomerBalance});
      setJob(response.data);
    } catch (error) {
      setPrintError(error.response?.data?.detail || "Could not confirm print request. Retry the same request; do not repeat checkout.");
    } finally { inFlight.current = false; setBusy(false); }
  };
  const refreshJob = async () => {
    if (!job) return;
    try {
      const response = await api.get(`sales/receipt-print/jobs/${job.id}/`);
      setJob(response.data);
      setPrintError("");
    } catch { setPrintError("Could not check print status."); }
  };
  if (!order) return null;
  const accountReady = accountData && String(accountData.id) === String(orderId);
  if (accountReady) order = {...order, ...accountData};
  const account = accountReady ? accountData.account_balance : null;

  // Trigger browser print
  const handlePrint = () => {
    if (!business) return;
    if (order.status === "COMPLETED" && !accountReady) return;
    window.print();
  };

  // A body-level portal isolates receipt printing from the POS layout/sidebar.
  return createPortal(
    <div className="pos-receipt-overlay" style={styles.overlay} onClick={safeClose}>
      <style>{`
        /* The printer driver must also use the matching 58/80-mm paper size. */
        @page { size: auto; margin: 0; }
        @media print {
          html, body { margin: 0 !important; padding: 0 !important; background: white !important; }
          body > *:not(.pos-receipt-overlay) { display: none !important; }
          .pos-receipt-overlay {
            display: block !important;
            position: static !important;
            width: ${paperWidth}mm !important;
            min-width: ${paperWidth}mm !important;
            height: auto !important;
            background: white !important;
            backdrop-filter: none !important;
            padding: 0 !important;
            margin: 0 !important;
            overflow: visible !important;
          }
          .pos-receipt-modal {
            display: block !important;
            width: ${paperWidth}mm !important;
            min-width: ${paperWidth}mm !important;
            max-width: none !important;
            max-height: none !important;
            overflow: visible !important;
            margin: 0 !important;
            padding: 0 !important;
          }
          .pos-receipt-actions { display: none !important; }
          .pos-receipt-paper {
            display: block !important;
            width: ${paperWidth}mm !important;
            max-width: none !important;
            min-width: 0 !important;
            box-sizing: border-box !important;
            box-shadow: none !important;
            border: 0 !important;
            border-radius: 0 !important;
            padding: ${is58mm ? "3mm 5mm" : "3mm 4mm"} !important;
            margin: 0 !important;
            max-height: none !important;
            height: auto !important;
            overflow: visible !important;
            font-family: -apple-system, BlinkMacSystemFont, "Noto Sans Myanmar", "Myanmar Sangam MN", "Padauk", "Pyidaungsu", sans-serif !important;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
          }
          .pos-receipt-paper, .pos-receipt-paper * {
            color: #000 !important;
            text-shadow: none !important;
            overflow-wrap: anywhere;
          }
          .pos-receipt-paper table { table-layout: fixed !important; }
          .pos-receipt-paper th, .pos-receipt-paper td { overflow-wrap: anywhere; }
          .pos-receipt-paper tr { break-inside: avoid; page-break-inside: avoid; }
          .pos-receipt-paper .receipt-divider { border-bottom-color: #000 !important; }
        }
      `}</style>
      <div className="pos-receipt-modal" style={styles.modalWrapper} onClick={(e) => e.stopPropagation()}>
        {/* ACTION BUTTONS (Hidden during print) */}
        <div style={styles.actionHeader} className="no-print pos-receipt-actions">
          <label style={styles.paperControl}>
            <span>{t("Paper size")}</span>
            <select
              value={paperSize}
              onChange={(event) => setPaperSize(event.target.value)}
              style={styles.paperSelect}
              aria-label={t("Paper size")}
            >
              <option value="58">{label("58 mm (mini)", "၅၈ မီလီမီတာ")}</option>
              <option value="80">{label("80 mm", "၈၀ မီလီမီတာ")}</option>
            </select>
          </label>
          {order.status === "COMPLETED" && (
            <label style={{...styles.paperControl, width: "100%", padding: "6px 0"}}>
              <input type="checkbox" checked={includeCustomerBalance}
                disabled={busy || !!job || !!nativeResult || !!requestId.current}
                onChange={event => setIncludeCustomerBalance(event.target.checked)} />
              {label("Include customer outstanding balance", "ဖောက်သည်၏ အကြွေးစာရင်း ထည့်ရန်")}
            </label>
          )}
          <button onClick={thermalPrint} disabled={busy || !!job || !!nativeResult || (nativeMode && !nativeWidthSupported(paperSize))} style={styles.printBtn}>
            <Printer size={16} /> {busy ? label("Sending...", "ပို့နေသည်...") : (nativeMode ? label("iPad direct print", "iPad မှ တိုက်ရိုက်ထုတ်ရန်") : label("Thermal print", "ဘောင်ချာထုတ်ရန်"))}</button>
          {!nativeMode && <button onClick={handlePrint} disabled={!business || (order.status === "COMPLETED" && !accountReady)} style={styles.printBtn}>{label("Browser print", "ပုံမှန်ထုတ်ရန်")}</button>}
          {nativeMode && <small style={{width: "100%"}}>{nativeMode === "local" ? "LOCAL PILOT" : "ADMIN PRODUCTION PILOT"} — {label("No cloud job will be created.", "Cloud Job မဖန်တီးပါ။")}</small>}
          {nativeResult && <div role="status" style={{width: "100%", color: nativeResult.status === "SENT" ? "#166534" : "#92400e"}}>
            {mm ? (states[nativeResult.status] || nativeResult.status) : nativeResult.status}: {nativeResult.message}
            <button onClick={() => {
              if (window.confirm(label("Check the physical receipt and printer status first. Allow a separate print request?", "ဘောင်ချာထွက်ပြီးမပြီးနှင့် ပရင်တာအခြေအနေကို အရင်စစ်ပါ။ ထပ်ထုတ်မည်လား။"))) setNativeResult(null);
            }}>{label("New print request", "ထပ်မံထုတ်ရန်")}</button>
          </div>}
          {job && <div style={{width: "100%", color: "#334155"}} role="status">
            {label("Print job", "ပုံနှိပ်အမှတ်")} #{job.id}: {mm ? (states[job.state] || job.state) : (job.state === "SENT" ? "Sent to printer (check paper)" : job.state)}
            <button onClick={refreshJob}>{label("Refresh status", "အခြေအနေ ပြန်စစ်ရန်")}</button>
            {["SENT", "FAILED", "UNKNOWN"].includes(job.state) && <button onClick={() => {
              if (window.confirm(label("Check the physical receipt first. Start a separate print request?", "ထွက်ပြီးသား ဘောင်ချာကို အရင်စစ်ပါ။ ထပ်မံပုံနှိပ်မည်လား။"))) {
                requestId.current = null; setJob(null);
              }
            }}>{label("New print request", "ထပ်မံထုတ်ရန်")}</button>}
          </div>}
          {order.status === "COMPLETED" && <button type="button" disabled={busy} onClick={() => setAccountRefresh(v => v + 1)}>{label("Refresh balance", "ကျန်ငွေ ပြန်စစ်ရန်")}</button>}
          {printError && <div role="alert" style={{color: "#b91c1c", width: "100%"}}>{printError}</div>}
          {!is58mm && nativeMode && !nativeWidthSupported(paperSize) && <small>{label("Update the iPad app for 80 mm native printing.", "၈၀ မီလီမီတာ ထုတ်ရန် iPad App ကို အပ်ဒိတ်လုပ်ပါ။")}</small>}
          {!nativeMode && <small>{label("Cloud thermal width is set on the Mac print agent.", "Cloud ဘောင်ချာအကျယ်ကို Mac Print Agent တွင် သတ်မှတ်ပါ။")}</small>}
          <button onClick={safeClose} disabled={nativeMode && busy} style={styles.closeBtn}>
            <X size={20} color="#64748b" />
          </button>
        </div>

        {/* RECEIPT PAPER */}
        <div
          style={{
            ...styles.receiptPaper,
            width: `${paperWidth}mm`,
            padding: is58mm ? "3mm 5mm" : "3mm 4mm",
          }}
          className="print-area pos-receipt-paper"
        >
          {/* Header */}
          <div style={styles.receiptHeader}>
            <div style={{ ...styles.logoWrapper, marginBottom: "2mm" }}>
              <Receipt size={is58mm ? 21 : 26} color="#000" aria-hidden="true" />
            </div>
 {/* Shop Name - Myanmar Unicode */}
            <h2
              style={{
                ...styles.storeName,
                fontSize: is58mm ? "15px" : "18px",
              }}
              lang="my"
            >
              {business?.name || (brandingError ? label("Business information unavailable", "ဆိုင်အချက်အလက် မရနိုင်ပါ") : label("Loading business…", "ဆိုင်အချက်အလက် ရယူနေသည်…"))}
            </h2>

            <p
              style={styles.storeDescription}
              lang="my"
            >
              {business?.description}
            </p>

            {/* Shop Address */}
            <p style={styles.storeDetails}>
              {mm ? business?.address_my : business?.address}
            </p>
            <p style={styles.storeDetails}>{business?.contact}
            </p>
          </div>

          <div style={styles.divider} className="receipt-divider" />

          {/* Meta Info */}
          <div style={{ ...styles.metaInfo, fontSize: is58mm ? "10px" : "12px" }}>
            <div style={styles.metaRow}>
              <span><T text={"Order #:"} /></span>
              <strong><T text={"REC-"} />{order.id.toString().padStart(6, "0")}</strong>
            </div>
            <div style={styles.metaRow}>
              <span><T text={"Date:"} /></span>
              <span style={styles.metaValue}>{order.created_at ? new Date(order.created_at).toLocaleString() : "—"}</span>
            </div>
            <div style={styles.metaRow}>
              <span><T text={"Customer:"} /></span>
              <span style={styles.metaValue}>{order.customer_name || t("Walk-in Customer")}</span>
            </div>
            <div style={styles.metaRow}>
              <span>{label("Phone:", "ဖုန်းနံပါတ်:")}</span>
              <span style={styles.metaValue}>{order.customer_phone || "—"}</span>
            </div>
            <div style={styles.metaRow}>
              <span>{label("Address:", "လိပ်စာ:")}</span>
              <span style={styles.metaValue}>{order.customer_address || "—"}</span>
            </div>
            <div style={styles.metaRow}>
              <span><T text={"Payment:"} /></span>
              <span style={styles.metaValue}>{t(({CASH:"Cash", CARD:"Card", BANK:"Bank", KPAY:"KPay", AYA_PAY:"AYA Pay", TRANSFER:"Bank / Mobile Transfer", BANK_TRANSFER:"Bank / Mobile Transfer"}[order.payment_method] || order.payment_method))}</span>
            </div>
            <div style={styles.metaRow}>
              <span><T text={"Status:"} /></span>
              <strong
                style={{
                  color: order.status === "VOID" ? "#dc2626" : "#16a34a",
                }}
              >
                {t(order.status || "COMPLETED")}
              </strong>
            </div>
          </div>

          <div style={styles.divider} className="receipt-divider" />

          {/* Items Table */}
          {/* CHUE_RECEIPT_COLUMNS_V1 */}
          <div style={{ textAlign: "right", fontSize: is58mm ? "9px" : "10px", marginBottom: "3px" }}>{label("Amounts in MMK", "ငွေပမာဏ (ကျပ်)")}</div>
          <table className="receipt-items-v2" style={{ ...styles.itemsTable, width: "100%", tableLayout: "fixed", borderCollapse: "collapse", fontSize: is58mm ? "10px" : "12px", fontVariantNumeric: "tabular-nums" }}>
            <thead><tr>
            <th style={{ ...styles.th, width: "8%", textAlign: "center", padding: "3px 1px", verticalAlign: "top", overflowWrap: "anywhere", fontSize: is58mm ? "9px" : "11px", borderBottom: "1px solid #777", boxSizing: "border-box" }}>{label("No.", "စဉ်")}</th>
            <th style={{ ...styles.th, width: "31%", textAlign: "left", padding: "3px 1px", verticalAlign: "top", overflowWrap: "anywhere", fontSize: is58mm ? "9px" : "11px", borderBottom: "1px solid #777", boxSizing: "border-box" }}>{label("Item", "ပစ္စည်း")}</th>
            <th style={{ ...styles.th, width: "10%", textAlign: "center", padding: "3px 1px", verticalAlign: "top", overflowWrap: "anywhere", fontSize: is58mm ? "9px" : "11px", borderBottom: "1px solid #777", boxSizing: "border-box" }}>{label("Qty", "ရံရေ")}</th>
            <th style={{ ...styles.th, width: "22%", textAlign: "right", padding: "3px 1px", verticalAlign: "top", overflowWrap: "anywhere", fontSize: is58mm ? "9px" : "11px", borderBottom: "1px solid #777", boxSizing: "border-box" }}>{label("Rate", "နှုန်း")}</th>
            <th style={{ ...styles.th, width: "29%", textAlign: "right", padding: "3px 1px", verticalAlign: "top", overflowWrap: "anywhere", fontSize: is58mm ? "9px" : "11px", borderBottom: "1px solid #777", boxSizing: "border-box" }}>{label("Total", "စုစုပေါင်း")}</th>
            </tr></thead>
            <tbody>
              {order.items && order.items.length > 0 ? (
                order.items.map((item, index) => (
                  <tr key={index}>
                    <td style={{ ...styles.td, textAlign: "center", padding: "3px 1px", verticalAlign: "top", overflowWrap: "anywhere" }}>{index + 1}</td>
                    <td style={{...styles.td, padding: "3px 1px", verticalAlign: "top", overflowWrap: "anywhere"}}>
                      {/* 1. Show the real Product Name */}
                      <div style={styles.itemName}>
                        {item.product_name || label("Unknown Product", "အမည်မသိပစ္စည်း")}
                      </div>

                      {/* 2. Show the SKU right below it */}
                      <div
                        style={{
                          fontSize: is58mm ? "9px" : "10px",
                          color: "#334155",
                          marginBottom: "2px",
                        }}
                      >
                        {/* <T text={"SKU:"} />{item.sku || "N/A"} */}
                      </div>



                    </td>
                    <td style={{ ...styles.td, textAlign: "center", padding: "3px 1px", verticalAlign: "top", overflowWrap: "anywhere" }}>
                      {item.quantity}
                    </td>
                    <td style={{ ...styles.td, textAlign: "right", padding: "3px 1px", verticalAlign: "top", overflowWrap: "anywhere" }}>{formatAmount(item.price_at_sale)}</td>
                    <td style={{ ...styles.td, textAlign: "right", padding: "3px 1px", verticalAlign: "top", overflowWrap: "anywhere" }}>
                      {formatAmount(Number(item.quantity) * Number(item.price_at_sale))}
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td
                    colSpan={5}
                    style={{
                      ...styles.td,
                      textAlign: "center",
                      color: "#94a3b8",
                      padding: "20px 0",
                    }}
                  >
                    <T text={"No items found for this order."} /></td>
                </tr>
              )}
            </tbody>
          </table>

          <div style={styles.divider} className="receipt-divider" />

          {/* Totals */}
          <div style={styles.totalsArea}>
            {Number(order.delivery_fee)>0 && <>
              <div style={styles.totalRow}><span>{label("Merchandise subtotal","ပစ္စည်းတန်ဖိုး")}</span><span>{formatMoney((Math.round(Number(order.total_amount)*100)-Math.round(Number(order.delivery_fee)*100))/100)}</span></div>
              <div style={styles.totalRow}><span>{label("Delivery fee","ပို့ဆောင်ခ")}</span><span>{formatMoney(order.delivery_fee)}</span></div>
            </>}
            <div style={{ ...styles.totalRow, fontSize: is58mm ? "11px" : "13px" }}>
              <span><T text={"Total Amount"} /></span>
              <span style={{ ...styles.grandTotal, fontSize: is58mm ? "13px" : "17px" }}>
                {formatMoney(order.total_amount)}
              </span>
            </div>
          </div>

          {order.debt_payment && Number(order.debt_payment.old_debt_paid) > 0 && <div style={styles.summarySection}>
            <strong>{label("Checkout payment breakdown", "ယခုလက်ခံငွေ ခွဲဝေစာရင်း")}</strong>
            {[["Total received at checkout", "ယခု စုစုပေါင်းလက်ခံငွေ", order.debt_payment.received],
              ["Paid for this sale", "ယခုအရောင်းအတွက် ပေးငွေ", order.debt_payment.sale_paid],
              ["Paid towards previous debts", "ယခင်အကြွေး ဆပ်ငွေ", order.debt_payment.old_debt_paid]].map(([en,my,value])=><div key={en} style={styles.totalRow}><span>{label(en,my)}</span><strong>{formatMoney(value)}</strong></div>)}
            {Number(order.debt_payment.opening_balance_paid) > 0 && <div style={styles.summaryRow}><span>{label("Opening balance paid", "စာရင်းဟောင်း အကြွေးဆပ်ငွေ")}</span><span>{formatMoney(order.debt_payment.opening_balance_paid)}</span></div>}
            {(order.debt_payment.allocations || []).map(row=><div key={row.payment_id} style={styles.summaryRow}><span>#{row.order_id}</span><span>{formatMoney(row.amount)}</span></div>)}
            <div style={styles.divider}/>
          </div>}
          {order.payment_status && (
            <>
              <div style={{ ...styles.totalsArea, fontSize: is58mm ? "10px" : "12px" }}>
                <div style={{ ...styles.totalRow, fontSize: is58mm ? "10px" : "12px" }}>
                  <span><T text={"Payment Status"} /></span>
                  <span>{t(order.payment_status === "PARTIAL" ? "Partially Paid" : order.payment_status)}</span>
                </div>
                {order.payment_status !== "UNVERIFIED" && (
                  <>
                    <div style={{ ...styles.totalRow, fontSize: is58mm ? "10px" : "12px" }}>
                      <span>{order.debt_payment ? label("Paid for this sale", "ယခုအရောင်းအတွက် ပေးငွေ") : <T text={"Amount Received"} />}</span>
                      <span>{formatMoney(order.amount_paid)}</span>
                    </div>
                    <div style={{ ...styles.totalRow, fontSize: is58mm ? "10px" : "12px" }}>
                      <span><T text={"Balance Due"} /></span>
                      <strong>{formatMoney(order.balance_due)}</strong>
                    </div>
                  </>
                )}
                {Number(order.return_allowance)>0 && [["Return allowance",order.return_allowance],["Refund paid",order.refund_paid],["Adjusted total",order.adjusted_total],["Net received",order.net_paid]].map(([en,value])=><div key={en} style={styles.totalRow}><span>{t(en)}</span><span>{formatMoney(value)}</span></div>)}
                {order.payment_due_date && (
                  <div style={{ ...styles.totalRow, fontSize: is58mm ? "10px" : "12px" }}>
                    <span><T text={"Payment Due"} /></span>
                    <span>{order.payment_due_date}</span>
                  </div>
                )}
              </div>
              <div style={styles.divider} className="receipt-divider" />
            </>
          )}

          {includeCustomerBalance && order.status === "COMPLETED" && <div style={styles.summarySection}>
            {!account && <div>{accountError ? label("Account balance unavailable; refresh.", "အကြွေးစာရင်း မရရှိသေးပါ။ ပြန်စစ်ပါ။") : label("Loading account balance…", "အကြွေးစာရင်း ရယူနေသည်…")}</div>}
            {account && account.status !== "unlinked" && <>
              <strong>{label("Customer account (live)", "ဖောက်သည်၏ အကြွေးစာရင်း")}</strong>
              {[...(Number(account.opening_due) > 0 ? [["Opening balance due", "စာရင်းဟောင်း ရရန်ကျန်ငွေ", account.opening_due]] : []), ["Previous orders due", "ယခင်အရောင်း ကျန်ငွေ", account.previous_sales_due ?? account.previous_due], ["This order due", "ယခုအရောင်းကျန်ငွေ", account.current_due], ...(Number(account.newer_due) > 0 ? [["Later orders due", "နောက်ပိုင်းအရောင်းကျန်ငွေ", account.newer_due]] : [])].map(([en, my, amount]) => <div key={en} style={styles.summaryRow}><span>{label(en,my)}</span><span>{amount == null ? label("Unverified", "အတည်မပြုရသေး") : formatMoney(amount)}</span></div>)}
              <div style={styles.totalRow}><span>{account.total_due == null ? label("Known linked balance only", "စာရင်းအရ ပေးရန်ကျန်ငွေ") : label("Total outstanding", "စုစုပေါင်း ပေးရန်ကျန်ငွေ")}</span><strong>{formatMoney(account.total_due ?? account.known_due)}</strong></div>
              {account.total_due == null && <small>{label("Account total not confirmed; review unverified orders or duplicate profiles.", "မှတ်ချက် - အကြွေးစာရင်း ပြန်လည်စစ်ဆေးရန် ရှိပါသည်။")}</small>}
              <div><small>{label("Balance as of", "ကျန်ငွေစာရင်း အချိန်")}: {new Date(account.as_of).toLocaleString("en-GB", {timeZone: "Asia/Yangon"})}</small></div>
            </>}
            {account?.status === "unlinked" && order.customer_name && <small>{label("Customer account not linked; total outstanding unavailable.", "ဖောက်သည်အကောင့် မချိတ်ထားသဖြင့် စုစုပေါင်းကျန်ငွေ မသိရပါ။")}</small>}
            <div style={styles.divider} />
          </div>}
          {/* Footer */}
          <div style={styles.footer}>
            <p>{mm ? business?.footer_my : business?.footer}</p>
            <p style={styles.receiptReference}>
              {t("Order #:")} {String(order.id).padStart(6, "0")}
            </p>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}

const styles = {
  overlay: {
    position: "fixed",
    inset: 0,
    background: "rgba(15, 23, 42, 0.6)",
    display: "flex",
    justifyContent: "center",
    alignItems: "center",
    zIndex: 1000,
    padding: "20px",
    backdropFilter: "blur(4px)",
  },
  modalWrapper: {
    width: "100%",
    maxWidth: "420px",
    alignItems: "center",
    display: "flex",
    flexDirection: "column",
    gap: "12px",
    maxHeight: "90vh",
  },
  actionHeader: {
    display: "flex",
    justifyContent: "center",
    flexWrap: "wrap",
    gap: "8px",
    width: "100%",
    boxSizing: "border-box",
    alignItems: "center",
    background: "#fff",
    padding: "12px 10px",
    borderRadius: "12px",
    boxShadow: "0 4px 6px -1px rgba(0,0,0,0.1)",
  },
  paperControl: {
    display: "flex",
    alignItems: "center",
    gap: "6px",
    fontSize: "12px",
    fontWeight: 600,
    color: "#334155",
  },
  paperSelect: {
    fontSize: "12px",
    padding: "7px 5px",
    background: "#fff",
    color: "#111",
    border: "1px solid #cbd5e1",
    borderRadius: "6px",
  },
  printBtn: {
    display: "flex",
    alignItems: "center",
    gap: "8px",
    background: "#2563eb",
    color: "#fff",
    border: "none",
    padding: "8px 16px",
    borderRadius: "8px",
    fontWeight: "600",
    cursor: "pointer",
    fontSize: "14px",
  },
  closeBtn: {
    background: "#f1f5f9",
    border: "none",
    padding: "6px",
    borderRadius: "8px",
    cursor: "pointer",
    display: "flex",
  },

   receiptPaper: {
    background: "#fff",
    color: "#111",
    margin: "0 auto",
    fontFamily:
      '"Pyidaungsu","Noto Sans Myanmar","Myanmar Text","Arial",sans-serif',
    fontSize: "10px",
    lineHeight: 1.25,
  },

  receiptHeader: {
    textAlign: "center",
    marginBottom: "2mm",
  },

  storeName: {
    fontSize: "14px",
    fontWeight: 700,
    margin: "1mm 0 0.5mm 0",
    lineHeight: 1.2,
  },

  storeDescription: {
    fontSize: "10px",
    fontWeight: 600,
    margin: "0 0 1mm 0",
    lineHeight: 1.2,
  },

  storeDetails: {
    fontSize: "9px",
    margin: "0.5mm 0",
    lineHeight: 1.2,
  },

  divider: {
    borderTop: "1px dashed #555",
    margin: "2mm 0",
  },

  metaInfo: {
    fontSize: "9px",
    lineHeight: 1.25,
  },

  metaRow: {
    display: "flex",
    justifyContent: "space-between",
    gap: "6px",
    marginBottom: "1mm",
  },

  metaValue: {
    textAlign: "right",
    wordBreak: "break-word",
  },

  itemHeader: {
    display: "grid",
    gridTemplateColumns: "1fr 24px 56px",
    gap: "4px",
    fontSize: "9px",
    fontWeight: 700,
    marginBottom: "1mm",
  },

  itemRow: {
    marginBottom: "2mm",
    fontSize: "9px",
    lineHeight: 1.2,
  },

  itemTopLine: {
    display: "grid",
    gridTemplateColumns: "1fr 24px 56px",
    gap: "4px",
    alignItems: "start",
  },

  itemName: {
    fontSize: "10px",
    fontWeight: 600,
    wordBreak: "break-word",
  },

  itemQty: {
    textAlign: "center",
    fontSize: "9px",
  },

  itemAmount: {
    textAlign: "right",
    fontSize: "9px",
    fontWeight: 600,
  },

  unitPriceText: {
    fontSize: "8.5px",
    color: "#444",
    marginTop: "0.5mm",
  },

  summarySection: {
    marginTop: "2mm",
    fontSize: "10px",
  },

  summaryRow: {
    display: "flex",
    justifyContent: "space-between",
    marginBottom: "1mm",
    gap: "6px",
  },

  totalRow: {
    display: "flex",
    justifyContent: "space-between",
    fontWeight: 700,
    fontSize: "11px",
    marginTop: "1mm",
  },

  footer: {
    textAlign: "center",
    marginTop: "3mm",
    fontSize: "9px",
    lineHeight: 1.3,
  },
};
