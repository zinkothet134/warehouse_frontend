import { T, useLanguage } from "../i18n/LanguageContext";
import { useState, useEffect, useRef } from "react";
import api from "../libs/api";
import { isConnectionProblem, requiresCheckoutReview } from "../libs/connectionStatus";
import { useConnectionStatus } from "../libs/useConnectionStatus";
import { jwtDecode } from "jwt-decode";
import { Search, Package, AlertCircle, Printer, X } from "lucide-react";
import "../assets/common/POS.css";
import CutomerInfoModal from "../components/sales/CustomerInfoModal";
import Toast from "../components/common/Toast";
import SkuScannerModal from "../components/sales/SkuScannerModal";
import ReceiptModal from "../components/sales/ReceiptModal";
import CartDraftsModal from "../components/sales/CartDraftsModal";
import CustomerAccountPicker from "../components/sales/CustomerAccountPicker";
import { useProductThumbnails } from "../libs/useProductThumbnails";
import "../assets/common/ProductPhotos.css";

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
  const { t, language } = useLanguage();
  const canOverrideUnitPrice = canCurrentUserOverridePrice();
  const connection = useConnectionStatus();
  const connectionBlocked = isConnectionProblem(connection.status);
  // This marker is not a sale record or an idempotency key. It only prevents
  // retrying a possibly completed regular checkout without reviewing records.
  const standardPendingKey = "chue_pending_standard_checkout_v1";
  const [standardCheckoutPending, setStandardCheckoutPending] = useState(() => {
    try { return Boolean(localStorage.getItem(standardPendingKey)); } catch { return false; }
  });
  useEffect(() => {
    const syncPending = (event) => {
      if (event.key === standardPendingKey || event.key === null) {
        setStandardCheckoutPending(Boolean(localStorage.getItem(standardPendingKey)));
      }
    };
    window.addEventListener("storage", syncPending);
    return () => window.removeEventListener("storage", syncPending);
  }, [standardPendingKey]);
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
  const [isComposing, setIsComposing] = useState(false);
  const [inventoryError, setInventoryError] = useState(false);
  const [searchRetry, setSearchRetry] = useState(0);
  const [resultKey, setResultKey] = useState(null);
  const requestKey = JSON.stringify([currentPage, activeSearch, searchRetry]);
  const searchPending = isComposing || search.trim() !== activeSearch;
  const resultsBusy = loading || searchPending || resultKey !== requestKey;
  const [showProductPhotos, setShowProductPhotos] = useState(() => {
    try { return localStorage.getItem("chue_pos_show_photos") !== "0"; } catch { return true; }
  });
  const productPhotos = useProductThumbnails(variants.map(v => v.product), showProductPhotos && !resultsBusy && !inventoryError, searchRetry);

  const [cart, setCart] = useState([]);
  const [draft, setDraft] = useState(null);
  const [draftsOpen, setDraftsOpen] = useState(() => new URLSearchParams(window.location.search).get("savedCarts") === "1");
  const [draftBusy, setDraftBusy] = useState(false);
  const [draftError, setDraftError] = useState("");
  const [uncertainDraft, setUncertainDraft] = useState(false);
  const [draftSavePending, setDraftSavePending] = useState(false);
  const operationGate = useRef(false);
  const pendingDraftId = useRef(null);
  const [customerName, setCustomerName] = useState("");
  const [selectedCustomerId, setSelectedCustomerId] = useState(null);
  const [customerDetails, setCustomerDetails] = useState({
    email: "default@gmail.com",
    phone: "",
    address: "",
  });
  const [isCustomerModalOpen, setIsCustomerModalOpen] = useState(false);

  const [saleMode, setSaleMode] = useState("RETAIL");
  const [paymentMethod, setPaymentMethod] = useState("CASH");
  const [paymentMode, setPaymentMode] = useState("FULL");
  const [amountPaidInput, setAmountPaidInput] = useState("0");
  const [debtConsent, setDebtConsent] = useState("");
  const debtPendingKey = "chue_pending_debt_checkout_v1";
  const [debtPending, setDebtPending] = useState(() => {
    try { return localStorage.getItem(debtPendingKey) || ""; } catch { return ""; }
  });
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

  const executeSearch = (value = search) => {
    setActiveSearch(value.trim());
    setCurrentPage(1);
  };

  const handleKeyDown = (e) => {
    if (e.key === "Enter" && !isComposing && !e.nativeEvent.isComposing) {
      e.preventDefault();
      executeSearch();
    }
  };

  // Keep the input mounted, and wait briefly before searching the whole catalog.
  useEffect(() => {
    if (isComposing || search.trim() === activeSearch) return;
    const timer = setTimeout(() => {
      setActiveSearch(search.trim());
      setCurrentPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [search, activeSearch, isComposing]);

  useEffect(() => {
    if (searchPending) return;
    const controller = new AbortController();
    let current = true;
    const fetchInventory = async () => {
      setLoading(true);
      setInventoryError(false);
      try {
        const response = await api.get("products/variants/", {
          params: { page: currentPage, search: activeSearch },
          signal: controller.signal,
        });
        if (!current) return;
        const rows = response.data.results ?? response.data;
        setVariants(Array.isArray(rows) ? rows : []);
        setHasNext(Boolean(response.data.next));
        setHasPrev(Boolean(response.data.previous));
      } catch (err) {
        if (!current || controller.signal.aborted) return;
        console.error("Failed to fetch inventory:", err);
        setVariants([]);
        setHasNext(false);
        setHasPrev(false);
        setInventoryError(true);
      } finally {
        if (current) {
          setResultKey(requestKey);
          setLoading(false);
        }
      }
    };
    fetchInventory();
    return () => {
      current = false;
      controller.abort();
    };
  }, [currentPage, activeSearch, searchPending, requestKey]);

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
  const extraMinor = overpayment ? paidMinor - cartTotalMinor : 0;
  const debtConsentKey = JSON.stringify([selectedCustomerId, paidMinor, cartTotalMinor, paymentMethod]);
  const settleDebt = overpayment && !!selectedCustomerId && debtConsent === debtConsentKey;
  const invalidOverpayment = overpayment && !settleDebt;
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
    hasNegotiatedPrice || overpayment || (balanceMinor !== null && balanceMinor > 0);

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

  const clearCart = () => {
    setDebtConsent("");
    setSelectedCustomerId(null); setCart([]); setCustomerName(""); setCustomerDetails({ email: "default@gmail.com", phone: "", address: "" });
    setPaymentMethod("CASH"); setPaymentMode("FULL"); setAmountPaidInput("0"); setPaymentDueDate(""); setPaymentNotes("");
    setDraft(null); pendingDraftId.current = null; setUncertainDraft(false); setDraftSavePending(false); setDraftError(""); setCheckoutError(null);
  };
  const clearPendingStandardCheckout = () => {
    try {
      localStorage.removeItem(standardPendingKey);
      setStandardCheckoutPending(false);
      return true;
    } catch {
      setCheckoutError(t("Unable to clear the checkout warning. Contact your business administrator."));
      return false;
    }
  };
  const resumeDraft = (d) => {
    if (operationGate.current || uncertainDraft || draftSavePending || standardCheckoutPending || connectionBlocked) return;
    if (cart.length && !window.confirm(t("Replace the current cart? Unsaved changes will be lost."))) return;
    const x = d.snapshot;
    setCart(x.items.map(i => ({...i, retail_price:Number(i.retail_price), wholesale_price:Number(i.wholesale_price)})));
    setDebtConsent("");
    setSelectedCustomerId(x.customer_id || null); setSaleMode(x.order_type); setCustomerName(x.customer_name || "");
    setCustomerDetails({email:x.customer_email || "default@gmail.com", phone:x.customer_phone || "", address:x.customer_address || ""});
    setPaymentMethod(x.payment_method); setPaymentMode(x.payment_mode); setAmountPaidInput(x.amount_paid_input || "0");
    setPaymentDueDate(x.payment_due_date || ""); setPaymentNotes(x.payment_notes || "");
    setDraft({id:d.id,revision:d.revision}); pendingDraftId.current=d.id;
    setDraftsOpen(false); setDraftError(""); setCheckoutError(null);
  };
  const saveDraft = async () => {
    if (operationGate.current || !cart.length || uncertainDraft || debtPending || standardCheckoutPending || connectionBlocked) return;
    setDraftError("");
    if (hasInvalidCartPrice || cart.some(i=>!Number.isInteger(Number(i.quantity))||Number(i.quantity)<1)) {setDraftError(t("Enter valid cart quantities and prices before saving."));return;}
    if (!window.crypto?.randomUUID) {setDraftError(t("A secure browser is required to save drafts."));return;}
    const id=draft?.id || pendingDraftId.current || window.crypto.randomUUID(); pendingDraftId.current=id;
    operationGate.current=true;setDraftBusy(true);
    try {
      await api.put(`sales/cart-drafts/${id}/`,{revision:draft?.revision ?? null,snapshot:{
        items:cart.map(i=>({variant:i.variant,quantity:Number(i.quantity),price_at_sale:priceString(i.price_at_sale),price_overridden:!!i.price_overridden})),
        customer_id:selectedCustomerId,customer_name:customerName,customer_email:customerDetails.email,customer_phone:customerDetails.phone,customer_address:customerDetails.address,
        order_type:saleMode,payment_method:paymentMethod,payment_mode:paymentMode,amount_paid_input:amountPaidInput,payment_due_date:paymentDueDate||null,payment_notes:paymentNotes
      }});
      // Hold and clear the working cart only after server confirms the save.
      clearCart(); showToast(t("Draft saved. No stock or payment recorded."),"success");
    } catch(e) {
      const d=e.response?.data;
      if (requiresCheckoutReview(e)) {
        setDraftSavePending(true);
        setDraftError(t("Draft save outcome uncertain. Retry saving the same cart."));
      } else {
        setDraftError(typeof d?.detail==="string" ? d.detail : t("Checkout failed. Review the server response."));
      }
    }
    finally{operationGate.current=false;setDraftBusy(false);}
  };

  const handleCheckout = async () => {
    if (cart.length === 0 || isCheckingOut || operationGate.current || draftSavePending || debtPending || standardCheckoutPending) return;
    if (connectionBlocked) {
      setCheckoutError(t("Check the server connection before completing checkout."));
      return;
    }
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
    if (paidMinor === null || invalidOverpayment) {
      setCheckoutError("Enter a valid payment or select an existing customer and confirm the extra payment to old debts.");
      return;
    }
    if (balanceMinor > 0 && !customerName.trim()) {
      setCheckoutError("Customer name is required for an outstanding balance.");
      return;
    }
    if (balanceMinor > 0 && !customerDetails.phone.trim() && (!customerDetails.email.trim() || customerDetails.email.trim().toLowerCase() === "default@gmail.com")) {
      setCheckoutError("Add a customer phone number or email for payment follow-up.");
      return;
    }
    if (needsBackendChanges && !BACKEND_SUPPORTS_CREDIT_AND_PRICE_OVERRIDES) {
      setCheckoutError(
        "Preview only: partial/unpaid sales and negotiated prices require the Django sales API update before checkout can be saved.",
      );
      return;
    }

    // Persist an unresolved reference before sending a debt checkout. A lost
    // response must never silently create a second sale or debt payment.
    let debtReference = null;
    if (settleDebt) {
      try {
        if (localStorage.getItem(debtPendingKey)) {
          setDebtPending(localStorage.getItem(debtPendingKey));
          setCheckoutError("Previous debt checkout unresolved. Check Order History first.");
          return;
        }
        debtReference = window.crypto.randomUUID();
        localStorage.setItem(debtPendingKey, debtReference);
        setDebtPending(debtReference);
      } catch {
        setCheckoutError("Debt checkout requires a secure browser and available local storage.");
        return;
      }
    }
    let standardAttempt = false;
    operationGate.current=true;
    setIsCheckingOut(true);
    try {
      const payload = {
        ...(selectedCustomerId ? {customer: selectedCustomerId} : {}),
        customer_name: customerName,
        customer_email: customerDetails.email.trim().toLowerCase() === "default@gmail.com" ? "" : customerDetails.email,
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
        if (settleDebt) {
          payload.apply_excess_to_debt = true;
          payload.debt_checkout_reference = debtReference;
        }
        payload.payment_due_date = balanceMinor > 0 ? paymentDueDate || null : null;
        payload.payment_notes = paymentNotes.trim();
      }

      if (!draft && !debtReference) {
        // Write before sending the request, so a reload after a lost response
        // cannot silently remove the reminder to check Order History.
        try {
          if (localStorage.getItem(standardPendingKey)) {
            setStandardCheckoutPending(true);
            return;
          }
          localStorage.setItem(standardPendingKey, String(Date.now()));
          standardAttempt = true;
          setStandardCheckoutPending(true);
        } catch {
          setCheckoutError(t("Checkout requires available browser storage. Contact your business administrator."));
          return;
        }
      }
      const response = draft ? await api.post(`sales/cart-drafts/${draft.id}/checkout/`, {revision:draft.revision,checkout:payload}) : await api.post("sales/orders/", payload);
      const savedOrderId = response.data?.id;
      if (savedOrderId == null) throw new Error("Missing order ID");
      if (standardAttempt) clearPendingStandardCheckout();
      if (debtReference) {
        try { localStorage.removeItem(debtPendingKey); setDebtPending(""); } catch { /* keep warning until manually verified */ }
      }
      setDebtConsent("");

      // Only a response with an order ID confirms a completed sale.
      setLastCompletedOrderId(savedOrderId);
      setReceiptOrder(null);
      setReceiptError("");
      showToast("Sale completed successfully!", "success");
      setDraft(null); pendingDraftId.current=null; setUncertainDraft(false);
      setCart([]);
      setSelectedCustomerId(null);
      setCustomerName("");
      setCustomerDetails({ email: "default@gmail.com", phone: "", address: "" });
      setPaymentMethod("CASH");
      setPaymentMode("FULL");
      setAmountPaidInput("0");
      setPaymentDueDate("");
      setPaymentNotes("");
    } catch (err) {
      // Clear only on known validation/permission rejection. Network and
      // ambiguous responses require checking the actual order/payment history.
      if (debtReference && [400, 401, 403, 404, 422].includes(err.response?.status)) {
        const msg = JSON.stringify(err.response?.data || {});
        if (!msg.includes("already been used") && !msg.includes("already checked out")) {
          try { localStorage.removeItem(debtPendingKey); setDebtPending(""); } catch { /* keep warning */ }
        }
      }
      const requiresReview = requiresCheckoutReview(err);
      if (standardAttempt && !requiresReview) clearPendingStandardCheckout();
      if (draft && requiresReview) setUncertainDraft(true);
      if (requiresReview) {
        const message = t("Checkout not confirmed. Check Order History and payments before retrying; the sale may already have been saved.");
        setCheckoutError(message);
        showToast(message, "error");
        return;
      }
      const responseData = err.response?.data;
      const backendError =
        typeof responseData?.detail === "string"
          ? responseData.detail
          : typeof responseData?.message === "string"
            ? responseData.message
            : Array.isArray(responseData?.non_field_errors)
              ? responseData.non_field_errors.join(" ")
              : responseData?.amount_paid || responseData?.customer ? String(responseData.amount_paid || responseData.customer) : t("Checkout failed. Review the server response.");
      setCheckoutError(backendError);
      showToast(t(debtReference ? "Checkout not confirmed. Check the error and Order History before retrying." : "Checkout failed. Please try again."), "error");
    } finally {
      operationGate.current=false;
      setIsCheckingOut(false);
    }
  };

  return (
    <div className="pos-workspace">
      {/* PRODUCTS PANEL */}
      <section className="pos-products" aria-label={t("Products")}>
        <div className="pos-header">
          <div>
            <h1 className="pos-title"><T text={"Point of Sale"} /></h1>
            <p className="pos-subtitle">
              <T text={"Select products to add to the"} />{t(saleMode === "RETAIL" ? "Retail" : "Wholesale")} <T text={"cart"} /></p>
          </div>
          <div className="pos-header-actions">
            <button type="button" className="pos-photo-toggle" aria-pressed={showProductPhotos} onClick={() => {
              const next = !showProductPhotos; setShowProductPhotos(next);
              try { localStorage.setItem("chue_pos_show_photos", next ? "1" : "0"); } catch { /* Optional preference. */ }
            }}>{language === "my" ? (showProductPhotos ? "ဓာတ်ပုံ ဖျောက်ရန်" : "ဓာတ်ပုံ ပြရန်") : (showProductPhotos ? "Hide photos" : "Show photos")}</button>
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
            <div className="pos-count" aria-live="polite" style={{ display: "grid", gap: "3px" }}>
              <span data-chue-cart-type-count>
                {cart.length} {language === "my" ? "ပစ္စည်းအမျိုးအစား" : "Product types"}
              </span>
              <span>{totalItems} <T text={" Items in Cart"} /></span>
            </div>
          </div>
        </div>

        <div className="pos-search-row">
          <div className="pos-search-wrapper">
            <Search size={18} color="#64748b" style={{ marginLeft: "12px" }} />
            <input
              type="text"
              placeholder={t("Search SKU, product, color, or size...")}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={handleKeyDown}
              className="pos-search-input"
              aria-label={t("Search SKU, product, color, or size...")}
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              onCompositionStart={() => setIsComposing(true)}
              onCompositionEnd={(e) => { setSearch(e.currentTarget.value); setIsComposing(false); }}
            />
            {search && <button type="button" className="pos-clear-search"
              aria-label={t("Clear")} title={t("Clear")}
              onClick={() => { setSearch(""); executeSearch(""); }}><X size={18} /></button>}
          </div>
          <button
            type="button"
            onClick={() => setIsScannerOpen(true)}
            className="pos-scan-button"
          >
            <T text={"Scan barcode"} /></button>
        </div>

        <div className="pos-results" aria-busy={resultsBusy}>
          {resultsBusy ? (
            <div className="pos-search-status" role="status">{t("Finding...")}</div>
          ) : inventoryError ? (
            <div className="pos-search-status" role="alert">
              {t("Could not load products.")}
              <button type="button" className="pos-retry" onClick={() => setSearchRetry(n => n + 1)}>{t("Retry")}</button>
            </div>
          ) : variants.length === 0 ? (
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
            <div className="pos-product-grid">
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
                    <button
                      type="button"
                      key={v.id}
                      className="pos-product-card"
                      disabled={isOutOfStock || resultsBusy}
                      style={{
                        opacity: isOutOfStock ? 0.6 : 1,
                        cursor: isOutOfStock ? "not-allowed" : "pointer",
                        border: isOutOfStock
                          ? "1px solid #e2e8f0"
                          : "1px solid #bfdbfe",
                      }}
                      onClick={() => !isOutOfStock && !resultsBusy && addToCart(v)}
                    >
                      {showProductPhotos && productPhotos[v.product] && <img className="pos-product-photo" src={productPhotos[v.product]} alt="" loading="lazy" />}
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
                    </button>
                  );
                })
              )}
            </div>
          )}

        </div>
          <div className="pos-pagination">
            <button
              style={{
                ...styles.pageBtn,
                opacity: !hasPrev || resultsBusy ? 0.5 : 1,
              }}
              disabled={!hasPrev || resultsBusy}
              onClick={() => setCurrentPage((prev) => prev - 1)}
            >
              <T text={"← Previous"} /></button>
            <span style={styles.pageIndicator}><T text={"Page "} />{currentPage}</span>
            <button
              style={{
                ...styles.pageBtn,
                opacity: !hasNext || resultsBusy ? 0.5 : 1,
              }}
              disabled={!hasNext || resultsBusy}
              onClick={() => setCurrentPage((prev) => prev + 1)}
            >
              <T text={"Next →"} /></button>
          </div>
      </section>

      {/* CART PANEL */}
      <section className="pos-cart" aria-label={t("Current Order")}>
        <div className="pos-cart-heading">
        <h2 className="pos-cart-title">
          <T text={"Current Order"} />{" "}
          <strong style={styles.saleModeLabel}>
            ({t(saleMode === "WHOLESALE" ? "Wholesale" : "Retail")})
          </strong>
        </h2>
          <div className="pos-total">
            <span><T text={"Order total"} /></span>
            <span style={{ color: "#2563eb" }}>{CURRENCY_SYMBOL}{formatPrice(cartTotal)}</span>
          </div>
        </div>
        <div className="pos-cart-scroll">
        <div className="pos-cart-items">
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

        <div className="pos-checkout">
          {draftBusy&&<div role="status" style={{position:"fixed",inset:0,zIndex:1100,background:"#0f172a55",display:"grid",placeItems:"center"}}><div style={{padding:20,background:"white",borderRadius:10,color:"#0f172a"}}>{t("Saving draft...")}</div></div>}
          <div style={{display:"flex",flexWrap:"wrap",gap:8,marginBottom:10}}>
            <button type="button" style={styles.customerDetailsBtn} disabled={!cart.length||draftBusy||isCheckingOut||uncertainDraft||standardCheckoutPending||connectionBlocked||!!debtPending} onClick={saveDraft}>{t("Save & hold cart")}</button>
            <button type="button" style={styles.customerDetailsBtn} disabled={draftBusy||isCheckingOut||uncertainDraft||draftSavePending||standardCheckoutPending||connectionBlocked} onClick={()=>setDraftsOpen(true)}>{t("Saved carts")}</button>
          </div>
          {draft&&<div role="status" style={styles.helpText}>{t("Resumed draft — checkout will close this saved cart.")}</div>}
          {uncertainDraft&&<div role="alert" style={styles.error}>{t("Checkout outcome uncertain. Do not start a new sale. Check Order History or retry the same draft checkout.")}</div>}
          {draftError&&<div role="alert" style={styles.error}>{draftError}</div>}
          {draftSavePending&&<div role="alert" style={styles.error}>{t("Draft save outcome uncertain. Retry saving the same cart.")}</div>}
          {draftsOpen&&<CartDraftsModal onClose={()=>setDraftsOpen(false)} onResume={resumeDraft}/>}



          <CustomerAccountPicker disabled={isCheckingOut || draftBusy || uncertainDraft || draftSavePending} onSelect={c=>{
            setSelectedCustomerId(c.id); setCustomerName(c.name);
            setCustomerDetails({email:c.email || "",phone:c.phone || "",address:c.address || ""});
          }}/>
          {selectedCustomerId && <div style={styles.helpText}>Customer account #{selectedCustomerId} <button type="button" disabled={isCheckingOut || draftBusy || uncertainDraft || draftSavePending} onClick={()=>{setSelectedCustomerId(null);setCustomerName("");setCustomerDetails({email:"default@gmail.com",phone:"",address:""});}}>Clear / ပြောင်းရန်</button></div>}
          <div style={{ display: "flex", gap: "8px", marginBottom: "12px" }}>
            <input
              readOnly={!!selectedCustomerId}
              aria-label={t("Customer name")}
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              placeholder={t("Customer Name (Optional for fully paid orders)")}
              style={{ ...styles.input, marginBottom: 0, flex: 1, minWidth: 0 }}
            />
            <button type="button"
              disabled={!!selectedCustomerId}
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
            <option value="CASH">{t("Cash")}</option>
            <option value="BANK">{t("Bank")}</option>
            <option value="KPAY">{t("KPay")}</option>
            <option value="AYA_PAY">{t("AYA Pay")}</option>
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
            {paidMinor === null && paymentMode === "CUSTOM" && (
              <span style={styles.fieldError}>{t("Enter a valid amount (max 2 decimal places).")}</span>
            )}
            {overpayment && <div style={{...styles.helpText, padding:8}}>
              <div>ယခုအရောင်းအတွက် / This sale: {formatPrice(cartTotalMinor / 100)} MMK</div>
              <div>အရင်အကြွေးဆပ်ငွေ / Extra for old debts: {formatPrice(extraMinor / 100)} MMK</div>
              {!selectedCustomerId ? <div role="alert">ရှိပြီးသားဖောက်သည် ရွေးပါ / Select an existing customer account.</div> :
                <label style={styles.checkboxLabel}>
                  <input type="checkbox" checked={settleDebt} disabled={isCheckingOut || !!debtPending}
                    onChange={e=>setDebtConsent(e.target.checked ? debtConsentKey : "")} />
                  ပိုငွေကို ယခင်အကြွေးထဲ ဆပ်ရန် / Apply extra to previous debts
                </label>}
              <small>အကြွေးဟောင်းဆုံးမှ စဆပ်မည်။ အတည်ပြုနိုင်သော အကြွေးထက် ပိုမဆပ်နိုင်ပါ။ / Oldest verified debts first; extra cannot exceed verified debt.</small>
            </div>}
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
          {standardCheckoutPending && !isCheckingOut && (
            <div role="alert" style={styles.error} className="pos-connection-resolution">
              <strong>{t("Checkout confirmation required")}</strong>
              <p>{t("Checkout not confirmed. Check Order History and payments before retrying; the sale may already have been saved.")}</p>
              <div className="pos-resolution-actions">
                <a href="/orders" target="_blank" rel="noopener noreferrer">{t("Open Order History in a new tab")}</a>
                <button type="button" disabled={connectionBlocked} onClick={() => {
                  if (window.confirm(t("Have you confirmed the sale and payment were saved? This will clear this cart without creating or reversing any sale.")) && clearPendingStandardCheckout()) clearCart();
                }}>{t("Sale found — clear this cart")}</button>
                <button type="button" disabled={connectionBlocked} onClick={() => {
                  if (window.confirm(t("Have you checked Order History and payment records and confirmed that the previous sale was not saved? This only unlocks checkout; it will not submit a sale.")) && clearPendingStandardCheckout()) setCheckoutError(null);
                }}>{t("No sale found — allow retry")}</button>
              </div>
            </div>
          )}
          {debtPending && !isCheckingOut && <div role="alert" style={styles.error}>
            အကြွေးဆပ်ငွေပါသော အရောင်းအခြေအနေကို Order History နှင့် Payment History တွင် အရင်စစ်ပါ။ ထပ်မံ Checkout မလုပ်ပါနှင့်။ / Verify the unresolved sale and payments before clearing this warning.
            <button type="button" disabled={isCheckingOut || connectionBlocked} onClick={()=>{
              if (window.confirm("Have you verified the previous checkout and debt payments in Order History? Clearing this warning does not cancel or undo any payment.")) {
                localStorage.removeItem(debtPendingKey); setDebtPending(""); setDebtConsent("");
              }
            }}>စာရင်းစစ်ပြီး / Clear warning</button>
          </div>}
          {checkoutError && <div style={styles.error} role="alert">{checkoutError}</div>}

          <button
            type="button"
            disabled={cart.length === 0 || isCheckingOut || draftBusy || draftSavePending ||
              hasInvalidCartPrice || paidMinor === null || invalidOverpayment || !!debtPending || standardCheckoutPending || connectionBlocked ||
              (needsBackendChanges && !BACKEND_SUPPORTS_CREDIT_AND_PRICE_OVERRIDES)}
            onClick={handleCheckout}
            style={{
              ...styles.checkoutBtn,
              opacity: cart.length === 0 || isCheckingOut ||
                hasInvalidCartPrice || paidMinor === null || invalidOverpayment || !!debtPending || standardCheckoutPending || connectionBlocked ||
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
      </section>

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
  cardHeader: {
    display: "flex",
    flexDirection: "column",
    gap: "4px",
    minWidth: 0,
    width: "100%",
  },
  productName: {
    fontSize: "17px",
    fontWeight: "700",
    color: "#0f172a",
    lineHeight: 1.5,
    overflowWrap: "anywhere",
  },
  skuText: {
    fontSize: "11px",
    color: "#64748b",
    fontFamily: "monospace",
    fontWeight: "500",
    lineHeight: 1.4,
    overflowWrap: "anywhere",
  },
  badgeRow: { display: "flex", gap: "6px", flexWrap: "wrap" },
  variantBadge: {
    background: "#f1f5f9",
    color: "#475569",
    padding: "3px 6px",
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
    paddingTop: "3px",
  },
  price: {
    fontSize: "16px",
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
    padding: "3px 6px",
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
    padding: "3px 6px",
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
    padding: "3px 6px",
    borderRadius: "20px",
    fontSize: "12px",
    fontWeight: "700",
  },
  saleModeLabel: { color: "#2563eb", fontSize: "14px" },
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
    padding: "10px 0",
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
    fontWeight: "500",
    color: "#64748b",
    fontSize: "11px",
    fontFamily: "monospace",
    lineHeight: 1.4,
    overflowWrap: "anywhere",
    marginBottom: "4px",
  },
  cartName: {
    color: "#0f172a",
    fontSize: "18px",
    fontWeight: "700",
    lineHeight: 1.5,
    overflowWrap: "anywhere",
    marginBottom: "3px",
  },
  qtyBox: { display: "flex", alignItems: "center", gap: "4px" },
  qtyBtn: {
    width: "44px",
    height: "44px",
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
    width: "44px",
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
    padding: "10px", background: "#f8fafc", border: "1px solid #e2e8f0",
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
  input: {
    width: "100%",
    padding: "10px",
    marginBottom: "8px",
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
  pageBtn: {
    padding: "10px 12px",
    borderRadius: "8px",
    border: "1px solid #cbd5e1",
    background: "#fff",
    cursor: "pointer",
    fontWeight: "600",
    color: "#334155",
  },
  pageIndicator: { fontWeight: "600", color: "#0f172a" },
};
