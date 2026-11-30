import { T, useT } from "../i18n/LanguageContext";
import React, { useState, useEffect } from "react";
import api from "../libs/api";
import { jwtDecode } from "jwt-decode";
import { Search, Package, AlertCircle, Printer } from "lucide-react";
import "../assets/common/POS.css";
import CutomerInfoModal from "../components/sales/CustomerInfoModal";
import Toast from "../components/common/Toast";
import SkuScannerModal from "../components/sales/SkuScannerModal";
import ReceiptModal from "../components/sales/ReceiptModal";

// Preserve the currency displayed by the existing POS. Update centrally if needed.
const CURRENCY_SYMBOL = "$";

// Enabled for the verified Stage 2 Store A backend, which already saved a
// partial-payment order. Recheck migrations before enabling elsewhere.
const BACKEND_SUPPORTS_CREDIT_AND_PRICE_OVERRIDES = true;

const toMinorUnits = (value) => {
  const raw = String(value ?? "").trim();
  if (!/^\d+(?:\.\d{0,2})?$/.test(raw)) return null;
  const minor = Math.round(Number(raw) * 100);
  return Number.isSafeInteger(minor) && minor >= 0 ? minor : null;
};

const priceString = (value) => {
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n.toFixed(2) : "0.00";
};

// Used only to control the UI. The Django API is the authority for permissions.
const canCurrentUserOverridePrice = () => {
  try {
    const token = localStorage.getItem("access");
    return Boolean(token && jwtDecode(token).role === "ADMIN");
  } catch {
    return false;
  }
};

