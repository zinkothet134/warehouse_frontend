import { PT as T } from "../components/purchasing/PurchaseTranslate";
import { useState, useEffect, useMemo } from "react";
import { ArrowDownUp, Loader2, Plus, Search, Trash2 } from "lucide-react";
import { jwtDecode } from "jwt-decode";
import { useNavigate } from "react-router-dom";
import api from "../libs/api";
import { fetchAllRows } from "../libs/catalogPagination.js";
import { useLanguage } from "../i18n/LanguageContext";

// UI-only role check; Django remains the authority for payment permissions.
function isBusinessAdmin() {
  try {
    const token = localStorage.getItem("access");
    return Boolean(token && jwtDecode(token).role === "ADMIN");
  } catch {
    return false;
  }
}

const moneyMinor = (input) => {
  const value = String(input ?? "").trim();
  if (!/^\d+(?:\.\d{1,2})?$/.test(value)) return null;
  const num = Math.round(Number(value) * 100);
  return Number.isSafeInteger(num) && num >= 0 ? num : null;
};
const formatAmount = (minor) => (minor / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// The variant endpoint may provide either product_name or a nested product.
// A catalog lookup is used as an optional fallback when neither is present.
const variantProductName = (variant, names) => {
  const productId = typeof variant.product === "object"
    ? variant.product?.id
    : variant.product ?? variant.product_id;
  return (
    variant.product_name ||
    variant.product?.name ||
    variant.product?.title ||
    variant.name ||
    names.byVariant[String(variant.id)] ||
    names.byProduct[String(productId)] ||
    `Product #${productId || variant.id}`
  );
};

const variantOptionLabel = (variant, names) => {
  const name = variantProductName(variant, names);
  const details = [variant.color, variant.size].filter((value) =>
    value !== undefined && value !== null && String(value).trim() !== ""
  );
  const sku = variant.sku || `Variant #${variant.id}`;
  return [name, ...(details.length ? [details.join(" / ")] : []), sku].join(" — ");
};

const alphabetical = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

export default function AddPurchaseOrder() {
  const navigate = useNavigate();
  const { language } = useLanguage();
  const [loadingData, setLoadingData] = useState(true);
  const [catalogLoadFailed, setCatalogLoadFailed] = useState(false);
  const [catalogRetry, setCatalogRetry] = useState(0);
  const [saving, setSaving] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const isAdmin = isBusinessAdmin();
  const [payment, setPayment] = useState({
    amount_paid_now: "0",
    initial_payment_method: "CASH",
    payment_due_date: "",
  });

  // Dropdown Data
  const [suppliers, setSuppliers] = useState([]);
  const [products, setProducts] = useState([]);
  const [catalogNames, setCatalogNames] = useState({ byVariant: {}, byProduct: {} });
  const [variantSort, setVariantSort] = useState("name-asc");

  // Form State
  const [poDetails, setPoDetails] = useState({
    supplier: "",
    expected_delivery: "",
    notes: "",
    status: "DRAFT",
  });

  const [items, setItems] = useState([
    { product_variant: "", quantity: 1, unit_cost: "", search: "" },
  ]);

  const itemTotals = items.map((item) => {
    const cents = moneyMinor(item.unit_cost);
    const qty = Number(item.quantity);
    return cents === null || !Number.isSafeInteger(qty) || qty < 1 ? null : cents * qty;
  });
  const totalMinor = itemTotals.every((n) => n !== null && Number.isSafeInteger(n))
    ? itemTotals.reduce((sum, n) => sum + n, 0)
    : null;
  const paidMinor = moneyMinor(payment.amount_paid_now);
  const balanceMinor = totalMinor === null || paidMinor === null ? null : Math.max(0, totalMinor - paidMinor);

  // Client-side search and ordering apply to the available variant options.
  // They never change IDs, costs, quantities, or the purchase-order payload.
  const sortedVariantOptions = useMemo(() => {
    const variants = products.map((variant) => ({
      ...variant,
      optionName: String(variantProductName(variant, catalogNames)),
      optionLabel: variantOptionLabel(variant, catalogNames),
    }));
    variants.sort((a, b) => {
      const byName = alphabetical.compare(a.optionName, b.optionName);
      const bySku = alphabetical.compare(String(a.sku || ""), String(b.sku || ""));
      if (variantSort === "name-desc") return -byName || bySku;
      if (variantSort === "sku-asc") return bySku || byName;
      if (variantSort === "sku-desc") return -bySku || byName;
      return byName || bySku;
    });
    return variants;
  }, [products, catalogNames, variantSort]);

  const labels = language === "my"
    ? {
        search: "ပစ္စည်းအမည် သို့မဟုတ် SKU ဖြင့်ရှာရန်...",
        sort: "စီရန်",
        nameAsc: "ပစ္စည်းအမည် (က→အ / A–Z)",
        nameDesc: "ပစ္စည်းအမည် (အ→က / Z–A)",
        skuAsc: "SKU (A–Z)",
        skuDesc: "SKU (Z–A)",
        noMatch: "ကိုက်ညီသောပစ္စည်း မတွေ့ပါ",
        matchCount: "မျိုး ရှာတွေ့သည်",
      }
    : {
        search: "Search product name or SKU...",
        sort: "Sort products",
        nameAsc: "Name (A–Z)",
        nameDesc: "Name (Z–A)",
        skuAsc: "SKU (A–Z)",
        skuDesc: "SKU (Z–A)",
        noMatch: "No matching variants",
        matchCount: "matching variants",
      };

  // 1. Fetch dropdown data on mount
  useEffect(() => {
    const controller = new AbortController();
    const signal = controller.signal;
    setLoadingData(true);
    setCatalogLoadFailed(false);
    const fetchDropdownData = async () => {
      try {
        const [variantRows, supplierRows] = await Promise.all([
          fetchAllRows(api, "products/variants/", { signal }),
          fetchAllRows(api, "purchasing/suppliers/", { signal, allowArray: true }),
        ]);
        if (signal.aborted) return;
        setProducts(variantRows);
        setSuppliers(supplierRows);

        // If a legacy variant has only its product ID, load all catalog pages
        // for names too. A failed optional lookup does not discard valid SKUs.
        if (variantRows.some(v => !v.product_name && !v.product?.name && !v.name)) {
          try {
            const catalogRows = await fetchAllRows(api, "products/catalog/", { signal });
            const byVariant = {};
            const byProduct = {};
            for (const product of catalogRows) {
              if (!product?.name) continue;
              byProduct[String(product.id)] = product.name;
              for (const variant of product.variants || []) {
                byVariant[String(variant.id)] = product.name;
              }
            }
            if (!signal.aborted) setCatalogNames({ byVariant, byProduct });
          } catch {
            if (!signal.aborted) console.warn("Optional product-name lookup failed.");
          }
        }
      } catch {
        if (!signal.aborted) {
          setProducts([]);
          setSuppliers([]);
          setCatalogLoadFailed(true);
        }
      } finally {
        if (!signal.aborted) setLoadingData(false);
      }
    };
    fetchDropdownData();
    return () => controller.abort();
  }, [catalogRetry]);

  // 2. Handlers for Parent Details
  const handleDetailChange = (e) => {
    const { name, value } = e.target;
    setPoDetails((prev) => ({ ...prev, [name]: value }));
  };

  // 3. Handlers for Dynamic Items
  const handleItemChange = (index, field, value) => {
    setItems((previous) => previous.map((item, row) =>
      row === index
        ? { ...item, [field]: value, ...(field === "product_variant" ? { search: "" } : {}) }
        : item
    ));
  };

  const addItemRow = () => {
    setItems((previous) => [...previous, { product_variant: "", quantity: 1, unit_cost: "", search: "" }]);
  };

  const removeItemRow = (index) => {
    if (items.length > 1) {
      setItems(items.filter((_, i) => i !== index));
    }
  };

  // 4. Create purchase order and (optional) initial supplier payment
  const handleSubmit = async (e) => {
    e.preventDefault();
    if (saving) return;
    setSubmitError("");
    if (!poDetails.supplier) return setSubmitError("Please select a supplier.");
    if (!items.every((item, index) => item.product_variant && itemTotals[index] !== null)) {
      return setSubmitError("Select footwear variants and enter valid quantities and unit costs.");
    }
    if (totalMinor === null || !Number.isSafeInteger(totalMinor) || totalMinor <= 0) {
      return setSubmitError("Enter a valid positive purchase total.");
    }
    if (paidMinor === null || paidMinor > totalMinor) {
      return setSubmitError("Supplier payment must be between zero and the order total.");
    }
    if (paidMinor > 0 && !isAdmin) {
      return setSubmitError("Only a business Admin may record supplier payments.");
    }

    setSaving(true);
    try {
      const payload = {
        ...poDetails,
        expected_delivery: poDetails.expected_delivery || null,
        payment_due_date: payment.payment_due_date || null,
        amount_paid_now: (paidMinor / 100).toFixed(2),
        initial_payment_method: payment.initial_payment_method,
        items: items.map((item) => ({
          product_variant: Number(item.product_variant),
          quantity: Number(item.quantity),
          unit_cost: (moneyMinor(item.unit_cost) / 100).toFixed(2),
        })),
      };
      await api.post("purchasing/purchase-orders/", payload);
      navigate("/purchasing/purchase-orders");
    } catch (err) {
      const data = err.response?.data;
      setSubmitError(
        typeof data?.detail === "string" ? data.detail
          : typeof data === "object" && data !== null
            ? Object.entries(data).map(([key, value]) => `${key}: ${Array.isArray(value) ? value.join(", ") : String(value)}`).join(" · ")
            : "Failed to create purchase order. Check your connection and data."
      );
    } finally {
      setSaving(false);
    }
  };

  if (loadingData) return <div style={styles.page}><T text={"Loading form data..."} /></div>;

  if (catalogLoadFailed) return <div style={styles.page}>
    <p role="alert">{language === "my" ? "ပစ္စည်းစာရင်း အပြည့်အစုံ မရနိုင်သေးပါ။ အင်တာနက်ချိတ်ဆက်မှုကို စစ်ပြီး ပြန်ကြိုးစားပါ။" : "Unable to load the complete product list. Check your connection and retry."}</p>
    <button type="button" onClick={() => setCatalogRetry(n => n + 1)}>{language === "my" ? "ပြန်ကြိုးစားရန်" : "Retry"}</button>
  </div>;

  return (
    <div style={styles.page}>
      <div style={styles.card}>
        <div style={styles.header}>
          <h2 style={styles.title}><T text={"Create Purchase Order"} /></h2>
        </div>

        <form onSubmit={handleSubmit} style={styles.form}>
          {/* PARENT DETAILS */}
          <div style={styles.section}>
            <h3 style={styles.sectionTitle}><T text={"Order Details"} /></h3>
            <div style={styles.grid}>
              <div style={styles.inputWrapper}>
                <label style={styles.label}><T text={"Supplier *"} /></label>
                <select
                  name="supplier"
                  value={poDetails.supplier}
                  onChange={handleDetailChange}
                  style={styles.input}
                  required
                >
                  <option value=""><T text={"-- Select Supplier --"} /></option>

                  {/* 👇 Added the array safety check here */}
                  {!Array.isArray(suppliers) || suppliers.length === 0 ? (
                    <option value="" disabled>
                      <T text={"No suppliers available"} /></option>
                  ) : (
                    suppliers.map((sup) => (
                      <option key={sup.id} value={sup.id}>
                        {sup.name}
                      </option>
                    ))
                  )}
                </select>
              </div>

              <div style={styles.inputWrapper}>
                <label style={styles.label}><T text={"Expected Delivery"} /></label>
                <input
                  type="date"
                  name="expected_delivery"
                  value={poDetails.expected_delivery}
                  onChange={handleDetailChange}
                  style={styles.input}
                />
              </div>

              <div style={styles.inputWrapper}>
                <label style={styles.label}><T text={"Status"} /></label>
                <select
                  name="status"
                  value={poDetails.status}
                  onChange={handleDetailChange}
                  style={styles.input}
                >
                  <option value="DRAFT"><T text={"Draft"} /></option>
                  <option value="ORDERED"><T text={"Ordered"} /></option>
                </select>
              </div>
            </div>

            <div style={styles.inputWrapper}>
              <label style={styles.label}><T text={"Notes"} /></label>
              <textarea
                name="notes"
                rows={2}
                value={poDetails.notes}
                onChange={handleDetailChange}
                style={styles.input}
              />
            </div>
          </div>

          <hr style={styles.divider} />

          {/* LINE ITEMS */}
          <div style={styles.section}>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                marginBottom: "16px",
              }}
            >
              <h3 style={styles.sectionTitle}><T text={"Line Items *"} /></h3>
              <div style={styles.itemActions}>
                <label style={styles.sortLabel} htmlFor="variant-sort">
                  <ArrowDownUp size={15} aria-hidden="true" />
                  <span>{labels.sort}</span>
                </label>
                <select
                  id="variant-sort"
                  value={variantSort}
                  onChange={(e) => setVariantSort(e.target.value)}
                  style={styles.sortSelect}
                  aria-label={labels.sort}
                >
                  <option value="name-asc">{labels.nameAsc}</option>
                  <option value="name-desc">{labels.nameDesc}</option>
                  <option value="sku-asc">{labels.skuAsc}</option>
                  <option value="sku-desc">{labels.skuDesc}</option>
                </select>
                <button type="button" onClick={addItemRow} style={styles.addBtn}>
                  <Plus size={16} /> <T text={"Add Row"} />
                </button>
              </div>
            </div>

            {items.map((item, index) => (
              <div key={index} style={styles.itemRow}>
                <div style={{ ...styles.inputWrapper, flex: 3, minWidth: "220px" }}>
                  <label style={styles.label} htmlFor={`variant-${index}`}><T text={"Product Variant"} /></label>
                  <div style={styles.searchWrap}>
                    <Search size={16} color="#64748b" aria-hidden="true" />
                    <input
                      type="search"
                      value={item.search || ""}
                      onChange={(e) => handleItemChange(index, "search", e.target.value)}
                      placeholder={labels.search}
                      aria-label={labels.search}
                      style={styles.searchInput}
                    />
                  </div>
                  {(() => {
                    const query = (item.search || "").trim().toLocaleLowerCase();
                    const matched = sortedVariantOptions.filter((variant) =>
                      !query || variant.optionLabel.toLocaleLowerCase().includes(query)
                    );
                    // Keep a previously selected variant visible while filtering.
                    const selected = sortedVariantOptions.find((variant) =>
                      String(variant.id) === String(item.product_variant)
                    );
                    const options = selected && !matched.some((variant) => variant.id === selected.id)
                      ? [selected, ...matched]
                      : matched;
                    return (
                      <>
                        <select
                          id={`variant-${index}`}
                          value={item.product_variant}
                          onChange={(e) => handleItemChange(index, "product_variant", e.target.value)}
                          style={styles.input}
                          required
                        >
                          <option value=""><T text={"Select a product..."} /></option>
                          {options.map((variant) => (
                            <option key={variant.id} value={variant.id}>
                              {variant.optionLabel}
                            </option>
                          ))}
                        </select>
                        <span style={styles.matchHint}>
                          {matched.length === 0 ? labels.noMatch : `${matched.length} ${labels.matchCount}`}
                        </span>
                      </>
                    );
                  })()}
                </div>

                <div style={{ ...styles.inputWrapper, flex: 1 }}>
                  <label style={styles.label}><T text={"Qty"} /></label>
                  <input
                    type="number"
                    min="1"
                    value={item.quantity}
                    onChange={(e) =>
                      handleItemChange(index, "quantity", e.target.value)
                    }
                    style={styles.input}
                    required
                  />
                </div>

                <div style={{ ...styles.inputWrapper, flex: 1 }}>
                  <label style={styles.label}><T text={"Unit Cost (MMK)"} /></label>
                  <input
                    type="number"
                    step="0.01"
                    value={item.unit_cost}
                    onChange={(e) =>
                      handleItemChange(index, "unit_cost", e.target.value)
                    }
                    style={styles.input}
                    required
                  />
                </div>

                <div style={{ paddingTop: "28px" }}>
                  <button
                    type="button"
                    onClick={() => removeItemRow(index)}
                    style={{
                      ...styles.deleteBtn,
                      opacity: items.length === 1 ? 0.5 : 1,
                    }}
                    disabled={items.length === 1}
                  >
                    <Trash2 size={20} />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <hr style={styles.divider} />

          {/* FINANCE DETAILS */}
          <div style={styles.section}>
            <h3 style={styles.sectionTitle}><T text={"Supplier Payment"} /></h3>
            <div style={styles.grid}>
              <div style={styles.inputWrapper}>
                <label style={styles.label}><T text={"Payment Due Date"} /></label>
                <input type="date" style={styles.input} value={payment.payment_due_date}
                  onChange={(e) => setPayment((prev) => ({ ...prev, payment_due_date: e.target.value }))} />
              </div>
              <div style={styles.inputWrapper}>
                <label style={styles.label}><T text={"Amount Paid Now (MMK)"} /></label>
                <input type="number" min="0" step="0.01" style={styles.input}
                  value={payment.amount_paid_now} disabled={!isAdmin || saving}
                  onChange={(e) => setPayment((prev) => ({ ...prev, amount_paid_now: e.target.value }))} />
              </div>
              <div style={styles.inputWrapper}>
                <label style={styles.label}><T text={"Payment Method"} /></label>
                <select style={styles.input} disabled={!isAdmin || saving} value={payment.initial_payment_method}
                  onChange={(e) => setPayment((prev) => ({ ...prev, initial_payment_method: e.target.value }))}>
                  <option value="CASH"><T text={"Cash"} /></option>
                  <option value="BANK"><T text={"Bank Transfer"} /></option>
                  <option value="CARD"><T text={"Card"} /></option>
                  <option value="OTHER"><T text={"Other"} /></option>
                </select>
              </div>
            </div>
            {!isAdmin && <p style={styles.hint}><T text={"Only Admin users can record payments. This order can be created as unpaid."} /></p>}
            <div style={styles.amountBox}>
              <div><T text={"Total Purchase Amount"} />: <strong>{totalMinor === null ? "—" : formatAmount(totalMinor)} MMK</strong></div>
              <div><T text={"Amount Paid"} />: <strong>{paidMinor === null ? "—" : formatAmount(paidMinor)} MMK</strong></div>
              <div><T text={"Outstanding Balance"} />: <strong style={{ color: "#b91c1c" }}>{balanceMinor === null ? "—" : formatAmount(balanceMinor)} MMK</strong></div>
            </div>
          </div>
          {submitError && <p role="alert" style={styles.error}>{submitError}</p>}

          {/* FOOTER */}
          <div style={styles.footer}>
            <button
              type="button"
              onClick={() => navigate(-1)}
              style={styles.cancelBtn}
            >
              <T text={"Cancel"} /></button>
            <button type="submit" disabled={saving} style={styles.submitBtn}>
              {saving ? (
                <Loader2 size={18} className="animate-spin" />
              ) : (
                "Save Order"
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

const styles = {
  page: {
    padding: "24px",
    background: "#f8fafc",
    minHeight: "100vh",
    display: "flex",
    justifyContent: "center",
  },
  card: {
    width: "100%",
    maxWidth: "900px",
    background: "#fff",
    borderRadius: "16px",
    boxShadow: "0 10px 25px rgba(0,0,0,0.05)",
  },
  header: { padding: "24px", borderBottom: "1px solid #e5e7eb" },
  title: { margin: 0, fontSize: "24px", fontWeight: "700" },
  form: { padding: "24px" },
  section: { display: "flex", flexDirection: "column", gap: "16px" },
  sectionTitle: { margin: 0, fontSize: "18px", color: "#1e293b" },
  grid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
    gap: "16px",
  },
  inputWrapper: { display: "flex", flexDirection: "column", gap: "6px" },
  label: { fontSize: "14px", fontWeight: "500", color: "#475569" },
  input: {
    padding: "10px 12px",
    border: "1px solid #cbd5e1",
    borderRadius: "8px",
    fontSize: "14px",
    width: "100%",
    boxSizing: "border-box",
  },
  divider: { border: "none", borderTop: "1px solid #e5e7eb", margin: "32px 0" },
  itemRow: {
    display: "flex",
    gap: "16px",
    alignItems: "flex-start",
    background: "#f8fafc",
    padding: "16px",
    borderRadius: "12px",
    border: "1px solid #e2e8f0",
  },
  itemActions: { display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" },
  sortLabel: { display: "flex", alignItems: "center", gap: "5px", fontSize: "12px", color: "#475569" },
  sortSelect: { padding: "8px", border: "1px solid #cbd5e1", borderRadius: "8px", background: "#fff", fontSize: "12px", color: "#000", maxWidth: "205px" },
  searchWrap: { display: "flex", alignItems: "center", gap: "8px", padding: "0 10px", border: "1px solid #cbd5e1", borderRadius: "8px", background: "#fff", minHeight: "39px" },
  searchInput: { width: "100%", minWidth: 0, padding: "9px 0", border: "none", background: "transparent", outline: "none", fontSize: "13px" , color: "#000"},
  matchHint: { fontSize: "11px", color: "#64748b" },
  addBtn: {
    display: "flex",
    alignItems: "center",
    gap: "6px",
    background: "#eff6ff",
    color: "#2563eb",
    border: "none",
    padding: "8px 12px",
    borderRadius: "8px",
    fontWeight: "600",
    cursor: "pointer",
  },
  deleteBtn: {
    background: "none",
    border: "none",
    color: "#dc2626",
    cursor: "pointer",
    padding: "8px",
  },
  footer: {
    display: "flex",
    justifyContent: "flex-end",
    gap: "12px",
    marginTop: "32px",
    paddingTop: "24px",
    borderTop: "1px solid #e5e7eb",
  },
  amountBox: { display: "grid", gap: "8px", background: "#eff6ff", padding: "14px", borderRadius: "10px", fontSize: "14px", color: "#1e293b" },
  hint: { fontSize: "13px", color: "#64748b", margin: 0 },
  error: { color: "#b91c1c", background: "#fef2f2", border: "1px solid #fecaca", borderRadius: "8px", padding: "12px" },
  cancelBtn: {
    padding: "10px 20px",
    background: "#fff",
    border: "1px solid #cbd5e1",
    borderRadius: "8px",
    fontWeight: "600",
    cursor: "pointer",
    color: "#F2F2F2",
  },
  submitBtn: {
    display: "flex",
    alignItems: "center",
    gap: "8px",
    padding: "10px 20px",
    background: "#2563eb",
    color: "#fff",
    border: "none",
    borderRadius: "8px",
    fontWeight: "600",
    cursor: "pointer",
  },
};
