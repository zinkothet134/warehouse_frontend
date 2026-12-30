import { T, useT, useLanguage } from "../i18n/LanguageContext";
import { useState, useEffect } from "react";
import {
  Plus,
  Search,
  MoreVertical,
  Mail,
  Phone,
  MapPin,
  Users,
  AlertCircle,
  RefreshCw,
} from "lucide-react";
import { Link } from "react-router-dom";
import { jwtDecode } from "jwt-decode";
import SupplierStatementModal from "../components/purchasing/SupplierStatementModal";
import SupplierPaymentCentre from "../components/purchasing/SupplierPaymentCentre";
import DeleteSupplierModal from "./DeleteSupplier";
import EditSupplierModal from "./EditSupplier";
import api from "../libs/api";
import { supplierPageData, supplierLoadHint, supplierDisplayCount } from "../libs/supplierList";
import { payableDisplay, supplierAdminURL } from "../libs/openingPayables";

export default function Suppliers() {
  const t = useT();
  const { language } = useLanguage();
  const tx = (en, my) => language === "my" ? my : en;
  let isAdmin = false;
  try { isAdmin = jwtDecode(localStorage.getItem("access") || "").role === "ADMIN"; } catch {}
  const [statementSupplier, setStatementSupplier] = useState(null);
  const [paymentSupplier, setPaymentSupplier] = useState(null);
  const [suppliers, setSuppliers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [refresh, setRefresh] = useState(0);
  const [openMenu, setOpenMenu] = useState(null);
  const [deleteSupplier, setDeleteSupplier] = useState(null);
  const [editSupplier, setEditSupplier] = useState(null);

  const [search, setSearch] = useState("");
  const [activeSearch, setActiveSearch] = useState("");

  const [currentPage, setCurrentPage] = useState(1);
  const [totalSuppliers, setTotalSuppliers] = useState(0);

  const [hasNext, setHasNext] = useState(false);
  const [hasPrev, setHasPrev] = useState(false);

  const executeSearch = () => {
    setLoading(true);
    setActiveSearch(search.trim());
    setCurrentPage(1);
    setRefresh(n => n + 1);
  };

  const handleKeyDown = (e) => {
    if (e.key === "Enter") {
      executeSearch();
    }
  };

  const retryLoading = () => {
    setLoading(true);
    setRefresh(n => n + 1);
  };

  useEffect(() => {
    const controller = new AbortController();
    let live = true;
    api.get("purchasing/suppliers/", {
      params: { page: currentPage, search: activeSearch },
      signal: controller.signal,
    }).then(({ data }) => {
      if (!live) return;
      const { rows, total, next, previous } = supplierPageData(data);
      setSuppliers(rows);
      setError(null);
      setTotalSuppliers(total);
      setHasNext(next);
      setHasPrev(previous);
    }).catch(err => {
      if (!live || err.code === "ERR_CANCELED") return;
      // Keep the UI message safe and localizable; no raw server payload.
      setError(supplierLoadHint(err));
      setHasNext(false);
      setHasPrev(false);
    }).finally(() => {
      if (live) setLoading(false);
    });
    return () => { live = false; controller.abort(); };
  }, [currentPage, activeSearch, refresh]);

  const handleDeleteSuccess = () => {
    // 1. Remove the deleted supplier from the current page's list
    setSuppliers((prevSuppliers) =>
      prevSuppliers.filter((s) => s.id !== deleteSupplier.id),
    );

    // 2. Decrement the total count
    setTotalSuppliers((prevTotal) => prevTotal - 1);

    // 3. Clear the state to close the modal
    setDeleteSupplier(null);
  };

  const handleEditSuccess = (updatedSupplier) => {
    // 1. Close the modal immediately so the user can see the table
    setEditSupplier(null);
    if (updatedSupplier?.id) {
      setSuppliers((prevSuppliers) =>
        prevSuppliers.map((supplier) =>
          supplier.id === updatedSupplier.id ? updatedSupplier : supplier,
        ),
      );
    } else {
      retryLoading();
    }

    // 3. Clear the state to close the modal
    setEditSupplier(null);
  };

  return (
    <div style={styles.page}>
      {/* HEADER */}
      <div style={styles.header}>
        <div>
          <h1 style={styles.title}><T text={"Suppliers"} /></h1>
          <p style={styles.subtitle}>
            <T text={"Manage your vendors and warehouse partners."} /></p>
        </div>

        <div style={{display:"flex",gap:10,flexWrap:"wrap",alignItems:"center"}}>
        {isAdmin && <Link to="/purchasing/payable-dashboard" style={{...styles.retryButton,textDecoration:"none",color:"#16473c",borderColor:"#c8d9d2"}}>
          {tx("Supplier Payable Dashboard","ပေးသွင်းသူ ပေးရန်ကျန်ငွေစာရင်း")}
        </Link>}
        <Link to="/purchasing/suppliers/add" style={{ textDecoration: "none" }}>
          <button style={styles.addButton}>
            <Plus size={18} />
            <T text={"Add Supplier"} /></button>
        </Link>
        </div>
      </div>

      {/* STATS */}
      <div style={styles.statsGrid}>
        <div style={styles.statCard}>
          <div style={styles.statIcon}>
            <Users size={22} />
          </div>

          <div>
            <div style={styles.statNumber}>{supplierDisplayCount(totalSuppliers, loading, error)}</div>
            <div style={styles.statLabel}><T text={"Total Suppliers"} /></div>
          </div>
        </div>

        <div style={styles.statCard}>
          <div style={styles.statNumber}>{supplierDisplayCount(suppliers.length, loading, error)}</div>
          <div style={styles.statLabel}><T text={"Current Page Results"} /></div>
        </div>
      </div>

      {/* SEARCH */}
      <div style={styles.searchContainer}>
        <div style={styles.searchWrapper}>
          <Search size={18} color="#64748b" />

          <input
            type="text"
            placeholder={t("Search supplier, contact, location...")}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={handleKeyDown}
            style={styles.searchInput}
          />
        </div>

        <button onClick={executeSearch} style={styles.searchButton}>
          <T text={"Search"} /></button>
      </div>

      {/* CONTENT */}
      {loading ? (
        <div style={styles.emptyCard}><T text={"Loading suppliers..."} /></div>
      ) : error ? (
        <div style={styles.errorCard} role="alert">
          <AlertCircle size={23} aria-hidden="true" style={{ flexShrink: 0, marginTop: 2 }} />
          <div style={styles.errorCopy}>
            <strong style={styles.errorTitle}>{t("Unable to load suppliers.")}</strong>
            <p style={styles.errorText}>{t(error)}</p>
          </div>
          <button type="button" style={styles.retryButton} onClick={retryLoading}>
            <RefreshCw size={17} aria-hidden="true" />
            {t("Retry loading")}
          </button>
        </div>
      ) : suppliers.length === 0 ? (
        <div style={styles.emptyCard}><T text={"No suppliers found."} /></div>
      ) : (
        <div style={styles.cardGrid}>
          {/* 👇 Added the array safety check here */}
          {!Array.isArray(suppliers) || suppliers.length === 0 ? (
            <div
              style={{
                color: "#64748b",
                padding: "20px",
                width: "100%",
                gridColumn: "1 / -1",
                textAlign: "center",
              }}
            >
              <T text={"No suppliers available."} /></div>
          ) : (
            suppliers.map((supplier) => (
              <div
                key={supplier.id}
                style={styles.supplierCard}
                className="supplier-card"
              >
                <div style={styles.cardHeader}>
                  <div>
                    <h3 style={styles.supplierName}>{supplier.name}</h3>

                    <div style={styles.address}>
                      <MapPin size={14} />
                      {supplier.address || t("No address")}
                    </div>
                  </div>

                  <div style={{ position: "relative" }}>
                    <button
                      style={styles.actionButton}
                      onClick={() =>
                        setOpenMenu(
                          openMenu === supplier.id ? null : supplier.id,
                        )
                      }
                    >
                      <MoreVertical size={18} />
                    </button>
                    {openMenu === supplier.id && (
                      <div style={styles.dropdown}>
                        <button
                          style={{
                            ...styles.dropdownItem,
                            color: "#8fc511",
                          }}
                          onClick={() => {
                            setEditSupplier(supplier);
                            setOpenMenu(null);
                          }}
                        >
                          <T text={"✏️ Edit"} /></button>

                        <button
                          style={{
                            ...styles.dropdownItem,
                            color: "#dc2626",
                          }}
                          onClick={() => {
                            setDeleteSupplier(supplier);
                            setOpenMenu(null);
                          }}
                        >
                          <T text={"🗑 Delete"} /></button>
                      </div>
                    )}
                  </div>
                </div>

                <div style={styles.divider}></div>

                <div style={styles.contactSection}>
                  <div style={styles.contactRow}>
                    👤 {supplier.contact_name || t("No Contact Assigned")}
                  </div>

                  <div style={styles.contactRow}>
                    <Mail size={15} />
                    {supplier.email || "-"}
                  </div>

                  <div style={styles.contactRow}>
                    <Phone size={15} />
                    {supplier.phone || "-"}
                  </div>
                </div>
                <div style={styles.payablePanel}>
                  <div style={styles.payableRow}>
                    <span>{tx("Opening payable", "စာရင်းဟောင်း ပေးရန်ငွေ")}</span>
                    <strong>{payableDisplay(supplier.opening_balance_due)}</strong>
                  </div>
                  <div style={styles.payableRow}>
                    <span>{tx("PO payable", "ကုန်မှာစာ ပေးရန်ငွေ")}</span>
                    <strong>{payableDisplay(supplier.po_balance_due)}</strong>
                  </div>
                  <div style={{...styles.payableRow, ...styles.payableTotal}}>
                    <span>{tx("Known total payable", "စုစုပေါင်း ပေးရန်ကျန်ငွေ")}</span>
                    <strong>{payableDisplay(supplier.total_payable)}</strong>
                  </div>
                  {supplier.can_manage_opening_balance === true && supplierAdminURL(api.defaults.baseURL, supplier.id) && (
                    <a style={styles.manageOpening} href={supplierAdminURL(api.defaults.baseURL, supplier.id)} target="_blank" rel="noopener noreferrer">
                      {tx("Manage opening balance / record payment", "စာရင်းဟောင်း ပေးရန်ငွေ / ငွေပေးချေမှု မှတ်တမ်းတင်ရန်")}
                    </a>
                  )}
                  {isAdmin && <button type="button" style={{...styles.retryButton, marginTop: 10, width: "100%", color: "#fff", background: "#16473c", borderColor: "#16473c"}} onClick={() => setPaymentSupplier(supplier)}>
                    {tx("Supplier Payment Centre", "ပေးသွင်းသူ ငွေပေးချေမှု")}
                  </button>}
                  {isAdmin && <button type="button" style={{...styles.retryButton, marginTop: 10, width: "100%", color: "#16473c", borderColor: "#c8d9d2"}} onClick={() => setStatementSupplier(supplier)}>
                    {tx("Supplier statement / slip", "ပေးသွင်းသူ စာရင်းရှင်း Slip")}
                  </button>}
                  {Number(supplier.unverified_po_count) > 0 && <p style={styles.payableWarning}>
                    {supplier.unverified_po_count} {tx("unverified POs excluded.", "မစစ်ဆေးရသေးသော ကုန်မှာစာ မပါဝင်ပါ။")}
                  </p>}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* PAGINATION */}
      <div style={styles.pagination}>
        <button
          disabled={loading || !!error || !hasPrev}
          onClick={() => { setLoading(true); setCurrentPage(p => p - 1); }}
          style={{
            ...styles.paginationButton,
            opacity: loading || error || !hasPrev ? 0.5 : 1,
          }}
        >
          <T text={"← Previous"} /></button>

        <div style={styles.pageInfo}><T text={"Page "} />{currentPage}</div>

        <button
          disabled={loading || !!error || !hasNext}
          onClick={() => { setLoading(true); setCurrentPage(p => p + 1); }}
          style={{
            ...styles.paginationButton,
            opacity: loading || error || !hasNext ? 0.5 : 1,
          }}
        >
          <T text={"Next →"} /></button>
      </div>
      {paymentSupplier && <SupplierPaymentCentre key={paymentSupplier.id} supplier={paymentSupplier} onClose={()=>setPaymentSupplier(null)} onRecorded={retryLoading} />}
      {statementSupplier && <SupplierStatementModal key={statementSupplier.id} supplier={statementSupplier} onClose={() => setStatementSupplier(null)} />}
      {/* DELETE MODAL */}
      <DeleteSupplierModal
        supplier={deleteSupplier}
        onClose={() => setDeleteSupplier(null)}
        onSuccess={handleDeleteSuccess}
      />

      {/* Edit MODAL */}
      <EditSupplierModal
        supplier={editSupplier}
        onClose={() => setEditSupplier(null)}
        onSuccess={handleEditSuccess}
      />
    </div>
  );
}

const styles = {
  page: {
    padding: "24px",
    background: "#f8fafc",
    minHeight: "100vh",
  },

  header: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    gap: "20px",
    marginBottom: "24px",
  },

  title: {
    margin: 0,
    fontSize: "32px",
    fontWeight: "700",
    color: "#0f172a",
  },

  subtitle: {
    marginTop: "6px",
    color: "#64748b",
  },

  addButton: {
    display: "flex",
    alignItems: "center",
    gap: "8px",
    padding: "12px 20px",
    border: "none",
    borderRadius: "14px",
    background: "linear-gradient(135deg,#2563eb,#3b82f6)",
    color: "#fff",
    fontWeight: "600",
    cursor: "pointer",
    boxShadow: "0 8px 20px rgba(37,99,235,.25)",
  },

  statsGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit,minmax(240px,1fr))",
    gap: "16px",
    marginBottom: "24px",
  },

  statCard: {
    background: "#fff",
    borderRadius: "18px",
    padding: "20px",
    border: "1px solid #e2e8f0",
    display: "flex",
    alignItems: "center",
    gap: "14px",
    boxShadow: "0 2px 8px rgba(0,0,0,.04)",
  },

  statIcon: {
    width: "50px",
    height: "50px",
    borderRadius: "14px",
    background: "#eff6ff",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    color: "#2563eb",
  },

  statNumber: {
    fontSize: "28px",
    fontWeight: "700",
    color: "#0f172a",
  },

  statLabel: {
    color: "#64748b",
    fontSize: "14px",
  },

  searchContainer: {
    display: "flex",
    flexWrap: "wrap",
    gap: "12px",
    marginBottom: "24px",
  },

  searchWrapper: {
    flex: "1 1 300px",
    display: "flex",
    alignItems: "center",
    gap: "10px",
    background: "#fff",
    border: "1px solid #e2e8f0",
    borderRadius: "14px",
    padding: "0 16px",
    minHeight: "54px",
  },

  searchInput: {
    border: "none",
    outline: "none",
    width: "100%",
    fontSize: "15px",
    background: "transparent",
    color: "#0f172a",
  },

  searchButton: {
    minWidth: "130px",
    height: "54px",
    border: "none",
    borderRadius: "14px",
    background: "#2563eb",
    color: "#fff",
    fontWeight: "600",
    cursor: "pointer",
  },

  cardGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fill,minmax(300px,1fr))",
    gap: "20px",
  },

  supplierCard: {
    background: "#fff",
    borderRadius: "18px",
    padding: "20px",
    border: "1px solid #e2e8f0",
    boxShadow: "0 2px 8px rgba(0,0,0,.04)",
    transition: "all .2s ease",
  },

  cardHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "flex-start",
  },

  supplierName: {
    margin: 0,
    fontSize: "18px",
    fontWeight: "700",
    color: "#0f172a",
  },

  address: {
    display: "flex",
    alignItems: "center",
    gap: "6px",
    marginTop: "6px",
    color: "#64748b",
    fontSize: "14px",
  },

  divider: {
    height: "1px",
    background: "#e5e7eb",
    margin: "16px 0",
  },

  contactSection: {
    display: "flex",
    flexDirection: "column",
    gap: "12px",
  },

  contactRow: {
    display: "flex",
    alignItems: "center",
    gap: "10px",
    color: "#475569",
    fontSize: "14px",
  },

  payablePanel: { marginTop: 16, padding: 12, borderRadius: 12, background: "#f8fafc", border: "1px solid #e2e8f0", fontSize: "13px", lineHeight: 1.75 },
  payableRow: { display: "flex", justifyContent: "space-between", alignItems: "baseline", flexWrap: "wrap", gap: "4px 12px", color: "#475569", marginBottom: 6 },
  payableTotal: { borderTop: "1px solid #dbe3ed", paddingTop: 9, marginBottom: 0, color: "#92400e", fontWeight: 700, fontSize: 14 },
  manageOpening: { display: "inline-block", marginTop: 10, color: "#1d4ed8", fontWeight: 650, lineHeight: 1.8 },
  payableWarning: { margin: "8px 0 0", color: "#92400e" },
  actionButton: {
    width: "38px",
    height: "38px",
    borderRadius: "12px",
    border: "1px solid #cbd5e1",
    background: "#f8fafc",
    color: "#334155",
    cursor: "pointer",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
  },

  emptyCard: {
    background: "#fff",
    padding: "40px",
    borderRadius: "18px",
    textAlign: "center",
    border: "1px solid #e2e8f0",
  },

  errorCard: {
    background: "#fff7ed",
    color: "#854d0e",
    padding: "18px 20px",
    borderRadius: "14px",
    border: "1px solid #f4d39d",
    display: "flex",
    alignItems: "flex-start",
    flexWrap: "wrap",
    gap: "12px",
  },
  errorCopy: { flex: "1 1 180px", minWidth: 0, overflowWrap: "anywhere" },
  errorTitle: { fontSize: "16px", fontWeight: 700, lineHeight: 1.65 },
  errorText: { margin: "4px 0 0", fontSize: "14px", lineHeight: 1.75 },
  retryButton: {
    background: "#fff", color: "#854d0e", border: "1px solid #d2a249",
    borderRadius: "9px", minHeight: "44px", padding: "8px 14px",
    font: "inherit", fontSize: "14px", fontWeight: 650, cursor: "pointer",
    display: "inline-flex", alignItems: "center", justifyContent: "center", gap: "8px",
  },

  pagination: {
    marginTop: "24px",
    background: "#fff",
    border: "1px solid #e2e8f0",
    borderRadius: "18px",
    padding: "16px",
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    gap: "12px",
  },

  paginationButton: {
    minWidth: "120px",
    height: "42px",
    borderRadius: "12px",
    border: "1px solid #cbd5e1",
    background: "#635b5b",
    color: "white",
    fontWeight: "600",
    cursor: "pointer",
  },

  pageInfo: {
    fontSize: "18px",
    fontWeight: "700",
    color: "#0f172a",
  },
  dropdown: {
    position: "absolute",
    top: "45px",
    right: 0,
    width: "160px",
    background: "#fff",
    border: "1px solid #e2e8f0",
    borderRadius: "12px",
    boxShadow: "0 10px 25px rgba(0,0,0,.08)",
    overflow: "hidden",
    zIndex: 100,
  },

  dropdownItem: {
    width: "100%",
    padding: "12px 16px",
    border: "none",
    background: "transparent",
    textAlign: "left",
    cursor: "pointer",
    textDecoration: "none",
    color: "#334155",
    display: "block",
  },
};
