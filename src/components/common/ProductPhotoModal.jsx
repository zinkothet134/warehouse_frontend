import { useEffect, useRef, useState } from "react";
import { Camera, X, RefreshCw, Trash2 } from "lucide-react";
import api from "../../libs/api";
import { useLanguage } from "../../i18n/LanguageContext";
import { getProductPhoto, validatePhotoFile, photoError } from "../../libs/productPhotos";
import "../../assets/common/ProductPhotos.css";

export default function ProductPhotoModal({ product, onClose, onChanged }) {
  const { language } = useLanguage();
  const label = (en, mm) => language === "my" ? mm : en;
  const dialog = useRef(null);
  const [savedUrl, setSavedUrl] = useState("");
  const [previewUrl, setPreviewUrl] = useState("");
  const [file, setFile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const messages = {
    size: label("Choose a photo up to 10 MB.", "ဓာတ်ပုံ 10 MB အထိသာ ရွေးပါ။"),
    format: label("Use JPEG, PNG or WebP. Convert HEIC photos to JPEG first.", "JPEG၊ PNG သို့မဟုတ် WebP ပုံ ရွေးပါ။ HEIC ပုံကို JPEG ပြောင်းပြီးမှ ထည့်ပါ။"),
    invalid: label("Invalid or unsupported photo. Choose a JPEG, PNG or WebP under 10 MB and 30 megapixels.", "ဓာတ်ပုံဖိုင် မမှန်ပါ သို့မဟုတ် ဖတ်၍မရပါ။ 10 MB နှင့် 30 megapixels အောက်ရှိ JPEG၊ PNG၊ WebP ပုံ ရွေးပါ။"),
    missing: label("Product or photo service not available.", "ကုန်ပစ္စည်း သို့မဟုတ် ဓာတ်ပုံစနစ် ရယူ၍မရပါ။"),
    permission: label("Only a business admin can manage photos.", "ဆိုင်၏ စီမံသူသာ ဓာတ်ပုံ ပြင်ဆင်နိုင်ပါသည်။"),
    connection: label("Unable to confirm the photo request. Check the connection and refresh the photo.", "ဓာတ်ပုံ လုပ်ဆောင်ချက် အတည်မပြုနိုင်ပါ။ ချိတ်ဆက်မှု စစ်ဆေးပြီး ဓာတ်ပုံ ပြန်ယူပါ။"),
  };
  useEffect(() => {
    const el = dialog.current;
    el.showModal();
    return () => { if (el.open) el.close(); };
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    getProductPhoto(api, product.id, controller.signal)
      .then(data => { if (!controller.signal.aborted) { setSavedUrl(URL.createObjectURL(data)); setError(""); } })
      .catch(err => {
        if (controller.signal.aborted) return;
        setSavedUrl("");
        setError(err.response?.status === 404 ? "" : photoError(err));
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [product.id, reload]);
  useEffect(() => () => { if (savedUrl) URL.revokeObjectURL(savedUrl); }, [savedUrl]);
  useEffect(() => () => { if (previewUrl) URL.revokeObjectURL(previewUrl); }, [previewUrl]);

  const refresh = () => { setLoading(true); setError(""); setReload(n => n + 1); };
  const selectFile = e => {
    const chosen = e.target.files?.[0];
    e.target.value = "";
    if (!chosen) return;
    const problem = validatePhotoFile(chosen);
    setNotice("");
    if (problem) { setError(problem); setFile(null); setPreviewUrl(""); return; }
    setError(""); setFile(chosen); setPreviewUrl(URL.createObjectURL(chosen));
  };
  const mutate = async (remove = false) => {
    if (busy || loading || (!remove && !file)) return;
    if (remove && !window.confirm(label("Remove this product photo only?", "ဤကုန်ပစ္စည်း၏ ဓာတ်ပုံကိုသာ ဖျက်မည်။ သေချာပါသလား။"))) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const path = `products/catalog/${product.id}/photo/`;
      if (remove) await api.delete(path);
      else {
        const form = new FormData(); form.append("image", file);
        await api.put(path, form, { timeout: 60000 });
      }
      setFile(null); setPreviewUrl(""); setNotice(remove ? "removed" : "saved");
      onChanged(); refresh();
    } catch (err) { setError(photoError(err)); }
    finally { setBusy(false); }
  };

  return <dialog ref={dialog} className="product-photo-dialog" aria-labelledby="photo-dialog-heading"
    onCancel={e => { e.preventDefault(); if (!busy) onClose(); }}>
    <div className="product-photo-heading">
      <div><h2 id="photo-dialog-heading">{label("Product photo", "ကုန်ပစ္စည်း ဓာတ်ပုံ")}</h2><p>{product.name} · P-{product.id}</p></div>
      <button type="button" disabled={busy} aria-label={label("Close", "ပိတ်ရန်")} onClick={onClose}><X size={22}/></button>
    </div>
    <div className="product-photo-preview">
      {previewUrl || savedUrl ? <img src={previewUrl || savedUrl} alt={product.name}/> :
        <div><Camera size={36}/><p>{loading ? label("Loading photo…", "ဓာတ်ပုံ ရယူနေပါသည်…") : label("No photo yet", "ဓာတ်ပုံ မထည့်ရသေးပါ")}</p></div>}
    </div>
    {previewUrl && <p className="product-photo-small">{label("Selected photo — not saved yet", "ရွေးထားသော ဓာတ်ပုံ — မသိမ်းရသေးပါ")}</p>}
    <label className="product-photo-picker">
      <Camera size={18}/>{label("Choose photo", "ဓာတ်ပုံ ရွေးရန်")}
      <input aria-label={label("Choose photo", "ဓာတ်ပုံ ရွေးရန်")} type="file" accept="image/jpeg,image/png,image/webp" disabled={busy || loading} onChange={selectFile}/>
    </label>
    <p className="product-photo-small">JPEG / PNG / WebP · {label("up to 10 MB", "10 MB အထိ")}</p>
    {error && <p className="product-photo-error" role="alert">{messages[error]}</p>}
    {notice && <p className="product-photo-success" role="status">{notice === "saved" ? label("Photo saved.", "ဓာတ်ပုံ သိမ်းပြီးပါပြီ။") : label("Photo removed.", "ဓာတ်ပုံ ဖျက်ပြီးပါပြီ။")}</p>}
    <div className="product-photo-actions">
      <button type="button" disabled={busy || loading} onClick={refresh}><RefreshCw size={16}/>{label("Refresh", "ပြန်ယူရန်")}</button>
      <button type="button" disabled={busy || loading || !savedUrl} onClick={() => mutate(true)} className="product-photo-delete"><Trash2 size={16}/>{label("Remove", "ဖျက်ရန်")}</button>
      <button type="button" className="product-photo-primary" disabled={busy || loading || !file} onClick={() => mutate()}>{busy ? label("Saving…", "သိမ်းနေပါသည်…") : label("Save photo", "ဓာတ်ပုံ သိမ်းရန်")}</button>
    </div>
  </dialog>;
}
