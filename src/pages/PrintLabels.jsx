import React, { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { QRCodeSVG } from "qrcode.react";
import {
  Search,
  Printer,
  Plus,
  Minus,
  Trash2,
  AlertTriangle,
  Package,
  X,
  Eye,
  ChevronLeft,
  ChevronRight,
  RefreshCcw,
} from "lucide-react";
import api from "../libs/api";
import { useLanguage } from "../i18n/LanguageContext";

// A4 portrait with 10 mm printer margins = 190 x 277 mm usable area.
// Standard A4: 210 x 297 mm. Each page has either 3 x 3 or 3 x 4 labels.
const MAX_COPIES_PER_VARIANT = 999;

function variantName(variant) {
  return (
    variant.product_name ||
    variant.product?.name ||
    variant.name ||
    "Unnamed product"
  );
}

function variantDetails(variant) {
  const attrs = variant.attributes;
  if (!attrs) return "";
  if (Array.isArray(attrs)) {
    return attrs
      .map((attr) => `${attr.name || ""} ${attr.value ?? ""}`.trim())
      .filter(Boolean)
      .join(" · ");
  }
  if (typeof attrs === "object") {
    return Object.entries(attrs)
      .map(([name, value]) => `${name}: ${String(value ?? "")}`)
      .join(" · ");
  }
  return String(attrs);
}

function pagesFromQueue(queue, pageSize) {
  const copies = [];
  for (const { variant, quantity } of queue) {
    for (let i = 0; i < quantity; i += 1) copies.push(variant);
  }
  const pages = [];
  for (let i = 0; i < copies.length; i += pageSize) {
    pages.push(copies.slice(i, i + pageSize));
  }
  return pages;
}

function LabelSticker({ variant, density, preview = false, guides = true }) {
  return (
    <div
      className={`ql-sticker ql-sticker--${density}${preview ? " ql-sticker--preview" : ""}${guides ? " ql-sticker--guides" : ""}`}
    >
      <div className="ql-sticker-name" lang="auto">{variantName(variant)}</div>
      {variantDetails(variant) && (
        <div className="ql-sticker-details">{variantDetails(variant)}</div>
      )}
      <div className="ql-sticker-qr" aria-label={`QR ${variant.sku}`}>
        <QRCodeSVG
          value={String(variant.sku)}
          size={160}
          level="M"
          includeMargin
          bgColor="#ffffff"
          fgColor="#000000"
        />
      </div>
      <div className="ql-sticker-sku">{variant.sku}</div>
    </div>
  );
}

function LabelSheet({ variants, density, guides, preview = false }) {
  return (
    <div
      className={`ql-sheet${preview ? " ql-sheet--preview" : ""}`}
      style={{ "--ql-rows": density === 9 ? 3 : 4 }}
    >
      {variants.map((variant, index) => (
        <LabelSticker
          key={`${variant.id}-${index}`}
          variant={variant}
          density={density}
          preview={preview}
          guides={guides}
        />
      ))}
    </div>
  );
}

function QuantityControl({ quantity, onChange, name }) {
  const [draft, setDraft] = useState(String(quantity));
  useEffect(() => setDraft(String(quantity)), [quantity]);

  const commit = () => {
    const parsed = Number.parseInt(draft, 10);
    if (!Number.isFinite(parsed) || parsed < 1) {
      setDraft(String(quantity));
      return;
    }
    const next = Math.min(MAX_COPIES_PER_VARIANT, parsed);
    onChange(next);
    setDraft(String(next));
  };

  return (
    <div className="ql-qty">
      <button type="button" onClick={() => onChange(quantity - 1)} aria-label={`Remove one label for ${name}`}><Minus size={13}/></button>
      <input type="number" min="1" max={MAX_COPIES_PER_VARIANT}
        value={draft} onChange={(e) => setDraft(e.target.value)} onBlur={commit}
        onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
        aria-label={`Copies for ${name}`}/>
      <button type="button" onClick={() => onChange(quantity + 1)} aria-label={`Add one label for ${name}`}><Plus size={13}/></button>
    </div>
  );
}

export default function PrintLabels() {
  const { language } = useLanguage();
  const my = language === "my";
  const label = (en, mm) => (my ? mm : en);

  const [variants, setVariants] = useState([]);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState("");
  const [search, setSearch] = useState("");
  const [activeSearch, setActiveSearch] = useState("");
  const [sort, setSort] = useState("name-asc");
  const [nextUrl, setNextUrl] = useState(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  const [printQueue, setPrintQueue] = useState([]);
  const [clearConfirmOpen, setClearConfirmOpen] = useState(false);
  const [labelsPerPage, setLabelsPerPage] = useState(12);
  const [showGuides, setShowGuides] = useState(true);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewPage, setPreviewPage] = useState(0);
  const [printNode, setPrintNode] = useState(null);

  // Print independently of the app shell/sidebar, which may contain transforms
  // or scroll containers that otherwise affect browser pagination.
  useEffect(() => {
    const node = document.createElement("div");
    node.id = "qr-label-print-root";
    document.body.appendChild(node);
    setPrintNode(node);
    return () => node.remove();
  }, []);

  useEffect(() => {
    let live = true;
    async function load() {
      setLoading(true);
      setFetchError("");
      try {
        const response = await api.get(
          `products/variants/?search=${encodeURIComponent(activeSearch)}`,
        );
        const data = response.data;
        if (!live) return;
        setVariants(Array.isArray(data) ? data : data.results || []);
        setNextUrl(Array.isArray(data) ? null : data.next || null);
      } catch (error) {
        if (!live) return;
        console.error("Could not load variants", error);
        setFetchError(label("Unable to load products.", "ကုန်ပစ္စည်းများ မဖွင့်နိုင်ပါ။"));
        setVariants([]);
        setNextUrl(null);
      } finally {
        if (live) setLoading(false);
      }
    }
    load();
    return () => {
      live = false;
    };
    // A change to language should not refetch products.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSearch, reloadKey]);

  const loadMore = async () => {
    if (!nextUrl || loadingMore) return;
    setLoadingMore(true);
    try {
      // Use only the pagination query from the API response. This keeps the
      // request on the configured tenant API instead of following arbitrary URLs.
      const parsed = new URL(nextUrl, window.location.origin);
      const response = await api.get(`products/variants/${parsed.search}`);
      const data = response.data;
      const additional = Array.isArray(data) ? data : data.results || [];
      setVariants((prev) => {
        const ids = new Set(prev.map((v) => v.id));
        return [...prev, ...additional.filter((v) => !ids.has(v.id))];
      });
      setNextUrl(Array.isArray(data) ? null : data.next || null);
    } catch (error) {
      console.error("Could not load more variants", error);
      setFetchError(label("Unable to load more products.", "နောက်ထပ်ကုန်ပစ္စည်းများ မဖွင့်နိုင်ပါ။"));
    } finally {
      setLoadingMore(false);
    }
  };

  const displayedVariants = useMemo(() => {
    const result = [...variants];
    const byName = sort.startsWith("name");
    const reverse = sort.endsWith("desc");
    result.sort((a, b) => {
      const left = byName ? variantName(a) : String(a.sku || "");
      const right = byName ? variantName(b) : String(b.sku || "");
      return (reverse ? -1 : 1) * left.localeCompare(right, undefined, {
        numeric: true,
        sensitivity: "base",
      });
    });
    return result;
  }, [variants, sort]);

  const totalLabels = printQueue.reduce((sum, item) => sum + item.quantity, 0);
  const pages = useMemo(() => pagesFromQueue(printQueue, labelsPerPage), [printQueue, labelsPerPage]);

  const addToQueue = (variant) => {
    if (!variant.sku) return;
    setPrintQueue((prev) => {
      const found = prev.find((item) => item.variant.id === variant.id);
      if (!found) return [...prev, { variant, quantity: 1 }];
      return prev.map((item) =>
        item.variant.id === variant.id
          ? { ...item, quantity: Math.min(MAX_COPIES_PER_VARIANT, item.quantity + 1) }
          : item,
      );
    });
  };

  const updateQuantity = (id, quantity) => {
    const count = Math.min(MAX_COPIES_PER_VARIANT, Math.max(0, Number.parseInt(quantity, 10) || 0));
    setPrintQueue((prev) =>
      prev
        .map((item) => item.variant.id === id ? { ...item, quantity: count } : item)
        .filter((item) => item.quantity > 0),
    );
  };

  // Use an in-app confirmation instead of the browser's native confirm dialog.
  const requestClearQueue = () => {
    if (totalLabels > 0) setClearConfirmOpen(true);
  };

  const confirmClearQueue = () => {
    setPrintQueue([]);
    setPreviewOpen(false);
    setPreviewPage(0);
    setClearConfirmOpen(false);
  };

  // ESC closes the dialog without deleting anything.
  useEffect(() => {
    if (!clearConfirmOpen) return undefined;
    const onKeyDown = (event) => {
      if (event.key === "Escape") setClearConfirmOpen(false);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [clearConfirmOpen]);

  const handlePrint = () => {
    if (!pages.length || !printNode) return;
    window.print();
  };

  const selectedPreviewPage = Math.min(previewPage, Math.max(0, pages.length - 1));

  return (
    <>
      <style>{`
        .ql-app { display:grid; grid-template-columns:minmax(0,1.55fr) minmax(320px,.95fr); gap:24px; padding:24px; min-height:100vh; background:#f3f6fa; color:#0f172a; box-sizing:border-box; font-family:system-ui,-apple-system,"Noto Sans Myanmar","Myanmar Text",sans-serif; }
        .ql-app * { box-sizing:border-box; }
        .ql-left { min-width:0; }
        .ql-header h1 { margin:0; font-size:27px; font-weight:800; letter-spacing:-.4px; }
        .ql-subtitle { color:#64748b; font-size:14px; margin:4px 0 20px; }
        .ql-toolbar { display:flex; gap:10px; flex-wrap:wrap; margin-bottom:18px; }
        .ql-search { display:flex; align-items:center; gap:10px; flex:1 1 300px; background:#fff; border:1px solid #d5dfea; border-radius:12px; padding:5px 5px 5px 13px; }
        .ql-search input { flex:1; min-width:0; border:0; outline:0; background:transparent; padding:10px 0; color:#0f172a; font-size:14px; }
        .ql-input,.ql-select { min-width:0; border:1px solid #d5dfea; border-radius:9px; background:#fff; color:#0f172a; padding:10px; font:inherit; font-size:13px; }
        .ql-button { border:0; background:#2563eb; color:#fff; font-size:13px; font-weight:700; border-radius:9px; padding:11px 14px; cursor:pointer; display:inline-flex; justify-content:center; align-items:center; gap:7px; }
        .ql-button:disabled { opacity:.5; cursor:not-allowed; }
        .ql-button--soft { background:#eff5ff; color:#245fe5; }
        .ql-button--outline { background:#fff; color:#334155; border:1px solid #d5dfea; }
        .ql-button--dark { background:#101a30; }
        .ql-button--danger { background:#fff1f2; color:#dc2626; }
        .ql-products { display:grid; grid-template-columns:repeat(auto-fill,minmax(240px,1fr)); gap:14px; }
        .ql-product { display:flex; flex-direction:column; gap:9px; min-height:150px; background:#fff; border:1px solid #e0e7f0; border-radius:14px; padding:17px; }
        .ql-product-name { font-size:15px; font-weight:700; line-height:1.4; overflow-wrap:anywhere; }
        .ql-muted { font-size:12px; color:#718198; }
        .ql-attrs { color:#52657f; font-size:12px; line-height:1.35; overflow-wrap:anywhere; }
        .ql-product-foot { display:flex; justify-content:space-between; align-items:center; gap:8px; margin-top:auto; }
        .ql-chip { font-size:12px; color:#175cd3; background:#ecf4ff; padding:5px 8px; border-radius:20px; font-weight:650; }
        .ql-empty { border:1px dashed #c9d5e5; background:#fff; color:#64748b; padding:44px 20px; border-radius:14px; text-align:center; }
        .ql-right { background:#fff; border:1px solid #e3eaf3; border-radius:18px; padding:22px; min-width:0; display:flex; flex-direction:column; max-height:calc(100vh - 48px); position:sticky; top:24px; }
        .ql-queue-head { display:flex; align-items:center; justify-content:space-between; gap:10px; border-bottom:1px solid #e9eef5; padding-bottom:14px; }
        .ql-queue-head h2 { margin:0; font-size:19px; }
        .ql-counter { padding:2px 8px; background:#2563eb; color:#fff; border-radius:20px; font-size:12px; }
        .ql-queue-list { flex:1; overflow-y:auto; min-height:115px; margin:12px 0; }
        .ql-queue-row { display:flex; gap:10px; align-items:center; border:1px solid #e5ebf3; background:#f8fafc; padding:11px; margin-bottom:9px; border-radius:10px; }
        .ql-queue-title { min-width:0; flex:1; font-size:13px; font-weight:700; overflow-wrap:anywhere; }
        .ql-qty { display:flex; align-items:center; gap:4px; background:#fff; border:1px solid #dae3ee; border-radius:8px; }
        .ql-qty button { width:26px; height:30px; display:grid; place-items:center; padding:0; border:0; background:transparent; cursor:pointer; }
        .ql-qty input { width:42px; text-align:center; border:0; font-size:13px; color:#15233b; background:transparent; padding:5px 0; -moz-appearance:textfield; }
        .ql-qty input::-webkit-outer-spin-button,.ql-qty input::-webkit-inner-spin-button { -webkit-appearance:none; margin:0; }
        .ql-remove { background:transparent; color:#dc2626; border:0; cursor:pointer; padding:5px; }
        .ql-config { padding:14px 0; border-top:1px solid #e9eef5; display:grid; gap:12px; }
        .ql-config label { color:#4a5d76; font-size:12px; font-weight:700; }
        .ql-config-row { display:flex; align-items:end; gap:12px; }
        .ql-config-row > div { flex:1; display:grid; gap:6px; }
        .ql-checkbox { display:flex; align-items:center; gap:8px; font-size:13px; }
        .ql-actions { display:grid; grid-template-columns:1fr 1fr; gap:9px; }
        .ql-hint { font-size:12px; color:#718198; line-height:1.5; margin:0; }
        .ql-error { color:#b42318; background:#fff1f1; padding:10px; border-radius:8px; font-size:13px; }
        .ql-confirm-overlay { position:fixed; inset:0; background:rgba(15,23,42,.56); backdrop-filter:blur(3px); display:flex; align-items:center; justify-content:center; padding:20px; z-index:100001; }
        .ql-confirm-dialog { width:min(430px,100%); background:#fff; border-radius:18px; border:1px solid #e2e8f0; box-shadow:0 24px 70px rgba(15,23,42,.26); padding:25px; }
        .ql-confirm-icon { width:46px; height:46px; border-radius:14px; display:grid; place-items:center; background:#fff1f2; color:#dc2626; margin-bottom:16px; }
        .ql-confirm-title { color:#101b30; font-size:19px; font-weight:800; line-height:1.4; margin:0 0 10px; }
        .ql-confirm-description { color:#64748b; font-size:14px; line-height:1.65; margin:0 0 20px; }
        .ql-confirm-actions { display:flex; justify-content:flex-end; gap:10px; flex-wrap:wrap; }
        .ql-button--danger-solid { background:#dc2626; color:white; }
        .ql-button--danger-solid:hover { background:#b91c1c; }
        .ql-modal-overlay { position:fixed; inset:0; background:rgba(15,23,42,.72); display:flex; align-items:center; justify-content:center; padding:24px; z-index:99999; }
        .ql-modal { background:white; border-radius:16px; width:min(640px,100%); max-height:95vh; overflow:auto; padding:18px; }
        .ql-modal-head { display:flex; align-items:center; justify-content:space-between; gap:8px; padding-bottom:12px; }
        .ql-modal-head h3 { margin:0; font-size:17px; }
        .ql-preview-paper { background:white; width:min(410px,100%); aspect-ratio:190 / 277; margin:6px auto; padding:10px; border:1px solid #cbd5e1; box-shadow:0 4px 22px rgba(0,0,0,.1); }
        .ql-preview-controls { display:flex; align-items:center; justify-content:center; gap:14px; padding:12px; }
        .ql-sheet { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); grid-template-rows:repeat(var(--ql-rows),minmax(0,1fr)); gap:4mm; width:190mm; height:277mm; box-sizing:border-box; }
        .ql-sheet--preview { width:100%; height:100%; gap:6px; }
        .ql-sticker { display:flex; flex-direction:column; align-items:center; justify-content:center; min-width:0; min-height:0; overflow:hidden; padding:2mm 1.2mm; color:#000; background:#fff; text-align:center; border:1px solid transparent; font-family:Arial,"Noto Sans Myanmar","Myanmar Text",sans-serif; }
        .ql-sticker--guides { border-color:#aaa; border-style:dashed; }
        .ql-sticker-name { font-weight:700; font-size:10pt; line-height:1.2; max-width:100%; max-height:2.4em; overflow:hidden; overflow-wrap:anywhere; }
        .ql-sticker-details { font-size:7.5pt; line-height:1.2; color:#333; max-width:100%; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
        .ql-sticker-qr { line-height:0; padding:1mm; max-width:100%; }
        .ql-sticker-qr svg { width:34mm; height:34mm; max-width:100%; display:block; }
        .ql-sticker-sku { font-size:9pt; font-weight:700; font-family:Arial,monospace; max-width:100%; line-height:1.25; overflow-wrap:anywhere; }
        .ql-sticker--12 .ql-sticker-qr svg { width:29mm; height:29mm; }
        .ql-sticker--preview { padding:2px; }
        .ql-sticker--preview .ql-sticker-name { font-size:8px; line-height:1.15; }
        .ql-sticker--preview .ql-sticker-details { font-size:6px; }
        .ql-sticker--preview .ql-sticker-qr { padding:1px; }
        .ql-sticker--preview .ql-sticker-qr svg { width:35px; height:35px; }
        .ql-sticker--preview .ql-sticker-sku { font-size:7px; }
        @media(max-width:1000px) { .ql-app { grid-template-columns:1fr; } .ql-right { position:static; max-height:none; } .ql-queue-list { max-height:330px; } }
        @media(max-width:650px) { .ql-app { padding:14px; } .ql-products { grid-template-columns:1fr; } .ql-actions { grid-template-columns:1fr; } .ql-config-row { flex-direction:column; align-items:stretch; } .ql-modal-overlay { padding:10px; } }
        @media screen { #qr-label-print-root { display:none !important; } }
        @page { size:A4 portrait; margin:10mm; }
        @media print {
          html, body { margin:0 !important; padding:0 !important; background:#fff !important; }
          body > *:not(#qr-label-print-root) { display:none !important; }
          #qr-label-print-root { display:block !important; position:static !important; background:white !important; width:190mm !important; padding:0 !important; margin:0 !important; }
          #qr-label-print-root .ql-sheet { width:190mm !important; height:277mm !important; margin:0 !important; page-break-after:always; break-after:page; }
          #qr-label-print-root .ql-sheet:last-child { page-break-after:auto; break-after:auto; }
          #qr-label-print-root .ql-sticker { -webkit-print-color-adjust:exact; print-color-adjust:exact; }
        }
      `}</style>

      <div className="ql-app">
        <section className="ql-left">
          <div className="ql-header">
            <h1>{label("Print QR Labels", "QR အညွှန်းများ ပုံနှိပ်ရန်")}</h1>
            <p className="ql-subtitle">{label("Search products, add label copies, and print A4 sticker sheets.", "ကုန်ပစ္စည်းများ ရှာပြီး အညွှန်းအရေအတွက် သတ်မှတ်ကာ A4 ပေါ်တွင် ပုံနှိပ်ရန်။")}</p>
          </div>
          <div className="ql-toolbar">
            <form className="ql-search" onSubmit={(event) => { event.preventDefault(); setActiveSearch(search.trim()); }}>
              <Search size={18} color="#64748b" />
              <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={label("Search product name, SKU, color, size...", "အမည်၊ SKU၊ အရောင်၊ ဆိုဒ်ဖြင့် ရှာရန်...")} aria-label="Search products" />
              <button type="submit" className="ql-button ql-button--soft">{label("Search", "ရှာရန်")}</button>
            </form>
            <select className="ql-select" value={sort} onChange={(event) => setSort(event.target.value)} aria-label="Sort products">
              <option value="name-asc">{label("Name A–Z", "အမည် A–Z")}</option>
              <option value="name-desc">{label("Name Z–A", "အမည် Z–A")}</option>
              <option value="sku-asc">SKU A–Z</option>
              <option value="sku-desc">SKU Z–A</option>
            </select>
          </div>
          {fetchError && <div className="ql-error" role="alert">{fetchError} <button className="ql-button ql-button--outline" type="button" onClick={() => setReloadKey((n) => n + 1)}><RefreshCcw size={14} />{label("Retry", "ပြန်ကြိုးစားရန်")}</button></div>}
          {loading ? <div className="ql-empty">{label("Loading products...", "ကုန်ပစ္စည်းများ ဖွင့်နေပါသည်...")}</div> : displayedVariants.length === 0 ? <div className="ql-empty">{label("No products found.", "ကုန်ပစ္စည်းမတွေ့ပါ။")}</div> : (
            <div className="ql-products">
              {displayedVariants.map((variant) => {
                const queued = printQueue.find((entry) => entry.variant.id === variant.id)?.quantity || 0;
                return <article key={variant.id} className="ql-product">
                  <div className="ql-product-name">{variantName(variant)}</div>
                  <div className="ql-muted">{variant.sku || label("Missing SKU", "SKU မရှိပါ")}</div>
                  <div className="ql-attrs">{variantDetails(variant)}</div>
                  <div className="ql-product-foot">
                    <span className="ql-chip">{queued ? `${queued} ${label("queued", "ထည့်ပြီး")}` : label("Not queued", "မရွေးရသေး")}</span>
                    <button className="ql-button ql-button--dark" type="button" onClick={() => addToQueue(variant)} disabled={!variant.sku}><Plus size={15}/>{label("Add", "ထည့်ရန်")}</button>
                  </div>
                </article>;
              })}
            </div>
          )}
          {nextUrl && <div style={{textAlign:"center", padding:"16px"}}><button className="ql-button ql-button--outline" disabled={loadingMore} onClick={loadMore}>{loadingMore ? label("Loading...", "ဖွင့်နေသည်...") : label("Load more products", "နောက်ထပ်ကုန်ပစ္စည်းများ")}</button></div>}
        </section>

        <aside className="ql-right">
          <div className="ql-queue-head">
            <h2>{label("Print Queue", "ပုံနှိပ်မည့်စာရင်း")} <span className="ql-counter">{totalLabels}</span></h2>
            {printQueue.length > 0 && <button className="ql-button ql-button--danger" type="button" onClick={requestClearQueue}><Trash2 size={14}/>{label("Clear", "ရှင်းရန်")}</button>}
          </div>
          <div className="ql-queue-list">
            {printQueue.length === 0 ? <div className="ql-empty"><Package size={28} style={{marginBottom:12}}/><div>{label("Choose products on the left to build your label sheet.", "အညွှန်းပုံနှိပ်ရန် ဘယ်ဘက်မှ ကုန်ပစ္စည်းရွေးပါ။")}</div></div> : printQueue.map(({variant,quantity}) => <div className="ql-queue-row" key={variant.id}>
              <div className="ql-queue-title">{variantName(variant)}<div className="ql-muted" style={{marginTop:5}}>{variant.sku}</div></div>
              <QuantityControl quantity={quantity} name={variantName(variant)} onChange={(next) => updateQuantity(variant.id, next)}/>

              <button className="ql-remove" onClick={() => updateQuantity(variant.id, 0)} aria-label={`Remove ${variantName(variant)}`}><X size={17}/></button>
            </div>)}
          </div>
          <div className="ql-config">
            <div className="ql-config-row">
              <div>
                <label htmlFor="ql-density">{label("A4 layout", "A4 အညွှန်းအစီအစဉ်")}</label>
                <select id="ql-density" className="ql-select" value={labelsPerPage} onChange={(e) => { setLabelsPerPage(Number(e.target.value)); setPreviewPage(0); }}>
                  <option value="9">9 {label("labels / page (3 × 3)", "ခု / စာမျက်နှာ (3 × 3)")}</option>
                  <option value="12">12 {label("labels / page (3 × 4)", "ခု / စာမျက်နှာ (3 × 4)")}</option>
                </select>
              </div>
              <div>
                <label>{label("Paper", "စာရွက်")}</label>
                <div className="ql-input">A4 · 210 × 297 mm</div>
              </div>
            </div>
            <label className="ql-checkbox"><input type="checkbox" checked={showGuides} onChange={(event) => setShowGuides(event.target.checked)} /> {label("Show cut guides", "ဖြတ်ရန်မျဉ်းပြရန်")}</label>
            <div style={{fontSize:13,fontWeight:700,color:"#334155"}}>{totalLabels} {label("labels", "အညွှန်း")} · {pages.length} {label("A4 pages", "A4 စာမျက်နှာ")}</div>
            <div className="ql-actions">
              <button className="ql-button ql-button--outline" disabled={!totalLabels} onClick={() => {setPreviewPage(0);setPreviewOpen(true);}}><Eye size={17}/>{label("Preview", "အစမ်းကြည့်ရန်")}</button>
              <button className="ql-button" disabled={!totalLabels || !printNode} onClick={handlePrint}><Printer size={17}/>{label("Print Labels", "အညွှန်းပုံနှိပ်ရန်")}</button>
            </div>
            <p className="ql-hint">{label("Printer: A4 portrait, 100% scale, headers/footers off. Match the paper size in the printer driver. For pre-cut label sheets, verify actual label dimensions first.", "A4 Portrait၊ Scale 100%၊ Headers/Footers ပိတ်ထားပါ။ ကြိုတင်ဖြတ်ထားသော Sticker စာရွက်အတွက် အရွယ်အစားကို အရင်တိုင်းစစ်ပါ။")}</p>
          </div>
        </aside>
      </div>

      {clearConfirmOpen && (
        <div
          className="ql-confirm-overlay"
          onClick={() => setClearConfirmOpen(false)}
          role="presentation"
        >
          <div
            className="ql-confirm-dialog"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="ql-clear-title"
            aria-describedby="ql-clear-description"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="ql-confirm-icon"><AlertTriangle size={24} aria-hidden="true" /></div>
            <h3 className="ql-confirm-title" id="ql-clear-title">
              {label("Clear print queue?", "ပုံနှိပ်မည့်စာရင်းကို ရှင်းမလား။")}
            </h3>
            <p className="ql-confirm-description" id="ql-clear-description">
              {my
                ? `ရွေးထားသော အညွှန်း ${totalLabels} ခုကို စာရင်းမှ ဖယ်ရှားပါမည်။ ဖျက်ပြီးနောက် ပြန်ယူ၍မရပါ။`
                : `This will remove all ${totalLabels} selected labels from your print queue. This action cannot be undone.`}
            </p>
            <div className="ql-confirm-actions">
              <button
                type="button"
                className="ql-button ql-button--outline"
                autoFocus
                onClick={() => setClearConfirmOpen(false)}
              >
                {label("Cancel", "မရှင်းတော့ပါ")}
              </button>
              <button
                type="button"
                className="ql-button ql-button--danger-solid"
                onClick={confirmClearQueue}
              >
                <Trash2 size={15} aria-hidden="true" />
                {label("Clear All", "အားလုံးရှင်းရန်")}
              </button>
            </div>
          </div>
        </div>
      )}

      {previewOpen && (
        <div className="ql-modal-overlay" onClick={() => setPreviewOpen(false)} role="presentation">
          <div className="ql-modal" role="dialog" aria-modal="true" aria-label="A4 label preview" onClick={(e) => e.stopPropagation()}>
            <div className="ql-modal-head">
              <h3>{label("A4 Print Preview", "A4 ပုံနှိပ်မည့်ပုံစံ")}</h3>
              <button className="ql-button ql-button--outline" onClick={() => setPreviewOpen(false)} aria-label="Close preview"><X size={17}/></button>
            </div>
            <div className="ql-preview-paper"><LabelSheet variants={pages[selectedPreviewPage] || []} density={labelsPerPage} guides={showGuides} preview /></div>
            <div className="ql-preview-controls">
              <button className="ql-button ql-button--outline" disabled={selectedPreviewPage === 0} onClick={() => setPreviewPage((n) => Math.max(0,n - 1))}><ChevronLeft size={16}/></button>
              <span>{label("Page", "စာမျက်နှာ")} {selectedPreviewPage + 1} / {pages.length}</span>
              <button className="ql-button ql-button--outline" disabled={selectedPreviewPage >= pages.length - 1} onClick={() => setPreviewPage((n) => Math.min(pages.length - 1,n + 1))}><ChevronRight size={16}/></button>
            </div>
            <div style={{display:"flex",justifyContent:"flex-end",gap:10}}>
              <button className="ql-button ql-button--outline" onClick={() => setPreviewOpen(false)}>{label("Close", "ပိတ်ရန်")}</button>
              <button className="ql-button" onClick={handlePrint}><Printer size={17}/>{label("Print", "ပုံနှိပ်ရန်")}</button>
            </div>
          </div>
        </div>
      )}

      {printNode && createPortal(
        <>
          {pages.map((page, index) => (
            <LabelSheet key={index} variants={page} density={labelsPerPage} guides={showGuides} />
          ))}
        </>,
        printNode,
      )}
    </>
  );
}
