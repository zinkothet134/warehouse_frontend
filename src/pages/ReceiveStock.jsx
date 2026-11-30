import { T, useT, useLanguage } from "../i18n/LanguageContext";
import { ArrowDownUp, Search } from "lucide-react";
import React, { useState, useEffect, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import api from "../libs/api";


// Keep the same product-name resolution as the Purchase Order selector.
// Some variants only contain the numeric product ID, so catalogNames is an
// optional lookup populated from the existing product catalog endpoint.
const getProductName = (variant, catalogNames) => {
  const productId = typeof variant.product === "object"
    ? variant.product?.id
    : variant.product ?? variant.product_id;
  return (
    variant.product_name ||
    variant.product?.name ||
    variant.product?.title ||
    variant.name ||
    catalogNames.byVariant[String(variant.id)] ||
    catalogNames.byProduct[String(productId)] ||
    `Product #${productId || variant.id}`
  );
};

const getVariantDetails = (variant) => {
  const details = [variant.color, variant.size].filter(
    (value) => value !== null && value !== undefined && String(value).trim() !== ""
  );
  if (Array.isArray(variant.attribute_values)) {
    for (const attribute of variant.attribute_values) {
      const key = attribute.attribute?.name || attribute.attribute_name || "";
      const value = attribute.value_name || attribute.value?.name || attribute.value;
      if (value !== null && value !== undefined && String(value).trim()) {
        details.push(key ? `${key}: ${value}` : String(value));
      }
    }
  }
  return [...new Set(details.map(String))].join(" / ");
};

const productCollator = new Intl.Collator(undefined, {
  numeric: true,
  sensitivity: "base",
});

export default function ReceiveStock() {
  const t = useT();
  const { language } = useLanguage();
  const navigate = useNavigate();

  const [variants, setVariants] = useState([]);
  const [locations, setLocations] = useState([]);
  const [catalogNames, setCatalogNames] = useState({ byVariant: {}, byProduct: {} });
  const [variantSearch, setVariantSearch] = useState("");
  const [variantSort, setVariantSort] = useState("name-asc");

  const [formData, setFormData] = useState({
    variant: "",
    location: "",
    quantity_on_hand: "",
    low_stock_threshold: 5,
  });

  // --- LIVE STOCK BALANCE STATES ---
  const [currentStock, setCurrentStock] = useState(null);
  const [isFetchingStock, setIsFetchingStock] = useState(false);

  // --- FORM STATUS STATES ---
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);

  // 1. Fetch Dropdown Data on Mount
  useEffect(() => {
    const fetchDropdownData = async () => {
      try {
        const [variantsRes, locationsRes] = await Promise.all([
          api.get("products/variants/?page_size=500"),
          api.get("inventory/locations/"),
        ]);

        const variantRows = variantsRes.data.results || variantsRes.data;
        const locationRows = locationsRes.data.results || locationsRes.data;
        setVariants(Array.isArray(variantRows) ? variantRows : []);
        setLocations(Array.isArray(locationRows) ? locationRows : []);

        // Fallback: resolve product names when the variant API supplies only
        // product IDs (same approach as Create Purchase Order).
        if (Array.isArray(variantRows) && variantRows.some((v) =>
          !v.product_name && !v.product?.name && !v.name
        )) {
          try {
            const catalogRes = await api.get("products/catalog/", {
              params: { page_size: 500 },
            });
            const catalogRows = catalogRes.data.results || catalogRes.data;
            if (Array.isArray(catalogRows)) {
              const byVariant = {};
              const byProduct = {};
              for (const product of catalogRows) {
                if (!product?.name) continue;
                byProduct[String(product.id)] = product.name;
                for (const variant of product.variants || []) {
                  byVariant[String(variant.id)] = product.name;
                }
              }
              setCatalogNames({ byVariant, byProduct });
            }
          } catch {
            // The catalog lookup is optional; SKU selection must still work.
            console.warn("Optional product-name lookup failed; showing available variant data.");
          }
        }
      } catch (err) {
        setError("Failed to load data for the form.");
      } finally {
        setLoading(false);
      }
    };

    fetchDropdownData();
  }, []);

  // 2. Fetch Live Stock Balance when Variant (and optional Location) changes
  useEffect(() => {
    const fetchStockBalance = async () => {
      if (!formData.variant) {
        setCurrentStock(null);
        return;
      }

      setIsFetchingStock(true);
      try {
        const params = { variant: formData.variant };
        if (formData.location) {
          params.location = formData.location;
        }

        const response = await api.get("inventory/levels/", { params });
        const results = response.data.results || response.data;

        if (results.length > 0) {
          // Calculate total quantity across returned record(s)
          const totalQty = results.reduce(
            (sum, item) => sum + (item.quantity_on_hand || 0),
            0,
          );
          setCurrentStock(totalQty);
        } else {
          setCurrentStock(0);
        }
      } catch (err) {
        console.error("Failed to fetch stock", err);
        setCurrentStock("Error");
      } finally {
        setIsFetchingStock(false);
      }
    };

    fetchStockBalance();
  }, [formData.variant, formData.location]);

  // 3. Search and sort variant options, without changing the selected ID.
  const sortedVariantOptions = useMemo(() => {
    const options = variants.map((variant) => {
      const productName = String(getProductName(variant, catalogNames));
      const details = getVariantDetails(variant);
      const sku = String(variant.sku || `Variant #${variant.id}`);
      return {
        ...variant,
        optionName: productName,
        optionLabel: [productName, details, sku].filter(Boolean).join(" — "),
      };
    });
    options.sort((a, b) => {
      const byName = productCollator.compare(a.optionName, b.optionName);
      const bySku = productCollator.compare(String(a.sku || ""), String(b.sku || ""));
      if (variantSort === "name-desc") return -byName || bySku;
      if (variantSort === "sku-asc") return bySku || byName;
      if (variantSort === "sku-desc") return -bySku || byName;
      return byName || bySku;
    });
    return options;
  }, [variants, catalogNames, variantSort]);

  const matchedVariants = useMemo(() => {
    const query = variantSearch.trim().toLocaleLowerCase();
    return sortedVariantOptions.filter((variant) =>
      !query || variant.optionLabel.toLocaleLowerCase().includes(query)
    );
  }, [sortedVariantOptions, variantSearch]);

  // Keep a selected item in the dropdown even if a new search excludes it.
  const selectedVariant = sortedVariantOptions.find(
    (variant) => String(variant.id) === String(formData.variant)
  );
  const selectableVariants = selectedVariant && !matchedVariants.some(
    (variant) => String(variant.id) === String(selectedVariant.id)
  ) ? [selectedVariant, ...matchedVariants] : matchedVariants;

  const pickerLabels = language === "my"
    ? {
        search: "ပစ္စည်းအမည်၊ SKU၊ အရောင် သို့မဟုတ် Size ဖြင့်ရှာရန်...",
        sort: "အစီအစဉ်စီရန်",
        nameAsc: "ပစ္စည်းအမည် A–Z",
        nameDesc: "ပစ္စည်းအမည် Z–A",
        skuAsc: "SKU A–Z",
        skuDesc: "SKU Z–A",
        noMatch: "ကိုက်ညီသောပစ္စည်း မတွေ့ပါ",
        matchCount: "မျိုး ရှာတွေ့သည်",
      }
    : {
        search: "Search product name, SKU, color or size...",
        sort: "Sort products",
        nameAsc: "Name A–Z",
        nameDesc: "Name Z–A",
        skuAsc: "SKU A–Z",
        skuDesc: "SKU Z–A",
        noMatch: "No matching variants",
        matchCount: "matching variants",
      };

  const handleChange = (e) => {
    setFormData((previous) => ({
      ...previous,
      [e.target.name]: e.target.value,
    }));
    if (e.target.name === "variant") setVariantSearch("");
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    try {
      setSubmitting(true);
      setError(null);

      await api.post("inventory/levels/", formData);
      navigate("/inventory/levels");
    } catch (err) {
      setError(err.response?.data?.detail || "Failed to save stock.");
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return <div style={styles.center}><T text={"Loading inventory form..."} /></div>;
  }

  return (
    <div style={styles.page}>
      {/* HEADER */}
      <div style={styles.header}>
        <div>
          <h1 style={styles.pageTitle}><T text={"Receive New Shipment"} /></h1>
          <p style={styles.subtitle}><T text={"Add inventory into warehouse stock"} /></p>
        </div>
      </div>

      {/* ERROR */}
      {error && <div style={styles.errorCard}>⚠️ {error}</div>}

      <form onSubmit={handleSubmit} style={styles.formCard}>
        {/* PRODUCT INFORMATION */}
        <div style={styles.section}>
          <h3 style={styles.sectionTitle}><T text={"Product Information"} /></h3>

          <div style={styles.grid}>
            <div>
              <label style={styles.label} htmlFor="receive-variant">
                <T text={"Product Variant"} />
              </label>
              <div style={styles.pickerControls}>
                <div style={styles.searchWrap}>
                  <Search size={16} color="#64748b" aria-hidden="true" />
                  <input
                    id="receive-variant-search"
                    type="search"
                    value={variantSearch}
                    onChange={(e) => setVariantSearch(e.target.value)}
                    placeholder={pickerLabels.search}
                    aria-label={pickerLabels.search}
                    style={styles.searchInput}
                  />
                </div>
                <div style={styles.sortWrap}>
                  <label htmlFor="receive-variant-sort" style={styles.sortLabel}>
                    <ArrowDownUp size={14} aria-hidden="true" />
                    {pickerLabels.sort}
                  </label>
                  <select
                    id="receive-variant-sort"
                    value={variantSort}
                    onChange={(e) => setVariantSort(e.target.value)}
                    aria-label={pickerLabels.sort}
                    style={styles.sortSelect}
                  >
                    <option value="name-asc">{pickerLabels.nameAsc}</option>
                    <option value="name-desc">{pickerLabels.nameDesc}</option>
                    <option value="sku-asc">{pickerLabels.skuAsc}</option>
                    <option value="sku-desc">{pickerLabels.skuDesc}</option>
                  </select>
                </div>
              </div>
              <select
                id="receive-variant"
                name="variant"
                value={formData.variant}
                onChange={handleChange}
                required
                style={styles.input}
              >
                <option value=""><T text={"Select SKU"} /></option>
                {selectableVariants.map((variant) => (
                  <option key={variant.id} value={variant.id}>
                    {variant.optionLabel}
                  </option>
                ))}
              </select>
              <div style={styles.matchHint} role="status" aria-live="polite">
                {matchedVariants.length === 0
                  ? pickerLabels.noMatch
                  : `${matchedVariants.length} ${pickerLabels.matchCount}`}
              </div>
            </div>

            <div>
              <label style={styles.label}><T text={"Warehouse Location"} /></label>
              <select
                name="location"
                value={formData.location}
                onChange={handleChange}
                required
                style={styles.input}
              >
                <option value=""><T text={"Select Location"} /></option>
                {!Array.isArray(locations) || locations.length === 0 ? (
                  <option value="" disabled>
                    <T text={"No locations available."} /></option>
                ) : (
                  locations.map((loc) => (
                    <option key={loc.id} value={loc.id}>
                      {loc.name}
                      {loc.zone ? ` (${loc.zone})` : ""}
                    </option>
                  ))
                )}
              </select>
            </div>
          </div>

          {/* SKU Preview */}
          {selectedVariant && (
            <div style={styles.previewCard}>
              <div style={styles.previewTitle}>
                {getProductName(selectedVariant, catalogNames)}
              </div>
              <div style={styles.previewSku}>{selectedVariant.sku}</div>

              {/* Dynamic Attribute Display */}
              <div style={styles.attributeContainer}>
                {selectedVariant.attribute_values &&
                Array.isArray(selectedVariant.attribute_values) ? (
                  selectedVariant.attribute_values.map((attr, index) => {
                    const attrName =
                      attr.attribute?.name ||
                      attr.attribute_name ||
                      "Attribute";
                    const valName = attr.value || attr.value_name || "Unknown";

                    return (
                      <span key={index} style={styles.attributeBadge}>
                        <strong>{attrName}:</strong> {valName}
                      </span>
                    );
                  })
                ) : (
                  <span style={{ fontSize: "13px", color: "#64748b" }}>
                    <T text={"See SKU for variant details"} /></span>
                )}
              </div>
            </div>
          )}
        </div>

        {/* STOCK INFORMATION */}
        <div style={styles.section}>
          <h3 style={styles.sectionTitle}><T text={"Stock Information"} /></h3>

          {/* 🟢 LIVE STOCK BANNER 🟢 */}
          {formData.variant && (
            <div style={styles.stockBanner}>
              <span style={styles.stockBannerText}>
                <T text={"ℹ️ Current Stock"} />{" "}
                {formData.location
                  ? "at selected location"
                  : "across all locations"}
                :
              </span>
              <strong style={styles.stockBannerValue}>
                {isFetchingStock ? "Checking..." : `${currentStock} units`}
              </strong>
            </div>
          )}

          <div style={styles.grid}>
            <div>
              <label style={styles.label}><T text={"Quantity Received"} /></label>
              <input
                type="number"
                min="1"
                name="quantity_on_hand"
                value={formData.quantity_on_hand}
                onChange={handleChange}
                required
                style={styles.input}
                placeholder={t("e.g. 50")}
              />
            </div>

            <div>
              <label style={styles.label}><T text={"Low Stock Alert"} /></label>
              <input
                type="number"
                min="0"
                name="low_stock_threshold"
                value={formData.low_stock_threshold}
                onChange={handleChange}
                required
                style={styles.input}
              />
            </div>
          </div>
        </div>

        {/* ACTIONS */}
        <div style={styles.actions}>
          <button
            type="button"
            onClick={() => navigate("/inventory/levels")}
            style={styles.cancelBtn}
          >
            <T text={"Cancel"} /></button>

          <button type="submit" disabled={submitting} style={styles.submitBtn}>
            {t(submitting ? "Saving..." : "Save Stock")}
          </button>
        </div>
      </form>
    </div>
  );
}

const styles = {
  page: {
    maxWidth: "1000px",
    margin: "0 auto",
    padding: "32px 24px",
    background: "#f8fafc",
    minHeight: "100vh",
    fontFamily: "system-ui, -apple-system, sans-serif",
  },
  center: {
    textAlign: "center",
    padding: "60px",
    color: "#64748b",
  },
  header: {
    marginBottom: "32px",
  },
  pageTitle: {
    margin: 0,
    fontSize: "28px",
    fontWeight: 700,
    color: "#0f172a",
    letterSpacing: "-0.5px",
  },
  subtitle: {
    color: "#64748b",
    marginTop: "6px",
    fontSize: "15px",
  },
  formCard: {
    background: "#fff",
    borderRadius: "12px",
    padding: "24px",
    boxShadow: "0 1px 3px rgba(0,0,0,.05)",
    border: "1px solid #e2e8f0",
  },
  errorCard: {
    background: "#fef2f2",
    color: "#b91c1c",
    padding: "14px",
    borderRadius: "8px",
    marginBottom: "20px",
    fontWeight: "500",
    border: "1px solid #f87171",
  },
  section: {
    marginBottom: "28px",
  },
  sectionTitle: {
    marginBottom: "16px",
    fontSize: "16px",
    fontWeight: "600",
    color: "#1e293b",
  },
  grid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit,minmax(250px,1fr))",
    gap: "16px",
  },
  label: {
    display: "block",
    marginBottom: "6px",
    fontSize: "14px",
    fontWeight: "500",
    color: "#475569",
  },
  input: {
    width: "100%",
    padding: "10px 14px",
    borderRadius: "8px",
    border: "1px solid #cbd5e1",
    boxSizing: "border-box",
    fontSize: "14px",
    color: "#334155",
    outline: "none",
    background: "#ffffff",
  },
  pickerControls: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "end",
    gap: "8px",
    marginBottom: "8px",
  },
  searchWrap: {
    display: "flex",
    alignItems: "center",
    gap: "8px",
    flex: "1 1 195px",
    minWidth: "170px",
    height: "40px",
    boxSizing: "border-box",
    border: "1px solid #cbd5e1",
    borderRadius: "8px",
    padding: "0 10px",
    background: "#fff",
  },
  searchInput: {
    flex: 1,
    minWidth: 0,
    fontSize: "13px",
    border: "none",
    outline: "none",
    background: "transparent",
    color: "#334155",
  },
  sortWrap: {
    flex: "0 1 150px",
    minWidth: "140px",
  },
  sortLabel: {
    display: "flex",
    alignItems: "center",
    gap: "4px",
    color: "#64748b",
    fontSize: "11px",
    marginBottom: "3px",
  },
  sortSelect: {
    width: "100%",
    height: "40px",
    padding: "7px",
    borderRadius: "8px",
    background: "#fff",
    color: "#334155",
    border: "1px solid #cbd5e1",
    fontSize: "12px",
  },
  matchHint: {
    marginTop: "5px",
    color: "#64748b",
    fontSize: "11px",
  },
  previewCard: {
    marginTop: "16px",
    padding: "16px",
    background: "#f8fafc",
    borderRadius: "8px",
    border: "1px solid #e2e8f0",
  },
  previewTitle: {
    fontSize: "15px",
    fontWeight: "600",
    color: "#0f172a",
    marginBottom: "4px",
  },
  previewSku: {
    fontFamily: "monospace",
    fontWeight: "600",
    color: "#3b82f6",
    marginBottom: "12px",
    fontSize: "14px",
  },
  attributeContainer: {
    display: "flex",
    flexWrap: "wrap",
    gap: "8px",
  },
  attributeBadge: {
    background: "#e2e8f0",
    color: "#334155",
    padding: "4px 10px",
    borderRadius: "999px",
    fontSize: "13px",
  },
  stockBanner: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    padding: "12px 16px",
    background: "#eff6ff",
    border: "1px solid #bfdbfe",
    borderRadius: "8px",
    marginBottom: "16px",
  },
  stockBannerText: {
    color: "#1e40af",
    fontSize: "14px",
    fontWeight: "500",
  },
  stockBannerValue: {
    color: "#1e3a8a",
    fontSize: "16px",
  },
  actions: {
    display: "flex",
    justifyContent: "flex-end",
    gap: "12px",
    flexWrap: "wrap",
    marginTop: "20px",
  },
  cancelBtn: {
    padding: "10px 20px",
    borderRadius: "8px",
    border: "1px solid #d1d5db",
    background: "#fff",
    cursor: "pointer",
    fontWeight: "500",
    color: "#64748b",
    fontSize: "14px",
  },
  submitBtn: {
    padding: "10px 24px",
    borderRadius: "8px",
    border: "none",
    background: "#2563eb",
    color: "#fff",
    cursor: "pointer",
    fontWeight: "600",
    fontSize: "14px",
  },
};
