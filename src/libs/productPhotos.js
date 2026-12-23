export const MAX_PHOTO_UPLOAD = 10 * 1024 * 1024;
export function normalizePhotoIds(ids) {
  return [...new Set(ids.map(String).filter(id => /^[1-9][0-9]{0,17}$/.test(id)))].sort().slice(0, 100);
}
export function validatePhotoFile(file) {
  if (!file || file.size === 0) return "invalid";
  if (file.size > MAX_PHOTO_UPLOAD) return "size";
  if (file.type && !["image/jpeg", "image/png", "image/webp"].includes(file.type)) return "format";
  return "";
}
export async function getThumbnails(api, ids, signal) {
  const requested = normalizePhotoIds(ids);
  if (!requested.length) return {};
  const {data} = await api.get("products/photos/thumbnails/", {
    params: { ids: requested.join(",") }, signal, timeout: 15000,
  });
  const result = {};
  if (!Array.isArray(data?.photos)) throw new Error("Invalid photo response");
  for (const row of data.photos) {
    const id = String(row.product_id);
    if (requested.includes(id) && typeof row.jpeg === "string" &&
      row.jpeg.length <= 60000 && /^\/9j\/[A-Za-z0-9+/=]+$/.test(row.jpeg)) {
      result[id] = "data:image/jpeg;base64," + row.jpeg;
    }
  }
  return result;
}
export async function getProductPhoto(api, id, signal) {
  const {data} = await api.get(`products/catalog/${encodeURIComponent(id)}/photo/`, {
    responseType: "blob", signal, timeout: 15000,
  });
  if (data?.type !== "image/jpeg" || !data.size || data.size > 300000) throw new Error("Invalid photo response");
  return data;
}
export function photoError(error) {
  const status = error?.response?.status;
  if (status === 400 || status === 413 || status === 415) return "invalid";
  if (status === 401 || status === 403) return "permission";
  if (status === 404) return "missing";
  return "connection";
}
