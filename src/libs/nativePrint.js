import api from "./api";

// Local HTTP testing and explicit production HTTPS opt-in are separate.
export const NATIVE_PRINT_PILOT = import.meta.env.DEV && import.meta.env.VITE_CHUE_NATIVE_PRINT_PILOT === "1";
const PRODUCTION_PRINT = import.meta.env.PROD && import.meta.env.VITE_CHUE_NATIVE_PRINT_PRODUCTION === "1";
const PRODUCTION_ORIGINS = new Set(["https://chuefamily.online", "https://www.chuefamily.online"]);
export function nativePrintMode() {
  if (NATIVE_PRINT_PILOT) return "local";
  if (PRODUCTION_PRINT && typeof window !== "undefined" && PRODUCTION_ORIGINS.has(window.location.origin) && typeof window.ReactNativeWebView?.postMessage === "function") return "production";
  return null;
}
const failure = (message, status = "FAILED") => ({status, message});
function uuid() {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  // getRandomValues is also available on normal LAN HTTP origins.
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 15) | 64;
  b[8] = (b[8] & 63) | 128;
  const h = Array.from(b, x => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0,8)}-${h.slice(8,12)}-${h.slice(12,16)}-${h.slice(16,20)}-${h.slice(20)}`;
}
let active = false;
export const VOUCHER_KINDS = ["customer-return", "exchange", "warehouse-dispatch", "customer-dispatch", "supplier-receipt"];
export function printNativeReceipt(orderId, language, includeCustomerBalance = false) {
  return printDocument(orderId, language, null, includeCustomerBalance === true);
}
export function printNativeVoucher(kind, recordId, language) {
  if (!VOUCHER_KINDS.includes(kind)) return Promise.resolve(failure("Unsupported voucher type."));
  return printDocument(recordId, language, kind);
}
async function printDocument(orderId, language, kind, includeCustomerBalance = false) {
  if (!nativePrintMode() || window.__CHUE_NATIVE_PRINT_V1__ !== true || typeof window.ReactNativeWebView?.postMessage !== "function") {
    return failure("Open or update the CHUE iPad app and reload. No native print was requested. No cloud job was created.");
  }
  if (kind && window.__CHUE_NATIVE_VOUCHER_V1__ !== true) return failure("Reload the updated CHUE app. No voucher was sent.");
  if (active) return failure("A native request is already in progress.", "BUSY");
  orderId = Number(orderId);
  if (!Number.isSafeInteger(orderId) || orderId < 1 || !["en", "my"].includes(language)) return failure("Invalid order or language.");
  active = true;
  try {
    const requestId = uuid();
    let response;
    try {
      response = await api.post(kind ? `sales/vouchers/${kind}/${orderId}/native-print/` : `sales/orders/${orderId}/native-receipt/`, {request_id: requestId, language, ...(!kind ? {include_customer_balance: includeCustomerBalance} : {})}, {timeout: 45000});
    } catch (error) {
      return failure(`Receipt rendering failed${error.response?.status ? ` (HTTP ${error.response.status})` : ""}. No native print was requested.`);
    }
    const p = response.data;
    if (!p || p.request_id !== requestId || (kind ? p.voucher_kind !== kind || p.record_id !== orderId || p.language !== language : p.order_id !== orderId) || p.width !== 384 || p.format !== "escpos-base64" || typeof p.data !== "string" || !p.data || p.data.length > 1_300_000) return failure("Unexpected receipt API response. No print was requested.");
    return await new Promise(resolve => {
      let timer;
      let settled = false;
      const finish = result => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        window.removeEventListener("CHUE_PRINT_RESULT", onResult);
        resolve(result);
      };
      const onResult = event => {
        const r = event.detail;
        if (r?.type !== "PRINT_RESULT" || r.requestId !== requestId || !["SENT", "FAILED", "UNKNOWN", "BUSY"].includes(r.status)) return;
        finish({status: r.status, message: typeof r.message === "string" ? r.message : "Check physical receipt."});
      };
      window.addEventListener("CHUE_PRINT_RESULT", onResult);
      timer = setTimeout(() => finish(failure("No native reply. Check any open confirmation and the physical receipt. Do not automatically retry.", "UNKNOWN")), 90000);
      try {
        window.ReactNativeWebView.postMessage(JSON.stringify({...(kind ? {type:"NATIVE_VOUCHER_V1", voucherKind:kind, recordId:orderId} : {type:"NATIVE_RECEIPT_V1", orderId}), requestId, language, format:p.format, width:p.width, data:p.data}));
      } catch {
        finish(failure("Could not confirm delivery to native bridge. Check printer before retrying.", "UNKNOWN"));
      }
    });
  } catch {
    return failure("Could not prepare native print. Check printer before retrying.", "UNKNOWN");
  } finally { active = false; }
}
