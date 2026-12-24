import { T, useT, useLanguage } from "../i18n/LanguageContext";
import React, { useState, useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import api from "../libs/api";
import { jwtDecode } from "jwt-decode";
import {
  Search,
  X,
  Plus,
  Package,
  ChevronDown,
  ChevronUp,
  Layers,
  MessageCircle,
  Camera,
  Download,
  PencilLine,
} from "lucide-react";
import ActionButtons from "../components/common/ActionButtons";
import DeleteConfirmModal from "../components/common/DeleteConfirmModal";
import EditModal from "../components/common/EditModal";
import ProductPhotoModal from "../components/common/ProductPhotoModal";
import { useProductThumbnails } from "../libs/useProductThumbnails";
import { requestPriceList, priceListError, savePriceList } from "../libs/priceListDownload";

export default function Products() {
  const t = useT();
  const { language } = useLanguage();
  const label = (en, mm) => language === "my" ? mm : en;
  const navigate = useNavigate();
  let canPublishViber = false;
  try { canPublishViber = jwtDecode(localStorage.getItem("access") || "").role === "ADMIN"; } catch { /* Non-admin or invalid session. */ }
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [totalProducts, setTotalProducts] = useState(0);
  const [exportingPrices, setExportingPrices] = useState(false);
  const [priceExportError, setPriceExportError] = useState("");
  // The backend enforces the real Admin/tenant access check.
  const canExportPrices = canPublishViber;
  const exportMessages = {
    permission: label("Only a signed-in business admin can download the cost-inclusive price list.", "ဝယ်ဈေးပါသော ဈေးနှုန်းစာရင်းကို ဆိုင်၏ စီမံသူသာ ထုတ်ယူနိုင်ပါသည်။"),
    unavailable: label("Price list export is not available. Contact your administrator.", "ဈေးနှုန်းစာရင်း ထုတ်ယူ၍မရသေးပါ။ ဆိုင်၏ စီမံသူကို ဆက်သွယ်ပါ။"),
    connection: label("Unable to download the price list. Check the connection and try again.", "ဈေးနှုန်းစာရင်း ရယူ၍မရပါ။ ချိတ်ဆက်မှုကို စစ်ဆေးပြီး ပြန်ကြိုးစားပါ။"),
    failed: label("Could not create the price list. Please try again or contact your administrator.", "ဈေးနှုန်းစာရင်း ဖိုင်ပြုလုပ်၍မရပါ။ ပြန်ကြိုးစားပါ။ မရပါက ဆိုင်၏ စီမံသူကို ဆက်သွယ်ပါ။"),
  };

  const downloadPrices = async () => {
    if (!canExportPrices || exportingPrices) return;
    setPriceExportError("");
    setExportingPrices(true);
    try {
      const file = await requestPriceList(api, language);
      savePriceList(file);
    } catch (err) {
      setPriceExportError(priceListError(err));
    } finally {
      setExportingPrices(false);
    }
  };

  // Delete Modal State
  const [deleteModal, setDeleteModal] = useState({
    isOpen: false,
    id: null,
    type: "",
    name: "",
  });
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState(null);

  // Edit Modal State
  const [editModal, setEditModal] = useState({ isOpen: false, variant: null });
  const [editForm, setEditForm] = useState({
    wholesale_price: "",
    retail_price: "",
  });
  const [isSaving, setIsSaving] = useState(false);
  const [editError, setEditError] = useState(null);

  // Pagination State
  const [criteria, setCriteria] = useState({ page: 1, search: "", ordering: "-id" });
  const { page: currentPage, search: activeSearch, ordering } = criteria;
  const [hasNext, setHasNext] = useState(false);
  const [hasPrev, setHasPrev] = useState(false);
  const [search, setSearch] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [expandedRowId, setExpandedRowId] = useState(null);
  const [photoProduct, setPhotoProduct] = useState(null);
  const [photoRefresh, setPhotoRefresh] = useState(0);
  const productPhotos = useProductThumbnails(Array.isArray(products) ? products.map(p => p.id) : [], true, photoRefresh);
  const searchPending = search.trim() !== activeSearch;
  const busy = loading || searchPending;

  useEffect(() => {
    if (!searchPending) return;
    const timer = setTimeout(() => {
      setLoading(true);
      setExpandedRowId(null);
      setCriteria(prev => ({ ...prev, page: 1, search: search.trim() }));
    }, 300);
    return () => clearTimeout(timer);
  }, [search, searchPending]);

  const clearSearch = () => {
    setSearch("");
    if (activeSearch !== "" || currentPage !== 1) {
      setLoading(true);
      setExpandedRowId(null);
      setCriteria(prev => ({ ...prev, page: 1, search: "" }));
    }
  };
  const changeSort = (value) => {
    setLoading(true);
    setExpandedRowId(null);
    setCriteria(prev => ({ ...prev, page: 1, ordering: value, search: search.trim() }));
  };
  const changePage = (delta) => {
    setLoading(true);
    setExpandedRowId(null);
    setCriteria(prev => ({ ...prev, page: prev.page + delta }));
  };
  const fetchCatalog = () => setRefresh(n => n + 1);

  useEffect(() => {
    const controller = new AbortController();
    let live = true;
    setLoading(true);
    setError(null);
    api.get("products/catalog/", {
      params: { page: currentPage, search: activeSearch, ordering },
      signal: controller.signal,
    }).then(({ data }) => {
      if (!live) return;
      const rows = data.results || data;
      setProducts(rows);
      setTotalProducts(data.count ?? rows.length);
      setHasNext(Boolean(data.next));
      setHasPrev(Boolean(data.previous));
    }).catch(err => {
      if (!live) return;
      if (err.response?.status === 404 && currentPage > 1) {
        setCriteria(prev => ({ ...prev, page: prev.page - 1 }));
        return;
      }
      setError("Failed to load product catalog.");
    }).finally(() => {
      if (live) setLoading(false);
    });
    return () => { live = false; controller.abort(); };
  }, [currentPage, activeSearch, ordering, refresh]);

  const toggleRow = (productId) => {
    setExpandedRowId((prev) => (prev === productId ? null : productId));
  };

  // --- ACTION HANDLERS ---
  const handleEditProduct = (productId) => {
    navigate(`/products/edit/${productId}`);
  };

  const confirmDeleteProduct = (product) => {
    setDeleteError(null);
    setDeleteModal({
      isOpen: true,
      id: product.id,
      type: "Product",
      name: product.name,
    });
  };

  const handleEditVariantClick = (variant) => {
    setEditForm({
      wholesale_price: variant.wholesale_price,
      retail_price: variant.retail_price,
    });
    setEditModal({ isOpen: true, variant: variant });
    setEditError(null);
  };

  const handleSaveVariant = async () => {
    setIsSaving(true);
    try {
      await api.patch(`products/variants/${editModal.variant.id}/`, {
        wholesale_price: editForm.wholesale_price,
        retail_price: editForm.retail_price,
      });
      setEditModal({ ...editModal, isOpen: false });
      fetchCatalog(); // Refresh table
    } catch (err) {
      setEditError("Failed to update prices. Please check your inputs.");
    } finally {
      setIsSaving(false);
    }
  };

  const confirmDeleteVariant = (variant) => {
    setDeleteError(null);
    setDeleteModal({
      isOpen: true,
      id: variant.id,
      type: "Variant",
      name: `SKU: ${variant.sku}`,
    });
  };

  const executeDelete = async () => {
    setIsDeleting(true);
    setDeleteError(null);
    try {
      if (deleteModal.type === "Product") {
        await api.delete(`products/catalog/${deleteModal.id}/`);
      } else {
        await api.delete(`products/variants/${deleteModal.id}/`);
      }
      setDeleteModal({ ...deleteModal, isOpen: false });
      fetchCatalog(); // Refresh the list
    } catch (err) {
      setDeleteError(
        "Cannot delete this item. It may be tied to existing inventory or sales records.",
      );
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div style={styles.page}>
      {/* HEADER */}
      <div style={styles.header}>
        <div>
          <h1 style={styles.pageTitle}><T text={"Product Catalog"} /></h1>
          <p style={styles.pageSubtitle}>
            <T text={"Manage your master products and variants."} /></p>
        </div>

        <div style={styles.headerActions}>
          {canExportPrices && (
            <Link to="/products/name-update" style={{ ...styles.exportButton, textDecoration: "none" }}>
              <PencilLine size={18} aria-hidden="true" />
              {label("Bulk update names", "အမည်များ အစုလိုက်ပြင်ရန်")}
            </Link>
          )}
          {canExportPrices && (
            <button
              type="button"
              onClick={downloadPrices}
              disabled={exportingPrices}
              aria-busy={exportingPrices}
              title={label("Export all active SKUs, including cost price", "ဝယ်ဈေးပါဝင်သော လက်ရှိ SKU အားလုံး၏ ဈေးနှုန်းစာရင်း")}
              style={{
                ...styles.exportButton,
                opacity: exportingPrices ? 0.65 : 1,
                cursor: exportingPrices ? "wait" : "pointer",
              }}
            >
              <Download size={18} aria-hidden="true" />
              {exportingPrices
                ? label("Preparing Excel…", "Excel ဖိုင် ပြင်ဆင်နေပါသည်…")
                : label("Download price list (.xlsx)", "ဈေးနှုန်းစာရင်း Excel ထုတ်ရန်")}
            </button>
          )}
          <Link to="/products/add" style={{ textDecoration: "none" }}>
            <button style={styles.addButton}>
              <Plus size={18} /> <T text={"Add Product"} /></button>
          </Link>
        </div>
      </div>
      {priceExportError && <div style={styles.errorCard} role="alert">{exportMessages[priceExportError]}</div>}

      {/* STATS & SEARCH ROW */}
      <div style={styles.actionRow}>
        <div style={styles.statsPill}>
          <Layers size={18} color="#2563eb" />
          <span style={styles.statsText}>
            <strong>{totalProducts}</strong> <T text={"Total Products"} /></span>
        </div>

        <div style={styles.searchWrapper}>
          <Search size={18} color="#64748b" style={{ marginLeft: "12px" }} />
          <input
            type="text"
            placeholder={label("Search name, brand, SKU, barcode...", "အမည်၊ အမှတ်တံဆိပ်၊ SKU၊ ဘားကုဒ် ရှာရန်...")}
            aria-label={label("Search products", "ပစ္စည်းရှာရန်")}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={styles.searchInput}
          />
          {search && <button type="button" onClick={clearSearch} style={styles.searchActionBtn}
            aria-label={label("Clear search", "ရှာဖွေမှု ရှင်းရန်")}><X size={18} /></button>}
        </div>
        <div style={styles.sortWrapper}>
          <label htmlFor="catalog-sort" style={styles.sortLabel}>{label("Sort by", "စီရန်")}</label>
          <select id="catalog-sort" value={ordering} onChange={e => changeSort(e.target.value)} style={styles.sortSelect}>
            {[
              ["-id", "Newest first", "အသစ်မှ အဟောင်းသို့"],
              ["id", "Oldest first", "အဟောင်းမှ အသစ်သို့"],
              ["name", "Name A–Z", "အမည် A–Z"],
              ["-name", "Name Z–A", "အမည် Z–A"],
              ["brand__name", "Brand A–Z", "အမှတ်တံဆိပ် A–Z"],
              ["-brand__name", "Brand Z–A", "အမှတ်တံဆိပ် Z–A"],
              ["category__name", "Category A–Z", "အမျိုးအစား A–Z"],
              ["-category__name", "Category Z–A", "အမျိုးအစား Z–A"],
            ].map(([value, en, mm]) => <option key={value} value={value}>{label(en, mm)}</option>)}
          </select>
        </div>
      </div>

      <div role="status" style={{ minHeight: 24, marginBottom: 8, color: "#475569", fontSize: 13 }}>
        {busy ? label("Searching…", "ရှာဖွေနေသည်…") : !error ? `${totalProducts} ${label("matching products", "ကိုက်ညီသော ပစ္စည်းများ")}` : ""}
      </div>
      {/* MAIN TABLE */}
      {loading && products.length === 0 ? (
        <div style={styles.emptyCard}><T text={"Loading catalog..."} /></div>
      ) : error ? (
        <div style={styles.errorCard}>{label(error, "ပစ္စည်းစာရင်း မရနိုင်ပါ။")} <button style={styles.pageBtn} onClick={fetchCatalog}>{label("Retry", "ပြန်ကြိုးစားရန်")}</button></div>
      ) : products.length === 0 ? (
        <div style={styles.emptyCard}>
          <Package size={48} color="#cbd5e1" style={{ marginBottom: "16px" }} />
          <h3 style={{ margin: "0 0 8px 0", color: "#0f172a" }}>
            <T text={"No products found"} /></h3>
        </div>
      ) : (
        <div
          style={{
            ...styles.tableContainer,
            opacity: busy ? 0.6 : 1,
            pointerEvents: busy ? "none" : "auto",
            transition: "opacity 0.2s",
          }}
        >
          <table style={styles.table}>
            <thead>
              <tr>
                <th style={styles.th}><T text={"Product Name"} /></th>
                <th style={styles.th}><T text={"Brand"} /></th>
                <th style={styles.th}><T text={"Category"} /></th>
                <th style={styles.th}><T text={"Variants"} /></th>
                <th style={{ ...styles.th, textAlign: "left" }}><T text={"Actions"} /></th>
              </tr>
            </thead>
            <tbody>
              {/* SAFELY CHECK ARRAY STATUS */}
              {!Array.isArray(products) || products.length === 0 ? (
                <tr>
                  <td
                    colSpan="5"
                    style={{
                      textAlign: "center",
                      padding: "30px",
                      color: "#64748b",
                    }}
                  >
                    <T text={"No product data available."} /></td>
                </tr>
              ) : (
                products.map((product) => (
                  <React.Fragment key={product.id}>
                    {/* PARENT ROW */}
                    <tr
                      style={{
                        ...styles.tr,
                        ...(expandedRowId === product.id
                          ? styles.trExpanded
                          : {}),
                      }}
                      onClick={() => toggleRow(product.id)}
                    >
                      <td style={styles.td}>
                        <div className="catalog-photo-frame">
                          {productPhotos[product.id] && <img className="catalog-photo-thumb" src={productPhotos[product.id]} alt="" loading="lazy"/>}
                          <strong style={{ color: "#0f172a", fontSize: "15px" }}>{product.name}</strong>
                        </div>
                      </td>
                      <td style={styles.td}>{product.brand_name || "—"}</td>
                      <td style={styles.td}>{product.category_name || "—"}</td>
                      <td style={styles.td}>
                        <span style={styles.variantBadge}>
                          {product.variants?.length || 0}
                        </span>
                      </td>

                      {/* UPDATED: PARENT ACTIONS */}
                      <td style={{ ...styles.td, textAlign: "center" }}>
                        <div
                          style={{
                            display: "flex",
                            justifyContent: "center",
                            alignItems: "center",
                            gap: "16px",
                          }}
                        >
                          <ActionButtons
                            itemName="product"
                            onEdit={() => handleEditProduct(product.id)}
                            onDelete={() => confirmDeleteProduct(product)}
                          />
                          {canPublishViber && <button type="button" style={{...styles.expandBtn, color:"#2563eb", display:"inline-flex", gap:4, alignItems:"center"}} title={label("Manage photo", "ဓာတ်ပုံ ထည့်ရန် / ပြင်ရန်")} aria-label={label("Manage photo", "ဓာတ်ပုံ ထည့်ရန် / ပြင်ရန်")} onClick={e => {e.stopPropagation(); setPhotoProduct(product);}}><Camera size={20}/><span style={{fontSize:12}}>{label("Photo", "ဓာတ်ပုံ")}</span></button>}
                          {canPublishViber && <button type="button" style={{...styles.expandBtn, color:"#6650d8"}} title={label("Publish to Viber", "Viber တွင်တင်ရန်")} aria-label={label("Publish to Viber", "Viber တွင်တင်ရန်")} onClick={e=>{e.stopPropagation();navigate(`/viber?product=${product.id}`);}}><MessageCircle size={20}/></button>}
                          <button style={styles.expandBtn}>
                            {expandedRowId === product.id ? (
                              <ChevronUp size={20} />
                            ) : (
                              <ChevronDown size={20} />
                            )}
                          </button>
                        </div>
                      </td>
                    </tr>

                    {/* NESTED VARIANTS ROW */}
                    {expandedRowId === product.id && (
                      <tr>
                        <td colSpan="5" style={styles.nestedTd}>
                          <div style={styles.nestedContainer}>
                            {!product.variants ||
                            product.variants.length === 0 ? (
                              <div style={styles.noVariants}>
                                <T text={"No variants available."} /></div>
                            ) : (
                              <table style={styles.nestedTable}>
                                <thead>
                                  <tr>
                                    <th style={styles.nestedTh}><T text={"SKU"} /></th>
                                    <th style={styles.nestedTh}><T text={"Color"} /></th>
                                    <th style={styles.nestedTh}><T text={"Size"} /></th>
                                    <th style={styles.nestedTh}><T text={"Wholesale"} /></th>
                                    <th style={styles.nestedTh}><T text={"Retail"} /></th>
                                    {/* UPDATED: NESTED HEADER */}
                                    <th
                                      style={{
                                        ...styles.nestedTh,
                                        textAlign: "center",
                                      }}
                                    >
                                      <T text={"Actions"} /></th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {product.variants.map((variant) => (
                                    <tr
                                      key={variant.id}
                                      style={styles.nestedTr}
                                    >
                                      <td
                                        style={{
                                          ...styles.nestedTdCell,
                                          fontFamily: "monospace",
                                          color: "#475569",
                                        }}
                                      >
                                        {variant.sku}
                                      </td>
                                      <td style={styles.nestedTdCell}>
                                        {variant.color}
                                      </td>
                                      <td style={styles.nestedTdCell}>
                                        {variant.size}
                                      </td>
                                      <td
                                        style={{
                                          ...styles.nestedTdCell,
                                          color: "#2563eb",
                                          fontWeight: "600",
                                        }}
                                      >
                                        $
                                        {Number(
                                          variant.wholesale_price,
                                        ).toFixed(2)}
                                      </td>
                                      <td
                                        style={{
                                          ...styles.nestedTdCell,
                                          color: "#16a34a",
                                          fontWeight: "600",
                                        }}
                                      >
                                        $
                                        {Number(variant.retail_price).toFixed(
                                          2,
                                        )}
                                      </td>
                                      {/* UPDATED: NESTED ACTIONS */}
                                      <td
                                        style={{
                                          ...styles.nestedTdCell,
                                          textAlign: "center",
                                        }}
                                      >
                                        <ActionButtons
                                          itemName="variant"
                                          onEdit={() =>
                                            handleEditVariantClick(variant)
                                          }
                                          onDelete={() =>
                                            confirmDeleteVariant(variant)
                                          }
                                        />
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            )}
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* PAGINATION */}
      {totalProducts > 0 && (
        <div style={styles.pagination}>
          <button
            disabled={!hasPrev || busy}
            onClick={() => changePage(-1)}
            style={{
              ...styles.pageBtn,
              opacity: !hasPrev || busy ? 0.5 : 1,
            }}
          >
            <T text={"← Previous"} /></button>
          <div style={styles.pageInfo}><T text={"Page "} />{currentPage}</div>
          <button
            disabled={!hasNext || busy}
            onClick={() => changePage(1)}
            style={{
              ...styles.pageBtn,
              opacity: !hasNext || busy ? 0.5 : 1,
            }}
          >
            <T text={"Next →"} /></button>
        </div>
      )}

      {/* DELETE CONFIRMATION MODAL */}
      {photoProduct && <ProductPhotoModal key={photoProduct.id} product={photoProduct} onClose={() => setPhotoProduct(null)} onChanged={() => setPhotoRefresh(n => n + 1)}/>}
      <DeleteConfirmModal
        isOpen={deleteModal.isOpen}
        onClose={() => setDeleteModal({ ...deleteModal, isOpen: false })}
        onConfirm={executeDelete}
        itemName={deleteModal.name}
        itemType={deleteModal.type}
        loading={isDeleting}
        error={deleteError}
      />

      {/* EDIT VARIANT PRICE MODAL */}
      <EditModal
        isOpen={editModal.isOpen}
        onClose={() => setEditModal({ ...editModal, isOpen: false })}
        onSave={handleSaveVariant}
        loading={isSaving}
        error={editError}
        title={`Edit Price: ${editModal.variant?.sku || ""}`}
      >
        <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
          <div>
            <label
              style={{
                fontSize: "13px",
                fontWeight: "600",
                color: "#475569",
                marginBottom: "6px",
                display: "block",
              }}
            >
              <T text={"Wholesale Price ($)"} /></label>
            <input
              type="number"
              value={editForm.wholesale_price}
              onChange={(e) =>
                setEditForm({ ...editForm, wholesale_price: e.target.value })
              }
              style={{
                width: "100%",
                padding: "10px",
                borderRadius: "8px",
                border: "1px solid #cbd5e1",
                boxSizing: "border-box",
              }}
            />
          </div>
          <div>
            <label
              style={{
                fontSize: "13px",
                fontWeight: "600",
                color: "#475569",
                marginBottom: "6px",
                display: "block",
              }}
            >
              <T text={"Retail Price ($)"} /></label>
            <input
              type="number"
              value={editForm.retail_price}
              onChange={(e) =>
                setEditForm({ ...editForm, retail_price: e.target.value })
              }
              style={{
                width: "100%",
                padding: "10px",
                borderRadius: "8px",
                border: "1px solid #cbd5e1",
                boxSizing: "border-box",
              }}
            />
          </div>
        </div>
      </EditModal>
    </div>
  );
}

const styles = {
  page: { padding: "clamp(12px, 2vw, 24px)", minWidth: 0, background: "#f8fafc", minHeight: "100vh" },
  header: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: "18px",
    flexWrap: "wrap",
    gap: "16px",
  },
  pageTitle: {
    margin: 0,
    fontSize: "28px",
    fontWeight: "800",
    color: "#0f172a",
    letterSpacing: "-0.5px",
  },
  pageSubtitle: { marginTop: "6px", color: "#64748b", fontSize: "15px" },
  headerActions: {
    display: "flex", alignItems: "center", flexWrap: "wrap", gap: "10px",
  },
  exportButton: {
    display: "inline-flex", alignItems: "center", justifyContent: "center",
    gap: "8px", padding: "10px 16px", minHeight: "42px",
    background: "#ecfdf5", border: "1px solid #a7d9b5", borderRadius: "10px",
    color: "#166534", fontWeight: "650", fontSize: "14px", lineHeight: 1.6,
  },
  addButton: {
    display: "flex",
    alignItems: "center",
    gap: "8px",
    background: "#2563eb",
    color: "#fff",
    border: "none",
    padding: "10px 20px",
    borderRadius: "10px",
    cursor: "pointer",
    fontWeight: "600",
    fontSize: "14px",
  },

  actionRow: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    gap: "16px",
    marginBottom: "12px",
  },
  statsPill: {
    display: "flex",
    alignItems: "center",
    gap: "10px",
    background: "#eff6ff",
    padding: "10px 20px",
    borderRadius: "12px",
    border: "1px solid #bfdbfe",
  },
  statsText: { color: "#1e3a8a", fontSize: "14px" },

  searchWrapper: {
    display: "flex",
    alignItems: "center",
    background: "#fff",
    borderRadius: "8px",
    border: "1px solid #cbd5e1",
    flex: "1 1 240px",
    minWidth: 0,
    maxWidth: "none",
    minHeight: 44,
    overflow: "hidden",
    boxShadow: "0 1px 2px rgba(0,0,0,0.02)",
  },
  searchInput: {
    border: "none",
    outline: "none",
    width: "100%",
    padding: "10px 12px",
    fontSize: "16px",
    minWidth: 0,
    color: "#0f172a",
    background: "transparent",
  },
  searchActionBtn: {
    background: "#f8fafc",
    border: "none",
    borderLeft: "1px solid #cbd5e1",
    padding: "0 12px",
    minWidth: 44,
    display: "grid",
    placeItems: "center",
    alignSelf: "stretch",
    fontWeight: "600",
    color: "#334155",
    cursor: "pointer",
    fontSize: "14px",
    transition: "background 0.2s",
  },

  sortWrapper: { display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", minWidth: 0 },
  sortLabel: { color: "#475569", fontSize: 13, fontWeight: 600 },
  sortSelect: { minHeight: 44, maxWidth: "100%", border: "1px solid #cbd5e1", borderRadius: 8, padding: "8px 10px", fontSize: 16, background: "#fff", color: "#0f172a" },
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
    padding: "12px 14px",
    borderBottom: "1px solid #e2e8f0",
    color: "#64748b",
    fontWeight: "600",
    fontSize: "13px",
    textTransform: "uppercase",
    background: "#f8fafc",
  },
  tr: {
    borderBottom: "1px solid #f1f5f9",
    cursor: "pointer",
    transition: "background 0.2s",
  },
  trExpanded: { background: "#f8fafc" },
  td: {
    padding: "12px 14px",
    color: "#475569",
    fontSize: "14px",
    verticalAlign: "middle",
  },

  variantBadge: {
    background: "#f1f5f9",
    color: "#475569",
    padding: "4px 12px",
    borderRadius: "20px",
    fontSize: "12px",
    fontWeight: "700",
  },
  expandBtn: {
    background: "transparent",
    border: "none",
    color: "#64748b",
    cursor: "pointer",
    display: "flex",
    alignItems: "center",
  },

  nestedTd: { padding: 0, borderBottom: "1px solid #e2e8f0" },
  nestedContainer: {
    background: "#f8fafc",
    padding: "12px 16px",
    borderLeft: "4px solid #2563eb",
  },
  nestedTable: {
    width: "100%",
    borderCollapse: "collapse",
    background: "#fff",
    borderRadius: "8px",
    overflow: "hidden",
    border: "1px solid #e2e8f0",
  },
  nestedTh: {
    padding: "12px 16px",
    borderBottom: "1px solid #e2e8f0",
    color: "#64748b",
    fontWeight: "600",
    fontSize: "12px",
    textTransform: "uppercase",
    background: "#f1f5f9",
  },
  nestedTr: { borderBottom: "1px solid #f1f5f9" },
  nestedTdCell: { padding: "12px 16px", color: "#475569", fontSize: "13px" },
  noVariants: { color: "#94a3b8", fontSize: "14px", fontStyle: "italic" },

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
    padding: "10px 14px",
    minHeight: 44,
    borderRadius: "8px",
    border: "1px solid #cbd5e1",
    background: "#fff",
    color: "#334155",
    fontWeight: "600",
    cursor: "pointer",
    transition: "opacity 0.2s",
  },
  pageInfo: { fontSize: "15px", fontWeight: "600", color: "#0f172a" },
};
