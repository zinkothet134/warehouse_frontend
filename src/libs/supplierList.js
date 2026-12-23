// These functions deliberately return stable translation keys, not raw server
// errors, so changing languages while an error is shown works immediately.
export function supplierLoadHint(error, online = typeof navigator === "undefined" || navigator.onLine !== false) {
  const status = error?.response?.status;
  if (!online) return "No internet connection. Check Wi-Fi or mobile data, then retry loading.";
  if (status === 408 || ["ECONNABORTED", "ETIMEDOUT"].includes(error?.code)) {
    return "The request timed out. Wait a moment, then retry loading.";
  }
  if (status === 401) return "Your session may have expired. Sign in again if needed.";
  if (status === 403) return "You do not have permission to view suppliers. Contact your administrator.";
  if (status === 429) return "Too many requests. Wait a moment, then retry loading.";
  if (status >= 500 && status <= 599) return "The server is temporarily unavailable. Wait a moment, then retry loading.";
  if (!error?.response && (error?.request || error?.code === "ERR_NETWORK")) {
    return "Check your internet connection. If it is working, wait a moment and retry loading.";
  }
  return "Please retry loading. Contact your administrator if the problem continues.";
}

export function supplierPageData(data) {
  const rows = Array.isArray(data) ? data : data?.results;
  if (!Array.isArray(rows)) throw new Error("Invalid supplier list");
  const total = data.count ?? rows.length;
  if (!Number.isSafeInteger(total) || total < rows.length) throw new Error("Invalid supplier count");
  return { rows, total, next: Boolean(data.next), previous: Boolean(data.previous) };
}

export const supplierDisplayCount = (count, loading, error) => loading || error ? "—" : count;