export default function POS() {
  const t = useT();
  const canOverrideUnitPrice = canCurrentUserOverridePrice();
  const [toast, setToast] = useState({ message: "", type: "success" });
  const [variants, setVariants] = useState([]);
  const [loading, setLoading] = useState(true);

  // Pagination State
  const [currentPage, setCurrentPage] = useState(1);
  const [hasNext, setHasNext] = useState(false);
  const [hasPrev, setHasPrev] = useState(false);

  // Search State
  const [activeSearch, setActiveSearch] = useState("");
  const [search, setSearch] = useState("");

  const [cart, setCart] = useState([]);
  const [customerName, setCustomerName] = useState("");
  const [customerDetails, setCustomerDetails] = useState({
    email: "",
    phone: "",
    address: "",
  });
  const [isCustomerModalOpen, setIsCustomerModalOpen] = useState(false);

  const [saleMode, setSaleMode] = useState("RETAIL");
  const [paymentMethod, setPaymentMethod] = useState("CARD");
  const [paymentMode, setPaymentMode] = useState("FULL");
  const [amountPaidInput, setAmountPaidInput] = useState("0");
  const [paymentDueDate, setPaymentDueDate] = useState("");
  const [paymentNotes, setPaymentNotes] = useState("");
  const [checkoutError, setCheckoutError] = useState(null);
  const [isCheckingOut, setIsCheckingOut] = useState(false);

  // Store only the ID returned by a successful checkout. Re-fetch from Django
  // when printing, so the receipt reflects server-validated prices/payments.
  const [lastCompletedOrderId, setLastCompletedOrderId] = useState(null);
  const [receiptOrder, setReceiptOrder] = useState(null);
  const [isLoadingReceipt, setIsLoadingReceipt] = useState(false);
  const [receiptError, setReceiptError] = useState("");

  const [isScannerOpen, setIsScannerOpen] = useState(false);

  // Helper function to format prices cleanly
  const formatPrice = (price) => {
    return Number(price).toLocaleString("en-US", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  };

  // Helper function to trigger the toast
  const showToast = (message, type = "success") => {
    setToast({ message, type });
  };

  // --- DYNAMIC VARIANT HELPERS --- //
  const getCartDisplayInfo = (variant) => {
    if (!variant.attributes) return "Standard";

    // If attributes is a JSON Object: { "Color": "Red", "Size": "XL" }
    if (
      typeof variant.attributes === "object" &&
      !Array.isArray(variant.attributes)
    ) {
      return Object.entries(variant.attributes)
        .map(([key, value]) =>
          key.toLowerCase() === "size" ? `Size ${value}` : value,
        )
        .join(" - ");
    }
    // If attributes is an Array: [{name: "Color", value: "Red"}, {name: "Size", value: "XL"}]
    if (Array.isArray(variant.attributes)) {
      return variant.attributes
        .map((attr) =>
          attr.name?.toLowerCase() === "size"
            ? `Size ${attr.value}`
            : attr.value,
        )
        .join(" - ");
    }
    return "Standard";
  };

  const renderVariantBadges = (variant) => {
    if (!variant.attributes) return null;

    // If attributes is a JSON Object
    if (
      typeof variant.attributes === "object" &&
      !Array.isArray(variant.attributes)
    ) {
      return Object.entries(variant.attributes).map(([key, value]) => (
        <span key={key} style={styles.variantBadge}>
          {key.toLowerCase() === "size" ? `Size ${value}` : value}
        </span>
      ));
    }
    // If attributes is an Array
    if (Array.isArray(variant.attributes)) {
      return variant.attributes.map((attr, index) => (
        <span key={index} style={styles.variantBadge}>
          {attr.name?.toLowerCase() === "size"
            ? `Size ${attr.value}`
            : attr.value}
        </span>
      ));
    }
    return null;
  };
  // ------------------------------- //

  const executeSearch = () => {
    setActiveSearch(search);
    setCurrentPage(1);
  };

  const handleKeyDown = (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      executeSearch();
    }
  };

  useEffect(() => {
    const fetchInventory = async () => {
      setLoading(true);
      try {
        const response = await api.get(
          `products/variants/?page=${currentPage}&search=${activeSearch}`,
        );
        setVariants(response.data.results || response.data);
        setHasNext(!!response.data.next);
        setHasPrev(!!response.data.previous);
      } catch (err) {
        console.error("Failed to fetch inventory:", err);
      } finally {
        setLoading(false);
      }
    };

    fetchInventory();
  }, [currentPage, activeSearch]);

  const addScannedItemToCart = ({
    variant,
    quantity,
    saleMode: scannedSaleMode,
  }) => {
    const nextMode = scannedSaleMode === "WHOLESALE" ? "WHOLESALE" : "RETAIL";
    const selectedPrice = priceString(
      nextMode === "WHOLESALE" ? variant.wholesale_price : variant.retail_price,
    );
    const displayInfo = getCartDisplayInfo(variant);
    const scannedQty = Math.max(1, Number(quantity) || 1);

    setCart((prev) => {
      // Respect negotiated prices already entered in the cart.
      const repriced = prev.map((item) =>
        item.price_overridden
          ? item
          : {
              ...item,
              price_at_sale: priceString(
                nextMode === "WHOLESALE" ? item.wholesale_price : item.retail_price,
              ),
            },
      );
      const existing = repriced.find((item) => item.variant === variant.id);
      if (existing) {
        return repriced.map((item) =>
          item.variant === variant.id
            ? { ...item, quantity: Number(item.quantity || 0) + scannedQty }
            : item,
        );
      }
      return [
        ...repriced,
        {
          variant: variant.id,
          sku: variant.sku,
          name: variant.product_name,
          display_info: displayInfo,
          retail_price: Number(variant.retail_price),
          wholesale_price: Number(variant.wholesale_price),
          price_at_sale: selectedPrice,
          price_overridden: false,
          quantity: scannedQty,
        },
      ];
    });
    setSaleMode(nextMode);
    showToast(`${variant.product_name} added to cart.`, "success");
    setIsScannerOpen(false);
  };

  const addToCart = (variant) => {
    const displayInfo = getCartDisplayInfo(variant);

    setCart((prev) => {
      const existing = prev.find((item) => item.variant === variant.id);
      if (existing) {
        return prev.map((item) =>
          item.variant === variant.id
            ? { ...item, quantity: item.quantity + 1 }
            : item,
        );
      }
      return [
        ...prev,
        {
          variant: variant.id,
          sku: variant.sku,
          name: variant.product_name,
          display_info: displayInfo,
          retail_price: Number(variant.retail_price),
          wholesale_price: Number(variant.wholesale_price),
          price_at_sale: priceString(
            saleMode === "WHOLESALE"
              ? variant.wholesale_price
              : variant.retail_price,
          ),
          price_overridden: false,
          quantity: 1,
        },
      ];
    });
  };

  const updateQuantity = (variantId, delta) => {
    setCart((prev) =>
      prev
        .map((item) => {
          if (item.variant === variantId) {
            const qty = (Number(item.quantity) || 0) + delta;
            return { ...item, quantity: qty > 0 ? qty : 0 };
          }
          return item;
        })
        .filter((item) => item.quantity > 0),
    );
  };

  const handleQuantityChange = (variantId, rawValue) => {
    setCart((prev) =>
      prev.map((item) => {
        if (item.variant === variantId) {
          // Allow empty string temporarily while the user is actively backspacing/typing
          if (rawValue === "") {
            return { ...item, quantity: "" };
          }
          const qty = parseInt(rawValue, 10);
          return { ...item, quantity: isNaN(qty) ? item.quantity : qty };
        }
        return item;
      }),
    );
  };

  const handleQuantityBlur = () => {
    // When the user clicks away from the input, clean up any empty or zero values
    setCart(
      (prev) =>
        prev
          .map((item) => ({
            ...item,
            quantity:
              item.quantity === "" || item.quantity <= 0 ? 0 : item.quantity,
          }))
          .filter((item) => item.quantity > 0), // Remove item if quantity resolved to 0
    );
  };

  const getStandardPrice = (item, mode = saleMode) =>
    mode === "WHOLESALE" ? item.wholesale_price : item.retail_price;

  const updateUnitPrice = (variantId, rawValue) => {
    if (!canOverrideUnitPrice) return;
    // Keep incomplete input visible while typing; checkout validation catches it.
    if (!/^[0-9]*\.?[0-9]*$/.test(rawValue)) return;
    setCart((prev) =>
      prev.map((item) => {
        if (item.variant !== variantId) return item;
        const standardPrice = toMinorUnits(getStandardPrice(item));
        const customPrice = toMinorUnits(rawValue);
        return {
          ...item,
          price_at_sale: rawValue,
          price_overridden: customPrice === null || customPrice !== standardPrice,
        };
      }),
    );
    setCheckoutError(null);
  };

  const restoreUnitPrice = (variantId) => {
    if (!canOverrideUnitPrice) return;
    setCart((prev) =>
      prev.map((item) =>
        item.variant === variantId
          ? {
              ...item,
              price_at_sale: priceString(getStandardPrice(item)),
              price_overridden: false,
            }
          : item,
      ),
    );
    setCheckoutError(null);
  };

  const totalItems = cart.reduce(
    (sum, item) => sum + (Number(item.quantity) || 0),
    0,
  );
  const hasInvalidCartPrice = cart.some(
    (item) =>
      toMinorUnits(item.price_at_sale) === null ||
      toMinorUnits(item.price_at_sale) <= 0,
  );
  const cartTotalMinor = cart.reduce(
    (sum, item) =>
      sum + (toMinorUnits(item.price_at_sale) || 0) * (Number(item.quantity) || 0),
    0,
  );
  const cartTotal = cartTotalMinor / 100;
  const paidMinor =
    paymentMode === "FULL" ? cartTotalMinor : toMinorUnits(amountPaidInput);
  const overpayment = paidMinor !== null && paidMinor > cartTotalMinor;
  const balanceMinor =
    paidMinor === null ? null : Math.max(cartTotalMinor - paidMinor, 0);
  const paymentStatus =
    paidMinor === null
      ? "INVALID"
      : balanceMinor === 0
        ? "PAID"
        : paidMinor === 0
          ? "UNPAID"
          : "PARTIALLY PAID";
  const hasNegotiatedPrice = cart.some((item) => item.price_overridden);
  const needsBackendChanges =
    hasNegotiatedPrice || (balanceMinor !== null && balanceMinor > 0);

  const changeSaleMode = (nextSaleMode) => {
    if (nextSaleMode === saleMode) return;
    setCart((prev) =>
      prev.map((item) =>
        item.price_overridden
          ? item // Keep a manually negotiated price when toggling modes.
          : {
              ...item,
              price_at_sale: priceString(getStandardPrice(item, nextSaleMode)),
            },
      ),
    );
    setSaleMode(nextSaleMode);
    showToast(`Switched to ${nextSaleMode.toLowerCase()} pricing.`, "success");
  };

  const handleViewReceipt = async () => {
    if (lastCompletedOrderId === null || isLoadingReceipt) return;
    setIsLoadingReceipt(true);
    setReceiptError("");

    try {
      const response = await api.get(`sales/orders/${encodeURIComponent(lastCompletedOrderId)}/`);
      const savedOrder = response.data;

      if (
        !savedOrder ||
        String(savedOrder.id) !== String(lastCompletedOrderId) ||
        !Array.isArray(savedOrder.items) ||
        savedOrder.items.length === 0 ||
        savedOrder.total_amount == null ||
        !savedOrder.payment_status
      ) {
        throw new Error("The saved order response is missing receipt details.");
      }
      setReceiptOrder(savedOrder);
    } catch (error) {
      console.error("Could not load the saved order receipt:", error.response?.status || error.message);
      setReceiptError(
        "The sale was saved, but the receipt could not be loaded. Open Order History to reprint it. Do not submit checkout again.",
      );
    } finally {
      setIsLoadingReceipt(false);
    }
  };

  const handleCheckout = async () => {
    if (cart.length === 0 || isCheckingOut) return;
    setCheckoutError(null);

    if (hasNegotiatedPrice && !canOverrideUnitPrice) {
      setCheckoutError("Only a business Admin can override a POS unit price.");
      return;
    }
    if (hasInvalidCartPrice) {
      setCheckoutError("Enter a valid selling price greater than zero for every item.");
      return;
    }
    if (cart.some((item) => !Number.isInteger(Number(item.quantity)) || Number(item.quantity) < 1)) {
      setCheckoutError("Every cart item must have a whole-number quantity of at least one.");
      return;
    }
    if (paidMinor === null || overpayment) {
      setCheckoutError("Enter a valid amount paid between zero and the order total.");
      return;
    }
    if (balanceMinor > 0 && !customerName.trim()) {
      setCheckoutError("Customer name is required for an outstanding balance.");
      return;
    }
    if (balanceMinor > 0 && !customerDetails.phone.trim() && !customerDetails.email.trim()) {
      setCheckoutError("Add a customer phone number or email for payment follow-up.");
      return;
    }
    if (needsBackendChanges && !BACKEND_SUPPORTS_CREDIT_AND_PRICE_OVERRIDES) {
      setCheckoutError(
        "Preview only: partial/unpaid sales and negotiated prices require the Django sales API update before checkout can be saved.",
      );
      return;
    }

    setIsCheckingOut(true);
    try {
      const payload = {
        customer_name: customerName,
        customer_email: customerDetails.email,
        customer_phone: customerDetails.phone,
        customer_address: customerDetails.address,
        order_type: saleMode,
        payment_method: paymentMethod,
        items: cart.map((item) => ({
          variant: item.variant,
          quantity: Number(item.quantity),
          price_at_sale: priceString(item.price_at_sale),
        })),
      };

      // ONLY enable after the Django sales model/serializer/payment ledger
      // explicitly accept and persist these values with server-side validation.
      if (BACKEND_SUPPORTS_CREDIT_AND_PRICE_OVERRIDES) {
        payload.amount_paid = (paidMinor / 100).toFixed(2);
        payload.payment_due_date = balanceMinor > 0 ? paymentDueDate || null : null;
        payload.payment_notes = paymentNotes.trim();
      }

      const response = await api.post("sales/orders/", payload);
      const savedOrderId = response.data?.id;

      // A confirmed POST is the only point at which a receipt becomes available.
      // Missing receipt data is NOT a checkout failure and must not cause a
      // duplicate sale when the cashier retries.
      setLastCompletedOrderId(savedOrderId ?? null);
      setReceiptOrder(null);
      setReceiptError(
        savedOrderId == null
          ? "The sale was saved, but the server did not return an order number. Open Order History to print it; do not repeat checkout."
          : "",
      );
      showToast("Sale completed successfully!", "success");
      setCart([]);
      setCustomerName("");
      setCustomerDetails({ email: "", phone: "", address: "" });
      setPaymentMethod("CARD");
      setPaymentMode("FULL");
      setAmountPaidInput("0");
      setPaymentDueDate("");
      setPaymentNotes("");
    } catch (err) {
      const responseData = err.response?.data;
      const backendError =
        typeof responseData?.detail === "string"
          ? responseData.detail
          : typeof responseData?.message === "string"
            ? responseData.message
            : Array.isArray(responseData?.non_field_errors)
              ? responseData.non_field_errors.join(" ")
              : "Checkout failed. Review the server response.";
      setCheckoutError(backendError);
      showToast("Checkout failed. Please try again.", "error");
    } finally {
      setIsCheckingOut(false);
    }
  };

  if (loading && variants.length === 0) {
    return <div style={styles.loading}><T text={"Loading POS Terminal..."} /></div>;
  }

  return (
    <div style={styles.page}>
      {/* PRODUCTS PANEL */}
      <div style={styles.productsPanel}>
        <div style={styles.header}>
          <div>
            <h1 style={styles.title}><T text={"Point of Sale"} /></h1>
            <p style={styles.subtitle}>
              <T text={"Select products to add to the"} />{t(saleMode === "RETAIL" ? "Retail" : "Wholesale")} <T text={"cart"} /></p>
          </div>
          <div style={styles.headerActions}>
            <div style={styles.saleModeToggle}>
              <button
                type="button"
                onClick={() => changeSaleMode("RETAIL")}
                style={{
                  ...styles.saleModeBtn,
                  ...(saleMode === "RETAIL" ? styles.saleModeBtnActive : {}),
                }}
              >
                <T text={"Retail"} /></button>
              <button
                type="button"
                onClick={() => changeSaleMode("WHOLESALE")}
                style={{
                  ...styles.saleModeBtn,
                  ...(saleMode === "WHOLESALE" ? styles.saleModeBtnActive : {}),
                }}
              >
                <T text={"Wholesale"} /></button>
            </div>
            <div style={styles.summaryBadge}>{totalItems} <T text={" Items in Cart"} /></div>
          </div>
        </div>

        <div style={styles.searchAndScanRow}>
          <div style={styles.searchWrapper}>
            <Search size={18} color="#64748b" style={{ marginLeft: "12px" }} />
            <input
              type="text"
              placeholder={t("Search SKU, product, color, or size...")}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={handleKeyDown}
              style={styles.searchInput}
              autoFocus
            />
            <button
              type="button"
              onClick={executeSearch}
              style={styles.searchActionBtn}
            >
              <T text={"Search"} /></button>
          </div>
          <button
            type="button"
            onClick={() => setIsScannerOpen(true)}
            style={styles.scanBtn}
          >
            <T text={"Scan barcode"} /></button>
        </div>

        <div
          style={{
            opacity: loading ? 0.5 : 1,
            transition: "opacity 0.2s",
            flex: 1,
            overflowY: "auto",
            paddingRight: "8px",
            display: "flex",
            flexDirection: "column",
          }}
        >
          {variants.length === 0 && !loading ? (
            <div style={styles.emptyState}>
              <Package
                size={48}
                color="#cbd5e1"
                style={{ marginBottom: "16px" }}
              />
              <h3 style={styles.emptyStateTitle}><T text={"No products found"} /></h3>
              <p style={styles.emptyStateText}>
                <T text={"Try adjusting your search or scan a different barcode."} /></p>
            </div>
          ) : (
            <div style={styles.productGrid}>
              {!Array.isArray(variants) || variants.length === 0 ? (
                <div
                  style={{
                    gridColumn: "1 / -1",
                    textAlign: "center",
                    padding: "30px",
                    color: "#64748b",
                  }}
                >
                  <T text={"No variants available."} /></div>
              ) : (
                variants.map((v) => {
                  const stockLevel = v.stock || 0;
                  const isOutOfStock = stockLevel <= 0;
                  const activePrice =
                    saleMode === "WHOLESALE"
                      ? v.wholesale_price
                      : v.retail_price;

                  return (
                    <div
                      key={v.id}
                      style={{
                        ...styles.productCard,
                        opacity: isOutOfStock ? 0.6 : 1,
                        cursor: isOutOfStock ? "not-allowed" : "pointer",
                        border: isOutOfStock
                          ? "1px solid #e2e8f0"
                          : "1px solid #bfdbfe",
                      }}
                      onClick={() => !isOutOfStock && addToCart(v)}
                    >
                      <div style={styles.cardHeader}>
                        <div style={styles.productName}>
                          {v.product_name || "Unknown Product"}
                        </div>
                        <div style={styles.skuText}>{v.sku}</div>
                      </div>

                      {/* DYNAMIC VARIANTS RENDERED HERE */}
                      <div style={styles.badgeRow}>
                        {renderVariantBadges(v)}
                      </div>

                      <div style={styles.cardFooter}>
                        <div style={styles.price}>
                          ${formatPrice(activePrice)}
                        </div>

                        <div
                          style={
                            stockLevel > 5
                              ? styles.stockGood
                              : stockLevel > 0
                                ? styles.stockLow
                                : styles.stockOut
                          }
                        >
                          {stockLevel > 0 ? (
                            <>
                              <Package size={14} /> {stockLevel} <T text={"in stock"} /></>
                          ) : (
                            <>
                              <AlertCircle size={14} /> <T text={"Out of stock"} /></>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          <div style={styles.paginationControls}>
            <button
              style={{
                ...styles.pageBtn,
                opacity: !hasPrev || loading ? 0.5 : 1,
              }}
              disabled={!hasPrev || loading}
              onClick={() => setCurrentPage((prev) => prev - 1)}
            >
              <T text={"← Previous"} /></button>
            <span style={styles.pageIndicator}><T text={"Page "} />{currentPage}</span>
            <button
              style={{
                ...styles.pageBtn,
                opacity: !hasNext || loading ? 0.5 : 1,
              }}
              disabled={!hasNext || loading}
              onClick={() => setCurrentPage((prev) => prev + 1)}
            >
              <T text={"Next →"} /></button>
          </div>
        </div>
      </div>

      {/* CART PANEL */}
      <div style={styles.cartPanel}>
        <h2 style={styles.cartTitle}>
          <T text={"Current Order"} />{" "}
          <strong style={styles.saleModeLabel}>
            ({t(saleMode === "WHOLESALE" ? "Wholesale" : "Retail")})
          </strong>
        </h2>
        <div style={styles.cartItems}>
          {cart.length === 0 ? (
            <div style={styles.emptyCart}><T text={"Cart is empty"} /></div>
          ) : (
            cart.map((item) => (
              <div key={item.variant} style={styles.cartItem}>
                <div style={styles.cartItemTop}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={styles.cartName}>{item.name}</div>
                    <div style={styles.cartSku}>{item.sku}</div>
                    <div style={{ fontSize: "12px", color: "#94a3b8" }}>
                      {item.display_info}
                    </div>
                  </div>
                  <div style={styles.qtyBox}>
                    <button type="button" style={styles.qtyBtn}
                      onClick={() => updateQuantity(item.variant, -1)}>−</button>
                    <input
                      aria-label={`Quantity for ${item.name}`}
                      inputMode="numeric"
                      type="text"
                      style={styles.qtyInput}
                      value={item.quantity}
                      onChange={(e) => handleQuantityChange(item.variant, e.target.value)}
                      onBlur={handleQuantityBlur}
                    />
                    <button type="button" style={styles.qtyBtn}
                      onClick={() => updateQuantity(item.variant, 1)}>+</button>
                  </div>
                </div>
                <div style={styles.priceEditor}>
                  <div style={styles.priceMetaRow}>
                    <span><T text={"Standard "} />{t(saleMode === "RETAIL" ? "Retail" : "Wholesale")} <T text={" price: "} />{CURRENCY_SYMBOL}{formatPrice(getStandardPrice(item))}</span>
                    <strong><T text={"Line total: "} />{CURRENCY_SYMBOL}{formatPrice((toMinorUnits(item.price_at_sale) || 0) * (Number(item.quantity) || 0) / 100)}</strong>
                  </div>
                  <label htmlFor={`selling-price-${item.variant}`} style={styles.smallLabel}>
                    <T text={"Actual selling price / unit"} /></label>
                  <div style={styles.priceEditRow}>
                    <span style={styles.currencyPrefix}>{CURRENCY_SYMBOL}</span>
                    <input
                      id={`selling-price-${item.variant}`}
                      aria-label={`Selling price per unit for ${item.name}`}
                      type="text"
                      inputMode="decimal"
                      value={item.price_at_sale}
                      onChange={(e) => updateUnitPrice(item.variant, e.target.value)}
                      disabled={!canOverrideUnitPrice}
                      title={!canOverrideUnitPrice ? "Only business Admin users can change selling prices" : "Change negotiated selling price"}
                      style={{
                        ...styles.priceEditInput,
                        background: canOverrideUnitPrice ? "#fff" : "#f1f5f9",
                        cursor: canOverrideUnitPrice ? "text" : "not-allowed",
                      }}
                    />
                    <button type="button" style={styles.restoreBtn}
                      disabled={!canOverrideUnitPrice || !item.price_overridden}
                      onClick={() => restoreUnitPrice(item.variant)}>
                      <T text={"Restore"} /></button>
                  </div>
                  {!canOverrideUnitPrice ? (
                    <span style={styles.helpText}><T text={"Selling prices can only be changed by a business Admin."} /></span>
                  ) : toMinorUnits(item.price_at_sale) === null || toMinorUnits(item.price_at_sale) <= 0 ? (
                    <span style={styles.fieldError}><T text={"Enter a valid price greater than zero (max 2 decimals)."} /></span>
                  ) : item.price_overridden ? (
                    <span style={styles.adjustedHint}><T text={"Negotiated price — the backend verifies your Admin role at checkout."} /></span>
                  ) : null}
                </div>
              </div>
            ))
          )}
        </div>

        <div style={styles.checkout}>
          <div style={styles.totalRow}>
            <span><T text={"Order total"} /></span>
            <span style={{ color: "#2563eb" }}>{CURRENCY_SYMBOL}{formatPrice(cartTotal)}</span>
          </div>

          <div style={{ display: "flex", gap: "8px", marginBottom: "12px" }}>
            <input
              aria-label={t("Customer name")}
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              placeholder={t("Customer Name (Optional for fully paid orders)")}
              style={{ ...styles.input, marginBottom: 0, flex: 1, minWidth: 0 }}
            />
            <button type="button"
              onClick={() => setIsCustomerModalOpen(true)}
              style={styles.customerDetailsBtn}>
              <T text={"+ Details"} /></button>
          </div>

          <label htmlFor="pos-payment-method" style={styles.smallLabel}><T text={"Payment method"} /></label>
          <select
            id="pos-payment-method"
            value={paymentMethod}
            onChange={(e) => setPaymentMethod(e.target.value)}
            style={styles.input}
          >
            <option value="CARD"><T text={"Card"} /></option>
            <option value="CASH"><T text={"Cash"} /></option>
          </select>

          <div style={styles.paymentPanel}>
            <div style={styles.paymentPanelHeader}><T text={"Customer payment"} /></div>
            <label style={styles.checkboxLabel}>
              <input type="checkbox" checked={paymentMode === "FULL"}
                onChange={(e) => {
                  setPaymentMode(e.target.checked ? "FULL" : "CUSTOM");
                  setAmountPaidInput("0");
                  setCheckoutError(null);
                }} />
              <T text={"Pay full order amount"} /></label>
            <label htmlFor="pos-amount-paid" style={styles.smallLabel}><T text={"Amount paid now"} /></label>
            <div style={styles.moneyInputRow}>
              <span style={styles.currencyPrefix}>{CURRENCY_SYMBOL}</span>
              <input
                id="pos-amount-paid"
                type="text"
                inputMode="decimal"
                disabled={paymentMode === "FULL" || cart.length === 0}
                value={paymentMode === "FULL" ? priceString(cartTotal) : amountPaidInput}
                onChange={(e) => {
                  if (/^[0-9]*\.?[0-9]*$/.test(e.target.value)) {
                    setAmountPaidInput(e.target.value);
                    setCheckoutError(null);
                  }
                }}
                style={styles.moneyInput}
              />
            </div>
            {(paidMinor === null || overpayment) && paymentMode === "CUSTOM" && (
              <span style={styles.fieldError}><T text={"Enter an amount from 0 to the total (max 2 decimal places)."} /></span>
            )}
            <div style={styles.paymentSummaryRow}>
              <span><T text={"Remaining balance"} /></span>
              <strong style={{color: balanceMinor > 0 ? "#b91c1c" : "#166534"}}>
                {balanceMinor === null ? "—" : `${CURRENCY_SYMBOL}${formatPrice(balanceMinor / 100)}`}
              </strong>
            </div>
            <div style={styles.paymentSummaryRow}>
              <span><T text={"Payment status"} /></span>
              <strong style={{color: paymentStatus === "PAID" ? "#166534" : "#b91c1c"}}>
                {t(paymentStatus)}
              </strong>
            </div>
            {balanceMinor > 0 && (
              <>
                <label htmlFor="pos-payment-due" style={styles.smallLabel}><T text={"Payment due date (optional)"} /></label>
                <input id="pos-payment-due" type="date" value={paymentDueDate}
                  onChange={(e) => setPaymentDueDate(e.target.value)} style={styles.input} />
                <label htmlFor="pos-payment-notes" style={styles.smallLabel}><T text={"Payment / follow-up notes (optional)"} /></label>
                <textarea id="pos-payment-notes" rows={2}
                  placeholder={t("Agreed remaining payment date, remarks...")}
                  value={paymentNotes}
                  onChange={(e) => setPaymentNotes(e.target.value)}
                  style={{ ...styles.input, resize: "vertical" }} />
                <div style={styles.helpText}><T text={"For balances due, enter a customer name and contact email or phone through + Details."} /></div>
              </>
            )}
          </div>

          {needsBackendChanges && !BACKEND_SUPPORTS_CREDIT_AND_PRICE_OVERRIDES && (
            <div style={styles.previewNotice} role="status">
              <T text={"Preview only: negotiated prices and unpaid/partially paid orders cannot be saved until the Django sales API is updated."} /></div>
          )}
          {checkoutError && <div style={styles.error} role="alert">{checkoutError}</div>}

          <button
            type="button"
            disabled={cart.length === 0 || isCheckingOut ||
              hasInvalidCartPrice || paidMinor === null || overpayment ||
              (needsBackendChanges && !BACKEND_SUPPORTS_CREDIT_AND_PRICE_OVERRIDES)}
            onClick={handleCheckout}
            style={{
              ...styles.checkoutBtn,
              opacity: cart.length === 0 || isCheckingOut ||
                hasInvalidCartPrice || paidMinor === null || overpayment ||
                (needsBackendChanges && !BACKEND_SUPPORTS_CREDIT_AND_PRICE_OVERRIDES) ? 0.6 : 1,
            }}
          >
            {t(isCheckingOut ? "Processing..." : "Complete Checkout")}
          </button>

          {lastCompletedOrderId !== null && (
            <div style={styles.receiptSuccess} role="status">
              <div style={styles.receiptSuccessHeading}>
                <span><T text={"Sale saved · Order #"} />{String(lastCompletedOrderId).padStart(6, "0")}</span>
              </div>
              <p style={styles.receiptSuccessText}>
                <T text={"Print or reprint the receipt for the last completed checkout."} /></p>
              <button
                type="button"
                onClick={handleViewReceipt}
                disabled={isLoadingReceipt || isCheckingOut}
                style={{
                  ...styles.printReceiptBtn,
                  opacity: isLoadingReceipt || isCheckingOut ? 0.6 : 1,
                }}
              >
                <Printer size={17} />
                {t(isLoadingReceipt ? "Loading saved receipt..." : "Print Receipt")}
              </button>
            </div>
          )}
          {receiptError && (
            <div style={styles.receiptError} role="alert">{receiptError}</div>
          )}
        </div>
      </div>

      <CutomerInfoModal
        isOpen={isCustomerModalOpen}
        onClose={() => setIsCustomerModalOpen(false)}
        initialData={{ name: customerName, ...customerDetails }}
        onSave={(data) => {
          setCustomerName(data.name);
          setCustomerDetails({
            email: data.email,
            phone: data.phone,
            address: data.address,
          });
        }}
      />
      <Toast
        message={toast.message}
        type={toast.type}
        onClose={() => setToast({ message: "", type: "success" })}
      />
      <SkuScannerModal
        isOpen={isScannerOpen}
        initialSaleMode={saleMode}
        onClose={() => setIsScannerOpen(false)}
        onAddToCart={addScannedItemToCart}
      />
      <ReceiptModal
        order={receiptOrder}
        onClose={() => setReceiptOrder(null)}
      />
    </div>
  );
}

const styles = {
  receiptSuccess: {
    marginTop: "14px",
    padding: "14px",
    borderRadius: "12px",
    border: "1px solid #bbf7d0",
    background: "#f0fdf4",
  },
  receiptSuccessHeading: {
    color: "#166534",
    fontSize: "14px",
    fontWeight: 800,
  },
  receiptSuccessText: {
    margin: "6px 0 12px",
    color: "#475569",
    fontSize: "12px",
    lineHeight: 1.5,
  },
  printReceiptBtn: {
    display: "flex",
    gap: "8px",
    justifyContent: "center",
    alignItems: "center",
    width: "100%",
    border: "none",
    borderRadius: "9px",
    background: "#1d4ed8",
    color: "#fff",
    fontWeight: 700,
    fontSize: "14px",
    padding: "12px",
    cursor: "pointer",
  },
  receiptError: {
    marginTop: "10px",
    color: "#9a3412",
    background: "#fff7ed",
    border: "1px solid #fed7aa",
    borderRadius: "9px",
    padding: "10px 12px",
    fontSize: "12px",
  },
  page: {
    display: "flex",
    flexWrap: "wrap",
    gap: "24px",
    padding: "24px",
    background: "#f8fafc",
    minHeight: "100vh",
    alignItems: "flex-start",
  },
  productsPanel: {
    display: "flex",
    flexDirection: "column",
    flex: "1 1 60%",
    minWidth: "350px",
    background: "#f8fafc",
    height: "calc(100vh - 48px)",
    boxSizing: "border-box",
  },
  cartPanel: {
    flex: "1 1 320px",
    minWidth: "320px",
    maxWidth: "100%",
    background: "#fff",
    borderRadius: "20px",
    padding: "24px",
    display: "flex",
    flexDirection: "column",
    boxShadow:
      "0 10px 25px -5px rgba(0,0,0,0.05), 0 8px 10px -6px rgba(0,0,0,0.01)",
    position: "sticky",
    top: "24px",
  },
  header: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: "20px",
  },
  headerActions: {
    display: "flex",
    alignItems: "center",
    gap: "12px",
    flexWrap: "wrap",
    justifyContent: "flex-end",
  },
  saleModeToggle: {
    display: "inline-flex",
    padding: "4px",
    borderRadius: "12px",
    background: "#e2e8f0",
    gap: "4px",
  },
  saleModeBtn: {
    border: "none",
    borderRadius: "8px",
    background: "transparent",
    color: "#475569",
    padding: "8px 12px",
    fontSize: "13px",
    fontWeight: "700",
    cursor: "pointer",
  },
  saleModeBtnActive: {
    background: "#ffffff",
    color: "#2563eb",
    boxShadow: "0 1px 3px rgba(15, 23, 42, 0.15)",
  },
  title: {
    margin: 0,
    fontSize: "28px",
    fontWeight: "800",
    color: "#0f172a",
    letterSpacing: "-0.5px",
  },
  subtitle: { margin: "4px 0 0 0", color: "#64748b", fontSize: "14px" },
  summaryBadge: {
    background: "#1e293b",
    color: "#fff",
    padding: "8px 16px",
    borderRadius: "20px",
    fontWeight: "700",
    fontSize: "14px",
  },
  searchAndScanRow: {
    display: "flex",
    alignItems: "stretch",
    gap: "12px",
    marginBottom: "20px",
  },
  searchWrapper: {
    display: "flex",
    alignItems: "center",
    flex: 1,
    minWidth: 0,
    background: "#fff",
    borderRadius: "14px",
    border: "1px solid #dbe3ef",
    overflow: "hidden",
    boxShadow: "0 2px 4px rgba(15, 23, 42, 0.03)",
  },
  searchInput: {
    border: "none",
    outline: "none",
    width: "100%",
    padding: "16px 12px",
    fontSize: "16px",
    color: "#0f172a",
    background: "transparent",
  },
  searchActionBtn: {
    background: "#f1f5f9",
    border: "none",
    borderLeft: "2px solid #e2e8f0",
    padding: "0 24px",
    alignSelf: "stretch",
    fontWeight: "700",
    color: "#334155",
    cursor: "pointer",
    fontSize: "15px",
    transition: "background 0.2s",
  },
  scanBtn: {
    flexShrink: 0,
    border: "none",
    borderRadius: "14px",
    background: "#2563eb",
    color: "#ffffff",
    padding: "0 20px",
    fontSize: "14px",
    fontWeight: "800",
    cursor: "pointer",
    boxShadow: "0 6px 16px rgba(37, 99, 235, 0.22)",
  },
  emptyState: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    flex: 1,
    padding: "40px 20px",
    background: "#fff",
    borderRadius: "16px",
    border: "2px dashed #e2e8f0",
    textAlign: "center",
    marginTop: "20px",
  },
  emptyStateTitle: {
    margin: "0 0 8px 0",
    fontSize: "18px",
    fontWeight: "700",
    color: "#0f172a",
  },
  emptyStateText: { margin: 0, fontSize: "14px", color: "#64748b" },
  productGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))",
    gap: "16px",
    paddingBottom: "24px",
  },
  productCard: {
    background: "#fff",
    borderRadius: "16px",
    padding: "16px",
    boxShadow:
      "0 4px 6px -1px rgba(0,0,0,0.03), 0 2px 4px -2px rgba(0,0,0,0.03)",
    display: "flex",
    flexDirection: "column",
    gap: "12px",
    transition: "transform 0.1s, box-shadow 0.1s, border-color 0.2s",
  },
  cardHeader: { display: "flex", flexDirection: "column", gap: "2px" },
  productName: {
    fontSize: "16px",
    fontWeight: "700",
    color: "#0f172a",
    lineHeight: "1.2",
  },
  skuText: {
    fontSize: "12px",
    color: "#94a3b8",
    fontFamily: "monospace",
    fontWeight: "600",
  },
  badgeRow: { display: "flex", gap: "6px", flexWrap: "wrap" },
  variantBadge: {
    background: "#f1f5f9",
    color: "#475569",
    padding: "4px 10px",
    borderRadius: "6px",
    fontSize: "12px",
    fontWeight: "600",
  },
  cardFooter: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    gap: "8px",
    marginTop: "auto",
    paddingTop: "8px",
  },
  price: {
    fontSize: "20px",
    fontWeight: "800",
    color: "#2563eb",
    letterSpacing: "-0.5px",
  },
  stockGood: {
    display: "flex",
    alignItems: "center",
    gap: "4px",
    background: "#dcfce7",
    color: "#166534",
    padding: "4px 8px",
    borderRadius: "20px",
    fontSize: "12px",
    fontWeight: "700",
  },
  stockLow: {
    display: "flex",
    alignItems: "center",
    gap: "4px",
    background: "#fef08a",
    color: "#854d0e",
    padding: "4px 8px",
    borderRadius: "20px",
    fontSize: "12px",
    fontWeight: "700",
  },
  stockOut: {
    display: "flex",
    alignItems: "center",
    gap: "4px",
    background: "#fee2e2",
    color: "#991b1b",
    padding: "4px 8px",
    borderRadius: "20px",
    fontSize: "12px",
    fontWeight: "700",
  },
  cartTitle: {
    marginTop: 0,
    marginBottom: "20px",
    color: "#0f172a",
    fontSize: "20px",
  },
  saleModeLabel: { color: "#2563eb", fontSize: "14px" },
  cartItems: { maxHeight: "420px", overflowY: "auto", paddingRight: "8px" },
  emptyCart: {
    textAlign: "center",
    color: "#94a3b8",
    padding: "40px 0",
    fontSize: "15px",
  },
  cartItem: {
    display: "flex",
    flexDirection: "column",
    alignItems: "stretch",
    padding: "16px 0",
    borderBottom: "1px solid #f1f5f9",
  },
  cartItemTop: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "12px",
    flexWrap: "wrap",
  },
  priceEditor: {
    marginTop: "10px",
    background: "#f8fafc",
    border: "1px solid #e2e8f0",
    borderRadius: "10px",
    padding: "10px",
  },
  priceMetaRow: {
    display: "flex",
    justifyContent: "space-between",
    gap: "8px",
    flexWrap: "wrap",
    color: "#64748b",
    fontSize: "12px",
    marginBottom: "8px",
  },
  smallLabel: {
    fontSize: "13px",
    fontWeight: 600,
    color: "#475569",
    display: "block",
    marginBottom: "6px",
  },
  priceEditRow: { display: "flex", alignItems: "center", gap: "8px" },
  currencyPrefix: { color: "#64748b", fontWeight: 700, fontSize: "13px" },
  priceEditInput: {
    minWidth: 0, flex: 1, padding: "10px", borderRadius: "8px",
    border: "1px solid #cbd5e1", background: "#fff", fontSize: "14px", color: "#000"
  },
  restoreBtn: {
    border: "1px solid #bfdbfe", color: "#2563eb", background: "#eff6ff",
    borderRadius: "8px", padding: "10px", cursor: "pointer", fontWeight: 600,
  },
  fieldError: { fontSize: "12px", color: "#dc2626", display: "block", marginTop: "6px" },
  adjustedHint: { fontSize: "12px", color: "#854d0e", display: "block", marginTop: "6px" },
  cartSku: {
    fontWeight: "700",
    color: "#0f172a",
    fontSize: "15px",
    marginBottom: "4px",
  },
  cartName: { color: "#64748b", fontSize: "13px" },
  qtyBox: { display: "flex", alignItems: "center", gap: "12px" },
  qtyBtn: {
    width: "32px",
    height: "32px",
    borderRadius: "8px",
    border: "none",
    cursor: "pointer",
    background: "#f1f5f9",
    color: "#334155",
    fontWeight: "700",
    fontSize: "16px",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    transition: "background 0.1s",
  },
  qtyInput: {
    width: "48px",
    textAlign: "center",
    fontWeight: "700",
    color: "#0f172a",
    border: "1px solid #cbd5e1",
    borderRadius: "6px",
    padding: "6px 4px",
    fontSize: "14px",
    outline: "none",
    background: "#fff",
    boxShadow: "inset 0 1px 2px rgba(0, 0, 0, 0.05)",
  },
  customerDetailsBtn: {
    background: "#eff6ff", color: "#2563eb", border: "1px solid #bfdbfe",
    padding: "0 16px", borderRadius: "10px", fontWeight: 600,
    cursor: "pointer", whiteSpace: "nowrap",
  },
  paymentPanel: {
    padding: "14px", background: "#f8fafc", border: "1px solid #e2e8f0",
    borderRadius: "12px", marginBottom: "14px",
  },
  paymentPanelHeader: { fontWeight: 800, fontSize: "15px", marginBottom: "12px", color: "#0f172a" },
  checkboxLabel: {
    display: "flex", alignItems: "center", gap: "8px", marginBottom: "12px",
    fontSize: "13px", fontWeight: 600, color: "#334155", cursor: "pointer",
  },
  moneyInputRow: { display: "flex", alignItems: "center", gap: "8px", marginBottom: "12px" },
  moneyInput: {
    flex: 1, minWidth: 0, padding: "12px", border: "1px solid #cbd5e1",
    borderRadius: "8px", fontSize: "15px", boxSizing: "border-box",
  },
  paymentSummaryRow: {
    display: "flex", alignItems: "center", justifyContent: "space-between",
    gap: "8px", marginBottom: "10px", fontSize: "14px", color: "#475569",
  },
  helpText: { color: "#64748b", fontSize: "12px", lineHeight: 1.5 },
  previewNotice: {
    background: "#fffbeb", color: "#92400e", padding: "12px", borderRadius: "10px",
    marginBottom: "14px", fontSize: "13px", border: "1px solid #fde68a",
    lineHeight: 1.5,
  },
  checkout: { marginTop: "24px", paddingTop: "24px" },
  totalRow: {
    display: "flex",
    justifyContent: "space-between",
    fontSize: "24px",
    fontWeight: "800",
    color: "#0f172a",
    marginBottom: "24px",
  },
  input: {
    width: "100%",
    padding: "14px",
    marginBottom: "12px",
    borderRadius: "10px",
    border: "1px solid #cbd5e1",
    boxSizing: "border-box",
    fontSize: "15px",
    outline: "none",
  },
  checkoutBtn: {
    width: "100%",
    border: "none",
    borderRadius: "12px",
    padding: "16px",
    background: "#2563eb",
    color: "#fff",
    fontWeight: "700",
    cursor: "pointer",
    fontSize: "16px",
    marginTop: "8px",
    boxShadow: "0 4px 12px rgba(37,99,235,0.2)",
  },
  error: {
    background: "#fef2f2",
    color: "#dc2626",
    padding: "12px",
    borderRadius: "10px",
    marginBottom: "16px",
    fontSize: "14px",
    fontWeight: "500",
    border: "1px solid #fecaca",
  },
  loading: {
    padding: "60px",
    textAlign: "center",
    color: "#64748b",
    fontWeight: "500",
  },
  paginationControls: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: "auto",
    paddingTop: "16px",
    background: "#f8fafc",
  },
  pageBtn: {
    padding: "10px 20px",
    borderRadius: "8px",
    border: "1px solid #cbd5e1",
    background: "#fff",
    cursor: "pointer",
    fontWeight: "600",
    color: "#334155",
  },
  pageIndicator: { fontWeight: "600", color: "#0f172a" },
  cartUnitPrice: {
    marginTop: "4px",
    color: "#2563eb",
    fontSize: "12px",
    fontWeight: "700",
  },
};
