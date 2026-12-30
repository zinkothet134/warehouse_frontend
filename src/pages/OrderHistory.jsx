import { T, useT } from "../i18n/LanguageContext";
import React, { useCallback, useEffect, useState } from "react";
import { jwtDecode } from "jwt-decode";
import api from "../libs/api";
import {
  Search, Filter, Receipt, Eye, Inbox, Wallet, X, RefreshCw,
} from "lucide-react";
import CustomerReturnsModal from "../components/sales/CustomerReturnsModal";
import ReceiptModal from "../components/sales/ReceiptModal";
import OrderActionsModal from "../components/sales/OrderActionsModal";

// Keep consistent with the existing POS/Receipt screens.
// Set this to "MMK " when you switch all screens to Myanmar kyat.
const CURRENCY_SYMBOL = "$";

const money = (value) => {
  if (value === null || value === undefined || value === "") return "—";
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return "—";
  return `${CURRENCY_SYMBOL}${numeric.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
};

// Convert a user-entered amount to integer cents for reliable client validation.
// Django DecimalField is the final authority for financial calculations.
const cents = (value) => {
  const raw = String(value ?? "").trim();
  if (!/^\d{1,8}(?:\.\d{1,2})?$/.test(raw)) return null;
  const [whole, fractional = ""] = raw.split(".");
  const result = Number(whole) * 100 + Number(fractional.padEnd(2, "0"));
  return Number.isSafeInteger(result) ? result : null;
};

const paymentColors = {
  PAID: { bg: "#f0fdf4", text: "#166534", border: "#bbf7d0" },
  PARTIAL: { bg: "#fffbeb", text: "#92400e", border: "#fde68a" },
  UNPAID: { bg: "#fef2f2", text: "#b91c1c", border: "#fecaca" },
  UNVERIFIED: { bg: "#f1f5f9", text: "#475569", border: "#cbd5e1" },
};
const paymentLabels = {
  PAID: "Paid",
  PARTIAL: "Partially Paid",
  UNPAID: "Unpaid",
  UNVERIFIED: "Unverified (Legacy)",
};

function PaymentBadge({ status }) {
  const t = useT();
  const c = paymentColors[status] || paymentColors.UNVERIFIED;
  return (
    <span style={{ ...styles.badge, background: c.bg, color: c.text, border: `1px solid ${c.border}` }}>
      {t(paymentLabels[status] || status || "Unknown")}
    </span>
  );
}

function canShowCollectionForm() {
  // Presentation-only check. Django must separately enforce
  // sales.add_orderpayment on every payment POST.
  try {
    const token = localStorage.getItem("access");
    if (!token) return false;
    const claims = jwtDecode(token);
    return claims.role === "ADMIN" || claims.is_superuser === true;
  } catch {
    return false;
  }
}

const orderIdLabel = (id) => `REC-${String(id).padStart(6, "0")}`;
const prettyDate = (value) => (value ? new Date(value).toLocaleString() : "—");

export default function OrderHistory() {
  const t = useT();
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [orderAction,setOrderAction]=useState(null);
  const [returnOrder, setReturnOrder] = useState(null);
  const [paymentOrder, setPaymentOrder] = useState(null);
  const [paymentLoading, setPaymentLoading] = useState(false);
  const [paymentError, setPaymentError] = useState("");
  const [collection, setCollection] = useState({ amount: "", payment_method: "CASH", notes: "" });
  const [collectionRef, setCollectionRef] = useState("");
  const [isCollecting, setIsCollecting] = useState(false);
  const [collectionSuccess, setCollectionSuccess] = useState("");

  const [currentPage, setCurrentPage] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [hasNext, setHasNext] = useState(false);
  const [hasPrev, setHasPrev] = useState(false);
  const [search, setSearch] = useState("");
  const [activeSearch, setActiveSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [paymentFilter, setPaymentFilter] = useState("ALL");

  const fetchOrders = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const params = { page: currentPage };
      if (activeSearch) params.search = activeSearch;
      if (statusFilter !== "ALL") params.status = statusFilter;
      if (paymentFilter !== "ALL") params.payment_status = paymentFilter;
      const response = await api.get("sales/orders/", { params });
      const list = Array.isArray(response.data) ? response.data : (response.data.results || []);
      setOrders(list);
      setTotalCount(response.data.count ?? list.length);
      setHasNext(Boolean(response.data.next));
      setHasPrev(Boolean(response.data.previous));
    } catch (err) {
      setError(err.response?.data?.detail || "Failed to load order history.");
    } finally {
      setLoading(false);
    }
  }, [currentPage, activeSearch, statusFilter, paymentFilter]);

  useEffect(() => {
    fetchOrders();
  }, [fetchOrders]);

  const handleSearch = () => {
    setCurrentPage(1);
    setActiveSearch(search.trim());
  };

  const openPaymentDetails = async (order) => {
    setPaymentLoading(true);
    setPaymentError("");
    setCollectionSuccess("");
    setCollectionRef("");
    try {
      // Fetch the current balance, not merely the potentially stale page row.
      const response = await api.get(`sales/orders/${order.id}/`);
      setPaymentOrder(response.data);
      setCollection({
        amount: response.data.balance_due || "",
        payment_method: "CASH",
        notes: "",
      });
    } catch (err) {
      setError(err.response?.data?.detail || "Unable to open payment details.");
    } finally {
      setPaymentLoading(false);
    }
  };

  const changeCollection = (field, value) => {
    // New payment details need a new idempotency reference.
    setCollection((previous) => ({ ...previous, [field]: value }));
    setCollectionRef("");
    setPaymentError("");
    setCollectionSuccess("");
  };

  const handleCollectPayment = async (event) => {
    event.preventDefault();
    if (!paymentOrder || isCollecting) return;

    const due = cents(paymentOrder.balance_due);
    const amount = cents(collection.amount);
    if (amount === null || amount <= 0 || due === null || amount > due) {
      setPaymentError("Enter an amount greater than zero and no more than the outstanding balance.");
      return;
    }
    if (!window.crypto?.randomUUID) {
      setPaymentError("Your browser cannot securely generate a payment reference. Use a current browser on localhost/HTTPS.");
      return;
    }

    // Preserve the same UUID after an uncertain network failure. Retrying
    // must not produce a duplicate collection on the server.
    const ref = collectionRef || window.crypto.randomUUID();
    setCollectionRef(ref);
    setIsCollecting(true);
    setPaymentError("");
    setCollectionSuccess("");
    try {
      const response = await api.post(`sales/orders/${paymentOrder.id}/payments/`, {
        amount: (amount / 100).toFixed(2),
        payment_method: collection.payment_method,
        notes: collection.notes.trim(),
        client_reference: ref,
      });
      setPaymentOrder(response.data);
      setCollection({
        amount: response.data.balance_due || "",
        payment_method: "CASH",
        notes: "",
      });
      setCollectionRef("");
      setCollectionSuccess("Payment recorded successfully. The order balance has been updated.");
      await fetchOrders();
    } catch (err) {
      const status = err.response?.status;
      if (status === 403) {
        setPaymentError("Your account does not have the Django sales.add_orderpayment permission. Contact your store administrator.");
      } else if (status === 409) {
        setPaymentError("This payment reference was already used. Close and reopen payment details to refresh the order before trying again.");
      } else if (status === 400) {
        const data = err.response?.data || {};
        setPaymentError(Array.isArray(data.amount) ? data.amount.join(" ") : (data.detail || "The amount was rejected by Django. Refresh the order and try again."));
      } else if (!err.response) {
        setPaymentError("Connection interrupted; payment may have been saved. Use Retry with the same details, or reload payment details before making a different payment.");
      } else {
        setPaymentError(err.response?.data?.detail || "Could not record payment.");
      }
    } finally {
      setIsCollecting(false);
    }
  };

  const getStatusColor = (status) => {
    switch (status) {
      case "COMPLETED": return { bg: "#f0fdf4", text: "#16a34a", border: "#bbf7d0" };
      case "REFUNDED": return { bg: "#fffbeb", text: "#d97706", border: "#fde68a" };
      case "VOID": return { bg: "#fef2f2", text: "#dc2626", border: "#fecaca" };
      default: return { bg: "#f1f5f9", text: "#475569", border: "#e2e8f0" };
    }
  };

  const mayCollect = canShowCollectionForm();
  const collectible = paymentOrder && paymentOrder.status === "COMPLETED" &&
    ["PARTIAL", "UNPAID"].includes(paymentOrder.payment_status) &&
    cents(paymentOrder.balance_due) > 0;

  return (
    <div style={styles.page}>
      <div style={styles.header}>
        <h1 style={styles.title}><T text={"Order History"} /></h1>
        <p style={styles.subtitle}><T text={"Review transactions, customer balances, and payment collections."} /></p>
      </div>

      <div style={styles.actionBar}>
        <div style={styles.searchWrapper}>
          <Search size={18} color="#64748b" />
          <input
            type="text" placeholder={t("Search customer, email, phone, or cashier...")}
            value={search} onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleSearch()}
            style={styles.searchInput}
          />
          <button type="button" onClick={handleSearch} style={styles.searchButton}><T text={"Search"} /></button>
        </div>
        <div style={styles.filterWrapper}>
          <Filter size={18} color="#64748b" />
          <select aria-label={t("Sale status")} value={statusFilter} onChange={(e) => {
            setStatusFilter(e.target.value); setCurrentPage(1);
          }} style={styles.filterSelect}>
            <option value="ALL"><T text={"All Sale Statuses"} /></option>
            <option value="COMPLETED"><T text={"Completed"} /></option>
            <option value="REFUNDED"><T text={"Refunded"} /></option>
            <option value="VOID"><T text={"Void"} /></option>
          </select>
        </div>
        <div style={styles.filterWrapper}>
          <Wallet size={18} color="#64748b" />
          <select aria-label={t("Payment status")} value={paymentFilter} onChange={(e) => {
            setPaymentFilter(e.target.value); setCurrentPage(1);
          }} style={styles.filterSelect}>
            <option value="ALL"><T text={"All Payments"} /></option>
            <option value="PAID"><T text={"Paid"} /></option>
            <option value="PARTIAL"><T text={"Partially Paid"} /></option>
            <option value="UNPAID"><T text={"Unpaid"} /></option>
            <option value="UNVERIFIED"><T text={"Unverified (Legacy)"} /></option>
          </select>
        </div>
        <button type="button" style={styles.actionBtn} onClick={fetchOrders} aria-label={t("Refresh orders")}>
          <RefreshCw size={16} /> <T text={"Refresh"} /></button>
      </div>

      {loading && orders.length === 0 ? (
        <div style={styles.emptyCard}><T text={"Loading orders..."} /></div>
      ) : error ? (
        <div style={styles.errorCard}>{error}</div>
      ) : orders.length === 0 ? (
        <div style={styles.emptyCard}>
          <Inbox size={48} color="#cbd5e1" style={{ marginBottom: 16 }} />
          <h3 style={{ margin: 0, color: "#0f172a" }}><T text={"No orders found"} /></h3>
        </div>
      ) : (
        <div style={styles.tableContainer}>
          <table style={styles.table}>
            <thead><tr>
              <th style={styles.th}><T text={"Order ID"} /></th>
              <th style={styles.th}><T text={"Date"} /></th>
              <th style={styles.th}><T text={"Customer"} /></th>
              <th style={styles.th}><T text={"Sale Type"} /></th>
              <th style={styles.th}><T text={"Payment Method"} /></th>
              <th style={styles.th}><T text={"Order Total"} /></th>
              <th style={styles.th}><T text={"Amount Paid"} /></th>
              <th style={styles.th}><T text={"Balance Due"} /></th>
              <th style={styles.th}><T text={"Payment Status"} /></th>
              <th style={styles.th}><T text={"Sale Status"} /></th>
              <th style={styles.th}><T text={"Due Date"} /></th>
              <th style={{ ...styles.th, textAlign: "right" }}><T text={"Actions"} /></th>
            </tr></thead>
            <tbody>
              {orders.map((order) => (
                <tr key={order.id} style={styles.tr}>
                  <td style={styles.td}><div style={styles.primaryText}>
                    <Receipt size={16} color="#64748b" /> {orderIdLabel(order.id)}
                  </div></td>
                  <td style={styles.td}>{prettyDate(order.created_at)}</td>
                  <td style={styles.td}>
                    <strong style={{ color: "#0f172a" }}>{order.customer_name || "Walk-in Customer"}</strong>
                  </td>
                  <td style={styles.td}>{t(order.order_type || "RETAIL")}</td>
                  <td style={styles.td}>{order.payment_method ? t(({CASH:"Cash", CARD:"Card", BANK:"Bank", KPAY:"KPay", AYA_PAY:"AYA Pay", TRANSFER:"Bank / Mobile Transfer", BANK_TRANSFER:"Bank / Mobile Transfer"}[order.payment_method] || order.payment_method)) : "—"}</td>
                  <td style={styles.td}><strong>{money(order.total_amount)}</strong>{Number(order.delivery_fee)>0&&<div style={{fontSize:12}}>{t("Includes delivery fee")}: {money(order.delivery_fee)}</div>}{Number(order.return_allowance)>0&&<div style={{fontSize:12}}>{t("Adjusted total")}: {money(order.adjusted_total)}</div>}</td>
                  <td style={styles.td}>{order.payment_status === "UNVERIFIED" ? "—" : money(order.amount_paid)}</td>
                  <td style={{ ...styles.td, color: Number(order.balance_due) > 0 ? "#b91c1c" : "#475569", fontWeight: 700 }}>
                    {money(order.balance_due)}
                  </td>
                  <td style={styles.td}>{order.status === "VOID" ? <span style={{color:"#64748b"}}>{t("Voided — original payment retained")}</span> : <PaymentBadge status={order.payment_status} />}</td>
                  <td style={styles.td}>
                    <span style={{ ...styles.badge,
                      background: getStatusColor(order.status).bg,
                      color: getStatusColor(order.status).text,
                      border: `1px solid ${getStatusColor(order.status).border}`,
                    }}>
                      {t(order.status || "COMPLETED")}
                    </span>
                  </td>
                  <td style={styles.td}>{order.payment_due_date || "—"}</td>
                  <td style={{ ...styles.td, textAlign: "right" }}>
                    <div style={paymentStyles.actionGroup}>
                      <button type="button" disabled={order.status!=="COMPLETED"} style={styles.actionBtn} onClick={() => setSelectedOrder(order)}>
                        <Eye size={16} /> <T text={"Receipt"} /></button>
                      <button type="button" style={styles.actionBtn} onClick={() => openPaymentDetails(order)} disabled={paymentLoading}>
                        <Wallet size={16} /> <T text={"Payments"} /></button>
                      {canShowCollectionForm() && order.status === "COMPLETED" && <button type="button" style={styles.actionBtn} onClick={()=>setReturnOrder(order)}><T text="Customer returns" /></button>}
                      {mayCollect && order.status === "COMPLETED" && <button type="button" style={styles.actionBtn} onClick={()=>setOrderAction({order,mode:"edit"})}>{t("Edit details")}</button>}
                      {mayCollect && order.status === "COMPLETED" && <button type="button" style={{...styles.actionBtn,color:"#b91c1c"}} onClick={()=>setOrderAction({order,mode:"void"})}>{t("Void / Delete")}</button>}
                      {mayCollect && order.status === "VOID" && <button type="button" style={styles.actionBtn} onClick={()=>setOrderAction({order,mode:"audit"})}>{t("Audit history")}</button>}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div style={styles.pagination}>
        <button disabled={!hasPrev || loading} onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
          style={{ ...styles.pageBtn, opacity: !hasPrev ? 0.5 : 1 }}>
          <T text={"← Previous"} /></button>
        <div style={styles.pageInfo}><T text={"Page "} />{currentPage} · {totalCount} <T text={" order(s)"} /></div>
        <button disabled={!hasNext || loading} onClick={() => setCurrentPage((p) => p + 1)}
          style={{ ...styles.pageBtn, opacity: !hasNext ? 0.5 : 1 }}>
          <T text={"Next →"} /></button>
      </div>

      {orderAction && <OrderActionsModal order={orderAction.order} mode={orderAction.mode} onClose={()=>setOrderAction(null)} onSaved={()=>{setOrderAction(null);fetchOrders();}}/>}
      {returnOrder && <CustomerReturnsModal order={returnOrder} onClose={()=>setReturnOrder(null)} />}
      <ReceiptModal order={selectedOrder} onClose={() => setSelectedOrder(null)} />

      {paymentOrder && (
        <div style={paymentStyles.overlay} role="presentation" onMouseDown={(e) => {
          if (e.target === e.currentTarget && !isCollecting) setPaymentOrder(null);
        }}>
          <div style={paymentStyles.panel} role="dialog" aria-modal="true" aria-label={t("Order payments")}>
            <div style={paymentStyles.modalHeader}>
              <div>
                <h2 style={paymentStyles.modalTitle}><T text={"Payments · "} />{orderIdLabel(paymentOrder.id)}</h2>
                <p style={paymentStyles.muted}>{paymentOrder.customer_name || "Walk-in Customer"}</p>
              </div>
              <button type="button" style={paymentStyles.iconButton} onClick={() => setPaymentOrder(null)}
                disabled={isCollecting} aria-label={t("Close payment details")}><X size={20} /></button>
            </div>

            <div style={paymentStyles.summaryGrid}>
              <div><span style={paymentStyles.muted}><T text={"Order total"} /></span><strong>{money(paymentOrder.total_amount)}</strong></div>
              <div><span style={paymentStyles.muted}><T text={"Received"} /></span><strong>{paymentOrder.payment_status === "UNVERIFIED" ? "—" : money(paymentOrder.amount_paid)}</strong></div>
              <div><span style={paymentStyles.muted}><T text={"Outstanding"} /></span>
                <strong style={{ color: Number(paymentOrder.balance_due) > 0 ? "#b91c1c" : "#0f172a" }}>{money(paymentOrder.balance_due)}</strong>
              </div>
            </div>
            {Number(paymentOrder.return_allowance)>0&&<div style={paymentStyles.summaryGrid}>{[["Return allowance",paymentOrder.return_allowance],["Refund paid",paymentOrder.refund_paid],["Net received",paymentOrder.net_paid]].map(([label,value])=><div key={label}><span>{t(label)}</span><strong>{money(value)}</strong></div>)}</div>}
            <div style={paymentStyles.summaryMeta}>
              <PaymentBadge status={paymentOrder.payment_status} />
              {paymentOrder.payment_due_date && <span><T text={"Due: "} />{paymentOrder.payment_due_date}</span>}
              <span><T text={"Sale: "} />{t(paymentOrder.status)}</span>
            </div>
            {paymentOrder.payment_notes && <p style={paymentStyles.note}><T text={"Checkout note: "} />{paymentOrder.payment_notes}</p>}

            <h3 style={paymentStyles.sectionTitle}><T text={"Payment history"} /></h3>
            {Array.isArray(paymentOrder.payments) && paymentOrder.payments.length > 0 ? (
              <div style={paymentStyles.historyList}>
                {paymentOrder.payments.map((p) => (
                  <div key={p.id} style={paymentStyles.historyRow}>
                    <div>
                      <strong>{money(p.amount)}</strong>
                      <div style={paymentStyles.muted}>{prettyDate(p.created_at)} · {t(({CASH:"Cash", CARD:"Card", BANK:"Bank", KPAY:"KPay", AYA_PAY:"AYA Pay", TRANSFER:"Bank / Mobile Transfer", BANK_TRANSFER:"Bank / Mobile Transfer"}[p.payment_method] || p.payment_method))} · {p.source}</div>
                      {p.notes && <div style={paymentStyles.muted}>{p.notes}</div>}
                      {p.received_by && <div style={paymentStyles.muted}><T text={"Received by: "} />{p.received_by}</div>}
                    </div>
                  </div>
                ))}
              </div>
            ) : <p style={paymentStyles.muted}><T text={"No recorded payments."} /></p>}

            {collectionSuccess && <div style={paymentStyles.success} role="status">{collectionSuccess}</div>}
            {paymentError && <div style={paymentStyles.error} role="alert">{paymentError}</div>}

            {collectible && mayCollect && (
              <form onSubmit={handleCollectPayment} style={paymentStyles.form}>
                <h3 style={paymentStyles.sectionTitle}><T text={"Record a later payment"} /></h3>
                <label style={paymentStyles.label} htmlFor="collection-amount"><T text={"Amount received"} /></label>
                <input id="collection-amount" type="number" inputMode="decimal" min="0.01" step="0.01"
                  max={paymentOrder.balance_due} required value={collection.amount}
                  onChange={(e) => changeCollection("amount", e.target.value)} style={paymentStyles.input} disabled={isCollecting} />
                <label style={paymentStyles.label} htmlFor="collection-method"><T text={"Payment method"} /></label>
                <select id="collection-method" style={paymentStyles.input} value={collection.payment_method}
                  onChange={(e) => changeCollection("payment_method", e.target.value)} disabled={isCollecting}>
                              <option value="CASH">{t("Cash")}</option>
            <option value="BANK">{t("Bank")}</option>
            <option value="KPAY">{t("KPay")}</option>
            <option value="AYA_PAY">{t("AYA Pay")}</option>
                </select>
                <label style={paymentStyles.label} htmlFor="collection-notes"><T text={"Notes (optional)"} /></label>
                <textarea id="collection-notes" rows={2} maxLength={2000} value={collection.notes}
                  onChange={(e) => changeCollection("notes", e.target.value)} style={paymentStyles.input} disabled={isCollecting}
                  placeholder={t("Reference or collection note")} />
                <button type="submit" disabled={isCollecting} style={paymentStyles.primaryButton}>
                  {t(isCollecting ? "Saving payment..." : "Record Payment")}
                </button>
              </form>
            )}
            {collectible && !mayCollect && (
              <p style={paymentStyles.note}><T text={"A store Admin can record follow-up payments, subject to Django payment permissions."} /></p>
            )}
            {paymentOrder.payment_status === "UNVERIFIED" && (
              <p style={paymentStyles.note}><T text={"Legacy payment information has not been reconciled. This order cannot accept new collections yet."} /></p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

const styles = {
  page: { padding: "32px", background: "#f8fafc", minHeight: "100vh" },
  header: { marginBottom: "28px" },
  title: {
    margin: 0,
    fontSize: "28px",
    fontWeight: "800",
    color: "#0f172a",
    letterSpacing: "-0.5px",
  },
  subtitle: { marginTop: "6px", color: "#64748b", fontSize: "15px" },

  actionBar: {
    display: "flex",
    gap: "16px",
    marginBottom: "24px",
    flexWrap: "wrap",
  },
  searchWrapper: {
    flex: "1 1 300px",
    display: "flex",
    alignItems: "center",
    gap: "10px",
    background: "#fff",
    padding: "8px 16px",
    borderRadius: "10px",
    border: "1px solid #e2e8f0",
    boxShadow: "0 1px 3px rgba(0,0,0,0.02)",
  },
  searchInput: {
    border: "none",
    outline: "none",
    width: "100%",
    fontSize: "14px",
    background: "transparent",
    color: "#0f172a",
  },
  searchButton: {
    background: "#f1f5f9",
    border: "none",
    padding: "6px 12px",
    borderRadius: "6px",
    fontWeight: "600",
    color: "#475569",
    cursor: "pointer",
  },
  filterWrapper: {
    display: "flex",
    alignItems: "center",
    gap: "10px",
    background: "#fff",
    padding: "8px 16px",
    borderRadius: "10px",
    border: "1px solid #e2e8f0",
  },
  filterSelect: {
    border: "none",
    outline: "none",
    background: "transparent",
    fontSize: "14px",
    color: "#0f172a",
    fontWeight: "500",
    cursor: "pointer",
  },

  tableContainer: {
    background: "#fff",
    borderRadius: "12px",
    border: "1px solid #e2e8f0",
    overflowX: "auto",
    boxShadow: "0 4px 6px -1px rgba(0,0,0,0.02)",
  },
  table: {
    width: "100%",
    borderCollapse: "collapse",
    textAlign: "left",
    whiteSpace: "nowrap",
  },
  th: {
    padding: "16px 20px",
    borderBottom: "1px solid #e2e8f0",
    color: "#64748b",
    fontWeight: "600",
    fontSize: "13px",
    textTransform: "uppercase",
    background: "#f8fafc",
  },
  tr: { borderBottom: "1px solid #f1f5f9" },
  td: {
    padding: "16px 20px",
    color: "#475569",
    fontSize: "14px",
    verticalAlign: "middle",
  },

  primaryText: {
    display: "flex",
    alignItems: "center",
    gap: "8px",
    color: "#0f172a",
    fontWeight: "700",
  },
  contactRow: {
    display: "flex",
    alignItems: "center",
    gap: "6px",
    color: "#64748b",
    fontSize: "13px",
  },
  badge: {
    padding: "4px 12px",
    borderRadius: "20px",
    fontSize: "12px",
    fontWeight: "700",
    display: "inline-block",
  },
  pill: {
    background: "#f1f5f9",
    color: "#475569",
    padding: "4px 10px",
    borderRadius: "20px",
    fontSize: "13px",
    fontWeight: "600",
  },

  actionBtn: {
    display: "flex",
    alignItems: "center",
    gap: "6px",
    padding: "6px 12px",
    borderRadius: "6px",
    border: "1px solid #e2e8f0",
    background: "#fff",
    color: "#0f172a",
    fontWeight: "600",
    cursor: "pointer",
    fontSize: "13px",
  },

  emptyCard: {
    background: "#fff",
    padding: "64px 20px",
    borderRadius: "12px",
    textAlign: "center",
    border: "1px dashed #cbd5e1",
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    color: "#64748b",
  },
  errorCard: {
    background: "#fef2f2",
    color: "#dc2626",
    padding: "20px",
    borderRadius: "12px",
    border: "1px solid #fecaca",
    fontWeight: "500",
  },

  pagination: {
    marginTop: "24px",
    background: "#fff",
    border: "1px solid #e2e8f0",
    borderRadius: "12px",
    padding: "16px",
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
  },
  pageBtn: {
    padding: "8px 16px",
    borderRadius: "8px",
    border: "1px solid #cbd5e1",
    background: "#fff",
    color: "#334155",
    fontWeight: "600",
    cursor: "pointer",
  },
  pageInfo: { fontSize: "15px", fontWeight: "600", color: "#0f172a" },
};


const paymentStyles = {
  actionGroup: { display: "flex", justifyContent: "flex-end", alignItems: "center", gap: 8 },
  overlay: { position: "fixed", inset: 0, zIndex: 1100, padding: 16, background: "rgba(15, 23, 42, 0.6)", display: "flex", alignItems: "center", justifyContent: "center" },
  panel: { background: "#fff", width: "100%", maxWidth: 560, maxHeight: "92vh", overflowY: "auto", borderRadius: 14, padding: 24, boxSizing: "border-box", boxShadow: "0 20px 50px rgba(0,0,0,.18)" },
  modalHeader: { display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, marginBottom: 16 },
  modalTitle: { fontSize: 19, fontWeight: 750, color: "#0f172a", margin: "0 0 4px" },
  muted: { color: "#64748b", fontSize: 12, margin: "4px 0" },
  iconButton: { border: 0, padding: 8, borderRadius: 8, background: "#f1f5f9", cursor: "pointer" },
  summaryGrid: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))", gap: 12, marginBottom: 12 },
  summaryMeta: { display: "flex", gap: 12, flexWrap: "wrap", alignItems: "center", color: "#475569", fontSize: 13 },
  sectionTitle: { color: "#0f172a", fontSize: 16, fontWeight: 700, margin: "22px 0 12px" },
  historyList: { borderTop: "1px solid #e2e8f0", maxHeight: 230, overflowY: "auto" },
  historyRow: { padding: "10px 0", borderBottom: "1px solid #e2e8f0", color: "#0f172a" },
  form: { display: "flex", flexDirection: "column", gap: 8, borderTop: "1px solid #e2e8f0", marginTop: 18 },
  label: { color: "#334155", fontWeight: 650, fontSize: 13 },
  input: { boxSizing: "border-box", width: "100%", padding: "10px 12px", border: "1px solid #cbd5e1", borderRadius: 8, font: "inherit" },
  primaryButton: { padding: "11px 14px", background: "#2563eb", color: "#fff", border: 0, borderRadius: 8, cursor: "pointer", fontWeight: 700, marginTop: 8 },
  success: { background: "#f0fdf4", border: "1px solid #bbf7d0", color: "#166534", padding: 12, borderRadius: 8, marginTop: 16, fontSize: 13 },
  error: { background: "#fef2f2", border: "1px solid #fecaca", color: "#b91c1c", padding: 12, borderRadius: 8, marginTop: 16, fontSize: 13 },
  note: { background: "#f8fafc", borderRadius: 8, padding: 12, color: "#475569", fontSize: 13, marginTop: 14 },
};
