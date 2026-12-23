import { useEffect, useState } from "react";
import api from "./api";
import { getThumbnails, normalizePhotoIds } from "./productPhotos";

// One optional read per visible catalog page, with no persistent browser cache.
export function useProductThumbnails(ids, enabled = true, revision = 0) {
  const idKey = enabled ? normalizePhotoIds(ids).join(",") : "";
  const key = idKey ? idKey + ":" + revision : "";
  const [result, setResult] = useState({ key: "", photos: {} });
  useEffect(() => {
    if (!idKey) return;
    const controller = new AbortController();
    getThumbnails(api, idKey.split(","), controller.signal)
      .then(photos => { if (!controller.signal.aborted) setResult({key, photos}); })
      .catch(() => { if (!controller.signal.aborted) setResult({key, photos: {}}); });
    return () => controller.abort();
  }, [idKey, key]);
  return key && result.key === key ? result.photos : {};
}
