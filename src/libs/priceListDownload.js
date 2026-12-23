const XLSX_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

// The new backend endpoint is admin-only and returns an XLSX file for the
// current tenant. Do not attempt to save a JSON/HTML gateway response.
export async function requestPriceList(api, language) {
  const { data } = await api.get("products/price-list/export/", {
    params: { lang: language === "my" ? "my" : "en" },
    responseType: "blob",
    timeout: 60000,
  });
  if (!data || typeof data.slice !== "function" || data.size < 4 ||
    (data.type && data.type !== XLSX_TYPE && data.type !== "application/octet-stream")) {
    throw new Error("Invalid price workbook");
  }
  const signature = new Uint8Array(await data.slice(0, 4).arrayBuffer());
  if (signature.join(",") !== "80,75,3,4") throw new Error("Invalid price workbook");
  return data;
}

export function priceListFilename(date = new Date()) {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `chue-price-list-${date.getFullYear()}-${month}-${day}.xlsx`;
}

export function priceListError(error) {
  const status = error?.response?.status;
  if (status === 401 || status === 403) return "permission";
  if (status === 404) return "unavailable";
  if (status === 408 || status >= 500 || ["ERR_NETWORK", "ECONNABORTED", "ETIMEDOUT"].includes(error?.code)) return "connection";
  return "failed";
}

export function savePriceList(data) {
  const url = URL.createObjectURL(data);
  const link = document.createElement("a");
  link.href = url;
  link.download = priceListFilename();
  document.body.appendChild(link);
  try {
    link.click();
  } finally {
    link.remove();
    // Allow iPad Safari time to start the file download.
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
}
