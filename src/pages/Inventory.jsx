import { T, useT, useLanguage } from "../i18n/LanguageContext";
// src/pages/Inventory.jsx

import React, { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import api from "../libs/api";

export default function Inventory() {
  const t = useT();
  const { language } = useLanguage();
  const label = (en, my) => language === "my" ? my : en;
  const [stockLevels, setStockLevels] = useState([]);
  const [totalDatabaseSKUs, setTotalDatabaseSKUs] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Pagination State
  const [currentPage, setCurrentPage] = useState(1);
  const [hasNext, setHasNext] = useState(false);
  const [hasPrev, setHasPrev] = useState(false);

  // Search State
  const [search, setSearch] = useState("");
  const [activeSearch, setActiveSearch] = useState("");

  const [ordering, setOrdering] = useState("variant__product__name");
  const [retry, setRetry] = useState(0);
  const pendingSearch = search.trim() !== activeSearch;

  useEffect(() => {
    const timer = setTimeout(() => {
      setActiveSearch(search.trim());
      setCurrentPage(1);
    }, search.trim() ? 300 : 0);
    return () => clearTimeout(timer);
  }, [search]);

  const executeSearch = () => {
    setActiveSearch(search.trim());
    setCurrentPage(1);
  };

  const handleKeyDown = (e) => {
    if (e.key === "Enter" && !e.nativeEvent.isComposing) {
      e.preventDefault();
      executeSearch();
    }
  };

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    const fetchInventory = async () => {
      setLoading(true);
      setError(null);
      try {
        // 1. Removed the leading slash so it respects the api.js baseURL
        // 2. Wrapped activeSearch in encodeURIComponent for safety
        const response = await api.get(
          "inventory/levels/",
          { signal: controller.signal, params: { page: currentPage, search: activeSearch, ordering } },
        );

        if (!active) return;
        setStockLevels(response.data.results || response.data);
        setTotalDatabaseSKUs(response.data.count ?? (Array.isArray(response.data) ? response.data.length : 0));

        setHasNext(!!response.data.next);
        setHasPrev(!!response.data.previous);
      } catch (err) {
        if (active && err.name !== "CanceledError" && err.code !== "ERR_CANCELED") {
          setError(true);
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    fetchInventory();

    return () => {
      active = false;
      controller.abort();
    };
  }, [currentPage, activeSearch, ordering, retry]);

  const lowStockCount = Array.isArray(stockLevels)
    ? stockLevels.filter((item) => item.is_low_stock).length
    : 0;
  const totalQuantityOnPage = Array.isArray(stockLevels)
    ? stockLevels.reduce(
        (sum, item) => sum + Number(item.quantity_on_hand || 0),
        0,
      )
    : 0;

  return (
    <div style={styles.page}>
      {/* HEADER */}
      <div style={styles.header}>
        <div>
          <h1 style={styles.pageTitle}><T text={"Warehouse Inventory"} /></h1>
          <p style={styles.subtitle}><T text={"Monitor stock levels across warehouses"} /></p>
        </div>
        <Link to="/inventory/receive" style={{ textDecoration: "none" }}>
          <button style={styles.receiveBtn}><T text={"📦 Receive Stock"} /></button>
        </Link>
      </div>

      {/* STATS */}
      <div style={styles.statsGrid}>
        <StatCard title={label("Matching stock records", "ကိုက်ညီသော စတော့စာရင်းများ")} value={totalDatabaseSKUs} />
        <StatCard
          title={t("Total Quantity (This Page)")}
          value={totalQuantityOnPage}
        />
        <StatCard
          title={t("Low Stock (This Page)")}
          value={lowStockCount}
          color="#dc2626"
        />
      </div>

      {/* LIVE SEARCH AND SORT */}
      <div style={styles.searchWrapper}>
        <div style={styles.searchGroup}>
          <input type="search" aria-label={label("Search stock", "စတော့ရှာရန်")}
            placeholder={label("Search product, SKU, barcode, location...", "ပစ္စည်း၊ SKU၊ ဘားကုဒ်၊ နေရာ ရှာရန်...")}
            value={search} onChange={(e) => setSearch(e.target.value)}
            onKeyDown={handleKeyDown} style={styles.searchInput} />
          {search && <button type="button" style={styles.searchActionBtn}
            aria-label={label("Clear search", "ရှာဖွေမှုရှင်းရန်")}
            onClick={() => { setSearch(""); setActiveSearch(""); setCurrentPage(1); }}>×</button>}
        </div>
        <label style={styles.sortGroup}>
          {label("Sort by", "စီရန်")}
          <select style={styles.sortSelect} value={ordering} onChange={(e) => {
            setOrdering(e.target.value); setCurrentPage(1);
          }}>
            {[
              ["variant__product__name", "Product A–Z", "ပစ္စည်းအမည် (အတက်)"],
              ["-variant__product__name", "Product Z–A", "ပစ္စည်းအမည် (အဆင်း)"],
              ["variant__sku", "SKU A–Z", "SKU (အတက်)"],
              ["-variant__sku", "SKU Z–A", "SKU (အဆင်း)"],
              ["location__name", "Location A–Z", "နေရာ (အတက်)"],
              ["-location__name", "Location Z–A", "နေရာ (အဆင်း)"],
              ["quantity_on_hand", "Quantity: low to high", "လက်ကျန် အနည်းမှအများ"],
              ["-quantity_on_hand", "Quantity: high to low", "လက်ကျန် အများမှအနည်း"],
              ["stock_status", "Low stock first", "လက်ကျန်နည်းသည်များ အရင်"],
              ["-stock_status", "In stock first", "လက်ကျန်ရှိသည်များ အရင်"],
              ["-last_updated", "Recently updated", "နောက်ဆုံးပြင်ဆင်ထားသည်များ"],
              ["last_updated", "Oldest updated", "အရင်ပြင်ဆင်ထားသည်များ"],
            ].map(([value, en, my]) => <option key={value} value={value}>{label(en, my)}</option>)}
          </select>
        </label>
      </div>
      <div role="status" style={{ color: "#475569", fontSize: 14, marginBottom: 12 }}>
        {loading || pendingSearch ? label("Searching…", "ရှာဖွေနေသည်…") : error ? label("Results unavailable", "ရလဒ်မရရှိပါ") : `${totalDatabaseSKUs} ${label("stock records found", "စတော့စာရင်း တွေ့ရှိသည်")}`}
      </div>
      {error && <div style={styles.error}>
        {label("Failed to load inventory data.", "စတော့စာရင်း ရယူ၍မရပါ။")}{" "}
        <button type="button" style={styles.pageBtn} onClick={() => setRetry(n => n + 1)}>{label("Retry", "ထပ်မံကြိုးစားရန်")}</button>
      </div>}

      {/* INVENTORY TABLE */}
      <div
        style={{
          opacity: (loading || pendingSearch || error) && stockLevels.length > 0 ? 0.5 : 1,
          transition: "opacity 0.2s",
        }}
      >
        {stockLevels.length === 0 && !loading && !error ? (
          <div style={styles.emptyState}><T text={"No inventory records found."} /></div>
        ) : (
          <div style={styles.tableContainer}>
            <table style={styles.table}>
              <thead>
                <tr>
                  <th style={styles.th}><T text={"SKU"} /></th>
                  <th style={styles.th}><T text={"Product Name"} /></th>
                  <th style={styles.th}><T text={"Location"} /></th>
                  <th style={styles.th}><T text={"Quantity"} /></th>
                  <th style={styles.th}><T text={"Status"} /></th>
                </tr>
              </thead>
              <tbody>
                {!Array.isArray(stockLevels) || stockLevels.length === 0 ? (
                  /* 2. TRUE: Show fallback row */
                  <tr>
                    <td
                      colSpan="5"
                      style={{
                        textAlign: "center",
                        padding: "20px",
                        color: "#64748b",
                      }}
                    >
                      <T text={"No stock data available."} /></td>
                  </tr>
                ) : (
                  stockLevels.map((item) => (
                    <tr key={item.id} style={styles.tr}>
                      <td style={styles.td}>
                        <span style={styles.skuText}>{item.sku}</span>
                      </td>
                      <td style={styles.td}>
                        <strong style={{ color: "#0f172a", fontSize: "15px" }}>
                          {item.product_name}
                        </strong>
                      </td>
                      <td style={styles.td}>
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: "6px",
                          }}
                        >
                          📍 {item.location_name}
                        </div>
                      </td>
                      <td style={styles.td}>
                        <span style={styles.quantityText}>
                          {item.quantity_on_hand}
                        </span>
                      </td>
                      <td style={styles.td}>
                        {item.is_low_stock ? (
                          <span style={styles.lowStockBadge}><T text={"Low Stock"} /></span>
                        ) : (
                          <span style={styles.inStockBadge}><T text={"In Stock"} /></span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* PAGINATION CONTROLS */}
      {totalDatabaseSKUs > 0 && (
        <div style={styles.paginationControls}>
          <button
            style={styles.pageBtn}
            disabled={!hasPrev || loading || pendingSearch || !!error}
            onClick={() => setCurrentPage((prev) => prev - 1)}
          >
            <T text={"← Previous"} /></button>

          <span style={styles.pageIndicator}><T text={"Page "} />{currentPage}</span>

          <button
            style={styles.pageBtn}
            disabled={!hasNext || loading || pendingSearch || !!error}
            onClick={() => setCurrentPage((prev) => prev + 1)}
          >
            <T text={"Next →"} /></button>
        </div>
      )}
    </div>
  );
}

function StatCard({ title, value, color = "#0f172a" }) {
  return (
    <div style={styles.statCard}>
      <div style={{ ...styles.statValue, color }}>{value}</div>
      <div style={styles.statTitle}>{title}</div>
    </div>
  );
}

const styles = {
  page: {
    maxWidth: "1400px",
    margin: "0 auto",
    padding: "clamp(12px, 2vw, 24px)",
    background: "#f8fafc",
    minHeight: "100vh",
  },
  error: {
    padding: "20px",
    textAlign: "center",
    color: "#dc2626",
    fontWeight: "600",
    background: "#fef2f2",
    borderRadius: "12px",
    border: "1px solid #fecaca",
    marginBottom: "24px",
  },
  header: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "flex-start",
    flexWrap: "wrap",
    gap: "16px",
    marginBottom: "28px",
  },
  pageTitle: {
    margin: 0,
    fontSize: "28px",
    fontWeight: "800",
    color: "#0f172a",
    letterSpacing: "-0.5px",
  },
  subtitle: { marginTop: "6px", color: "#64748b", fontSize: "15px" },
  receiveBtn: {
    display: "flex",
    alignItems: "center",
    gap: "8px",
    padding: "10px 18px",
    border: "none",
    borderRadius: "10px",
    background: "#2563eb",
    color: "#fff",
    fontWeight: "600",
    fontSize: "14px",
    cursor: "pointer",
    boxShadow: "0 4px 12px rgba(37,99,235,0.2)",
  },
  statsGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit,minmax(min(100%, 155px),1fr))",
    gap: "16px",
    marginBottom: "24px",
  },
  statCard: {
    background: "#fff",
    borderRadius: "12px",
    padding: "14px",
    boxShadow: "0 1px 3px rgba(0,0,0,.02)",
    border: "1px solid #e2e8f0",
  },
  statValue: { fontSize: "26px", fontWeight: "700" },
  statTitle: {
    marginTop: "8px",
    color: "#64748b",
    fontSize: "14px",
    fontWeight: "500",
  },

  // New Search Styles
  searchWrapper: {
    display: "flex", flexWrap: "wrap", alignItems: "center",
    gap: "10px", marginBottom: "12px",
  },
  searchGroup: { display: "flex", flex: "1 1 260px", minWidth: 0, gap: 6 },
  searchInput: {
    flex: 1, minWidth: 0, minHeight: 44, padding: "10px 12px",
    borderRadius: 8, border: "1px solid #cbd5e1", boxSizing: "border-box",
    fontSize: 16, color: "#0f172a", background: "#fff",
  },
  searchActionBtn: {
    minWidth: 44, minHeight: 44, background: "#fff", color: "#334155",
    border: "1px solid #cbd5e1", borderRadius: 8, fontSize: 22, cursor: "pointer",
  },
  sortGroup: { display: "flex", alignItems: "center", flexWrap: "wrap", gap: 8, color: "#334155", fontSize: 14 },
  sortSelect: { minHeight: 44, maxWidth: "100%", padding: "8px 10px", border: "1px solid #cbd5e1", borderRadius: 8, background: "#fff", color: "#0f172a", fontSize: 16 },

  // MODERN TABLE STYLES
  tableContainer: {
    background: "#fff",
    borderRadius: "12px",
    border: "1px solid #e2e8f0",
    overflowX: "auto",
    boxShadow:
      "0 4px 6px -1px rgba(0,0,0,0.02), 0 2px 4px -2px rgba(0,0,0,0.02)",
  },
  table: {
    width: "100%",
    borderCollapse: "collapse",
    textAlign: "left",
    whiteSpace: "nowrap",
  },
  th: {
    padding: "12px 12px",
    borderBottom: "1px solid #e2e8f0",
    color: "#64748b",
    fontWeight: "600",
    fontSize: "13px",
    textTransform: "uppercase",
    letterSpacing: "0.5px",
    background: "#f8fafc",
  },
  tr: { borderBottom: "1px solid #f1f5f9" },
  td: {
    padding: "12px 12px",
    color: "#475569",
    fontSize: "14px",
    verticalAlign: "middle",
  },
  skuText: {
    fontFamily: "monospace",
    fontWeight: "700",
    color: "#2563eb",
    background: "#eff6ff",
    padding: "4px 8px",
    borderRadius: "6px",
  },
  quantityText: {
    fontSize: "16px",
    fontWeight: "700",
    color: "#0f172a",
  },
  lowStockBadge: {
    background: "#fef2f2",
    color: "#dc2626",
    padding: "6px 12px",
    borderRadius: "20px",
    fontSize: "12px",
    fontWeight: "700",
    border: "1px solid #fecaca",
    display: "inline-block",
  },
  inStockBadge: {
    background: "#f0fdf4",
    color: "#16a34a",
    padding: "6px 12px",
    borderRadius: "20px",
    fontSize: "12px",
    fontWeight: "700",
    border: "1px solid #bbf7d0",
    display: "inline-block",
  },
  emptyState: {
    background: "#fff",
    padding: "60px",
    borderRadius: "12px",
    textAlign: "center",
    color: "#64748b",
    border: "1px dashed #cbd5e1",
  },

  // Pagination
  paginationControls: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: "24px",
    padding: "16px",
    background: "#fff",
    borderRadius: "12px",
    border: "1px solid #e2e8f0",
    boxShadow: "0 1px 3px rgba(0,0,0,0.02)",
  },
  pageBtn: {
    padding: "8px 16px",
    borderRadius: "8px",
    border: "1px solid #cbd5e1",
    background: "#fff",
    cursor: "pointer",
    fontWeight: "600",
    color: "#334155",
  },
  pageIndicator: {
    fontWeight: "600",
    color: "#0f172a",
    fontSize: "15px",
  },
};
