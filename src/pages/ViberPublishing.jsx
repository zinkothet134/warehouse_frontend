import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { jwtDecode } from "jwt-decode";
import { MessageCircle, CheckCircle, RefreshCw, Send, ImagePlus, Search, AlertTriangle } from "lucide-react";
import api from "../libs/api";
import { fetchAllRows } from "../libs/catalogPagination.js";
import { useLanguage } from "../i18n/LanguageContext";
import "../assets/common/ViberPublishing.css";
import { getProductPhoto, validatePhotoFile } from "../libs/productPhotos";

function sessionUser() {
  try { return jwtDecode(localStorage.getItem("access") || ""); } catch { return null; }
}
function describe(error, fallback) {
  const data = error.response?.data;
  if (typeof data?.detail === "string") return data.detail;
  if (Array.isArray(data)) return data.join(" ");
  if (data && typeof data === "object") return Object.values(data).flat().filter(x => typeof x === "string").join(" ") || fallback;
  return fallback;
}
function readPending(key) {
  try { return localStorage.getItem(key) || ""; } catch { return ""; }
}
function setStoredPending(key, id) {
  try { if (id) localStorage.setItem(key, id); else localStorage.removeItem(key); } catch { /* In-memory guard still works. */ }
}
const formatMoney = value => Number(value).toLocaleString("en-US", { maximumFractionDigits: 2 });

export default function ViberPublishing() {
  const user = sessionUser();
  const { language } = useLanguage();
  if (user?.role !== "ADMIN") return <div className="viber-page"><h1>Viber</h1><p role="alert">{language === "my" ? "စီမံခန့်ခွဲသူသာ အသုံးပြုနိုင်ပါသည်။" : "Administrator access required."}</p></div>;
  return <Publisher userId={user.user_id ?? user.username ?? "admin"} />;
}

function Publisher({ userId }) {
  const { language, t } = useLanguage();
  const label = (en, my) => language === "my" ? my : en;
  const [params, setParams] = useSearchParams();
  const productId = params.get("product") || "";
  const pendingKey = `chue-viber-pending:${window.location.hostname}:${userId}`;
  const [pending, setPending] = useState(() => readPending(pendingKey));
  const [channel, setChannel] = useState(null);
  const [test, setTest] = useState(null);
  const [search, setSearch] = useState("");
  const [products, setProducts] = useState([]);
  const [loadedProduct, setProduct] = useState(null);
  const product = String(loadedProduct?.id) === productId ? loadedProduct : null;
  const [checked, setChecked] = useState([]);
  const [bundle, setBundle] = useState("1");
  const [chosenPhoto, setChosenPhoto] = useState(null);
  const photo = chosenPhoto?.productId === productId ? chosenPhoto.file : null;
  const photoUrl = chosenPhoto?.productId === productId ? chosenPhoto.url : "";
  const choosePhoto = file => setChosenPhoto(file ? { productId, file, url: URL.createObjectURL(file) } : null);
  const [previewResult, setPreview] = useState(null);
  const preview = product && String(previewResult?.product_id) === productId ? previewResult : null;
  const [caption, setCaption] = useState("");
  const [posts, setPosts] = useState([]);
  const [busy, setBusy] = useState("");
  const actionGate = useRef(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [catalogError, setCatalogError] = useState("");
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [catalogRetry, setCatalogRetry] = useState(0);
  const [productError, setProductError] = useState("");
  const [historyError, setHistoryError] = useState("");

  const loadStatus = useCallback(async () => {
    const { data } = await api.get("viber/status/");
    setChannel(data);
  }, []);
  const loadPosts = useCallback(async () => {
    try { const { data } = await api.get("viber/posts/"); setPosts(data); setHistoryError(""); }
    catch { setHistoryError("Unable to load post history."); }
  }, []);
  const rememberPending = id => { setPending(id); setStoredPending(pendingKey, id); };
  const invalidate = () => { setPreview(null); setCaption(""); };

  useEffect(() => {
    const controller = new AbortController();
    api.get("viber/status/", { signal: controller.signal }).then(({data}) => setChannel(data)).catch(() => { if(!controller.signal.aborted) setError("Unable to load Viber settings."); });
    api.get("viber/posts/", { signal: controller.signal }).then(({data}) => { setPosts(data); setHistoryError(""); }).catch(() => { if(!controller.signal.aborted) setHistoryError("Unable to load post history."); });
    return () => controller.abort();
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    setProducts([]); setCatalogError(""); setCatalogLoading(true);
    const timer = setTimeout(() => {
      fetchAllRows(api, "viber/products/", { params: { search }, signal: controller.signal }).then(rows => {
        if (!controller.signal.aborted) setProducts(rows);
      }).catch(() => { if (!controller.signal.aborted) setCatalogError("Unable to load products."); })
        .finally(() => { if (!controller.signal.aborted) setCatalogLoading(false); });
    }, 250);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [search, catalogRetry]);
  useEffect(() => {
    const controller = new AbortController();
    if (productId) api.get(`viber/products/${encodeURIComponent(productId)}/`, { signal: controller.signal }).then(({ data }) => { if(!controller.signal.aborted) { setProduct(data); setChecked([]); setPreview(null); setCaption(""); setProductError(""); } }).catch(() => {
      if (!controller.signal.aborted) setProductError("Unable to load selected product.");
    });
    return () => controller.abort();
  }, [productId]);
  useEffect(() => () => { if (chosenPhoto?.url) URL.revokeObjectURL(chosenPhoto.url); }, [chosenPhoto]);

  const execute = async (name, fn) => {
    if (actionGate.current) return;
    actionGate.current = true;
    setBusy(name); setError(""); setNotice("");
    try { await fn(); } catch (err) { setError(describe(err, label("The request failed.", "လုပ်ဆောင်ချက် မအောင်မြင်ပါ။"))); }
    finally { actionGate.current = false; setBusy(""); }
  };
  const doTest = () => execute("test", async () => {
    setTest(null);
    const { data } = await api.post("viber/test/");
    setTest(data);
    setNotice(label("Token verified. No message was sent.", "ချိတ်ဆက်မှု စစ်ဆေးပြီးပါပြီ။ စာမပို့ရသေးပါ။"));
  });
  const doSetup = () => {
    if (!test || !window.confirm(label(`Register or replace the webhook for ${test.channel_name}? This does not publish a post.`, `${test.channel_name} အတွက် webhook ချိတ်ဆက်မှုကို ပြုလုပ်မည်။ ဆက်လုပ်မလား။`))) return;
    execute("setup", async () => {
      await api.post("viber/setup/", { channel_id: test.channel_id, confirmed: true });
      await loadStatus();
      setNotice(label("Channel connected.", "Channel ချိတ်ဆက်ပြီးပါပြီ။"));
    });
  };
  const eligible = row => row.available > 0 && Number(row.wholesale_price) > 0;
  const toggle = id => { setChecked(old => old.includes(id) ? old.filter(x => x !== id) : [...old, id]); invalidate(); };
  const makePreview = () => execute("preview", async () => {
    invalidate();
    const { data } = await api.post("viber/preview/", { product_id: product.id, variant_ids: checked, bundle_size: Number(bundle) });
    setPreview(data); setCaption(data.caption);
  });
  const checkPending = () => execute("pending", async () => {
    try {
      const { data } = await api.get(`viber/posts/${pending}/`);
      await loadPosts();
      if (["SENT", "FAILED"].includes(data.state)) {
        rememberPending("");
        setNotice(data.state === "SENT" ? label("Viber accepted the previous post.", "ယခင် Post ကို Viber လက်ခံပြီးပါပြီ။") : label("Viber rejected the previous post.", "ယခင် Post ကို Viber လက်မခံပါ။"));
      } else setError(label("Outcome still uncertain. Check Viber before making another post.", "ပို့ပြီး/မပြီး မသေချာသေးပါ။ Viber Channel ထဲမှာ အရင်စစ်ပါ။"));
    } catch (err) {
      if (err.response?.status === 404) setError(label("No saved post was found yet. Check Viber and refresh history before posting again.", "Post မှတ်တမ်း မတွေ့သေးပါ။ Viber တွင်စစ်ပြီးမှ ထပ်တင်ပါ။"));
      else throw err;
    }
  });
  const canPublish = Boolean(channel?.connected && preview && photo && caption.trim() && Array.from(caption.trim()).length <= 768 && caption.split("\n")[0].trim() === `ကုန်ပစ္စည်းကုဒ်: ${preview?.product_code}` && !pending && window.crypto?.randomUUID);
  const submitPost = () => {
    if (!canPublish || busy) return;
    if (!window.confirm(label(`Publish this photo and caption to ${channel.channel_name}? Subscribers will see the post.`, `ဓာတ်ပုံနှင့် စာသားကို ${channel.channel_name} တွင် အများမြင်အောင် တင်မည်။ သေချာပါသလား။`))) return;
    execute("publish", async () => {
      const id = window.crypto.randomUUID();
      const form = new FormData();
      form.append("request_id", id); form.append("product_id", preview.product_id);
      form.append("variant_ids", JSON.stringify(preview.variants.map(row => row.id)));
      form.append("bundle_size", preview.bundle_size); form.append("preview_version", preview.preview_version);
      form.append("caption", caption.trim()); form.append("channel_id", channel.channel_id); form.append("confirmed", "true"); form.append("image", photo);
      rememberPending(id);
      try {
        const { data } = await api.post("viber/publish/", form);
        await loadPosts();
        if (data.state === "SENT") { rememberPending(""); setNotice(label("Viber accepted the post.", "Viber မှ Post ကို လက်ခံပြီးပါပြီ။")); invalidate(); }
        else if (data.state === "FAILED") { rememberPending(""); setError(data.detail || label("Viber rejected the post.", "Post မအောင်မြင်ပါ။")); }
        else setError(label("Posting outcome is uncertain. Check the channel before another attempt.", "Post အခြေအနေ မသေချာပါ။ နောက်တစ်ကြိမ် မတင်မီ Channel တွင် စစ်ဆေးပါ။"));
      } catch (err) {
        const code = err.response?.status;
        if ([400, 401, 403, 404, 409, 413, 415].includes(code)) {
          rememberPending("");
          if (code === 409) invalidate();
          throw err;
        }
        setError(label("Connection lost or server error. Do not publish again until the channel has been checked.", "ချိတ်ဆက်မှု ပြတ်တောက်သွားပါသည်။ Channel ကို အရင်မစစ်ဘဲ ထပ်မတင်ပါနှင့်။"));
      }
    });
  };
  const stateLabel = state => ({ SENT: label("Accepted", "လက်ခံပြီး"), FAILED: label("Rejected", "မအောင်မြင်"), UNKNOWN: label("Uncertain", "မသေချာ"), PENDING: label("Submitting", "ပို့နေဆဲ") })[state] || state;

  return <section className="viber-page" aria-busy={Boolean(busy)}>
    <header className="viber-header"><div className="viber-icon"><MessageCircle size={26} /></div><div><h1>{label("Viber publishing", "Viber ကြော်ငြာတင်ရန်")}</h1><p>{label("Publish wholesale products to your existing channel.", "လက်ရှိ လက်ကား Channel တွင် ကုန်ပစ္စည်းများ တင်ရန်။")}</p></div></header>
    <div className="viber-card viber-connection">
      <div><h2>{label("Channel connection", "Channel ချိတ်ဆက်မှု")}</h2>
        <p className={`viber-status ${channel?.connected ? "good" : ""}`}>{channel?.connected ? <><CheckCircle size={17}/>{channel.channel_name}</> : channel?.configured ? label("Webhook not registered", "Webhook မချိတ်ဆက်ရသေးပါ") : label("Server configuration required", "Server တွင် Token သတ်မှတ်ရန် လိုအပ်ပါသည်")}</p>
        {channel?.detail && <p className="viber-small">{channel.detail}</p>}
        {test && <p className="viber-small">{label("Verified channel:", "စစ်ဆေးပြီး Channel:")} <strong>{test.channel_name}</strong></p>}
      </div>
      <div className="viber-actions"><button type="button" className="viber-secondary" disabled={Boolean(busy)||!channel?.configured} onClick={doTest}>{label("Test connection", "ချိတ်ဆက်မှု စစ်ရန်")}</button><button type="button" className="viber-primary" disabled={Boolean(busy)||!test} onClick={doSetup}>{label("Register webhook", "Webhook ချိတ်ရန်")}</button><button type="button" className="viber-icon-button" aria-label={label("Refresh", "ပြန်စစ်ရန်")} disabled={Boolean(busy)} onClick={() => execute("refresh", async () => {setTest(null);await loadStatus();await loadPosts();})}><RefreshCw size={18}/></button></div>
    </div>
    {error && <p role="alert" className="viber-alert"><AlertTriangle size={18}/>{t(error)}</p>}
    {notice && <p role="status" className="viber-notice"><CheckCircle size={18}/>{notice}</p>}
    {pending && <div className="viber-card viber-pending"><h2>{label("Previous post needs verification", "ယခင် Post ကို စစ်ဆေးရန်")}</h2><p>{label("Check the live Viber channel for this post. Automatic resend is disabled.", "Post ရောက်/မရောက်ကို Viber Channel တွင် စစ်ဆေးပါ။ စနစ်မှ ထပ်မပို့ပါ။")}</p><div className="viber-actions"><button className="viber-secondary" type="button" disabled={Boolean(busy)} onClick={checkPending}>{label("Check result", "ရလဒ်စစ်ရန်")}</button><button className="viber-secondary" type="button" disabled={Boolean(busy)} onClick={() => { if(window.confirm(label("Only continue after checking the Viber channel. Clear this local warning?", "Viber Channel တွင် ကိုယ်တိုင်စစ်ဆေးပြီးမှသာ ဆက်လုပ်ပါ။ သတိပေးချက် ပယ်ဖျက်မလား။"))) rememberPending(""); }}>{label("I checked the channel", "Channel တွင် စစ်ပြီးပါပြီ")}</button></div></div>}
    <div className="viber-grid">
      <div className="viber-card viber-editor">
        <h2>{label("Choose product", "ကုန်ပစ္စည်း ရွေးရန်")}</h2>
        <label className="viber-field"><span>{label("Search by name, code or SKU", "အမည်၊ ကုဒ် သို့မဟုတ် SKU ဖြင့် ရှာရန်")}</span><div className="viber-search"><Search size={18}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder={label("Search products", "ကုန်ပစ္စည်း ရှာရန်")} disabled={Boolean(busy)}/></div></label>
        {catalogError && <p role="alert" className="viber-small">{t(catalogError)} <button type="button" className="viber-secondary" onClick={() => setCatalogRetry(n => n + 1)}>{label("Retry", "ပြန်ကြိုးစားရန်")}</button></p>}
        <p role="status" className="viber-small">{catalogLoading ? label("Loading products...", "ပစ္စည်းစာရင်း ရယူနေပါသည်...") : !catalogError ? `${products.length} ${label("matching products", "ပစ္စည်း တွေ့ရှိသည်")}` : ""}</p>
        <label className="viber-field"><span>{label("Product", "ကုန်ပစ္စည်း")}</span><select value={productId} disabled={Boolean(busy) || catalogLoading || Boolean(catalogError)} onChange={e=>{setProduct(null);setProductError("");setChecked([]);invalidate();setParams(e.target.value ? {product:e.target.value} : {});}}><option value="">{label("Select a product", "ကုန်ပစ္စည်း ရွေးပါ")}</option>{productId && !products.some(p=>String(p.id)===productId) && <option value={productId}>{product?.name || `P-${productId}`}</option>}{products.map(p=><option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}</select></label>
        {productError && <p role="alert" className="viber-small">{t(productError)}</p>}
        {product && <><div className="viber-list-title"><strong>{label("Sizes and colors", "ဆိုဒ်နှင့် အရောင်")}</strong><small>{checked.length} {label("selected", "ရွေးထားသည်")}</small></div><div className="viber-variants">{product.variants.length===0 && <p>{label("No active variants.", "ရောင်းချနိုင်သော အမျိုးအစား မရှိပါ။")}</p>}{product.variants.map(row=><label key={row.id} className={`viber-variant ${!eligible(row)?"unavailable":""}`}><input type="checkbox" checked={checked.includes(row.id)} disabled={Boolean(busy)||!eligible(row)} onChange={()=>toggle(row.id)}/><div><strong>{row.sku}</strong><div className="viber-small">{row.attributes.map(a=>`${a.name}: ${a.value}`).join(" · ") || label("Standard", "ပုံမှန်")}</div><small>{formatMoney(row.wholesale_price)} {label("MMK/pair", "ကျပ်/ရံ")} · {label("Stock", "လက်ကျန်")}: {row.available}</small></div></label>)}</div></>}
        <label className="viber-field"><span>{label("Pairs per bundle", "တစ်တွဲပါ အရေအတွက် (ရံ)")}</span><input type="number" min="1" max="100" step="1" value={bundle} disabled={Boolean(busy)} onChange={e=>{setBundle(e.target.value);invalidate();}}/></label>
        <button type="button" className="viber-secondary viber-full" disabled={Boolean(busy)||!product} onClick={() => execute("saved-photo", async () => {
          try {
            const data = await getProductPhoto(api, product.id);
            choosePhoto(new File([data], `P-${product.id}.jpg`, {type:"image/jpeg"}));
          } catch (err) {
            setError(err.response?.status === 404
              ? label("No saved product photo. Add one in Product Catalog.", "သိမ်းထားသော ဓာတ်ပုံ မရှိပါ။ ကုန်ပစ္စည်းစာရင်းတွင် အရင်ထည့်ပါ။")
              : label("Unable to load the saved photo. Check the connection.", "သိမ်းထားသော ဓာတ်ပုံ ရယူ၍မရပါ။ ချိတ်ဆက်မှု စစ်ဆေးပါ။"));
          }
        })}><ImagePlus size={18}/>{label("Use saved product photo", "သိမ်းထားသော ဓာတ်ပုံ အသုံးပြုရန်")}</button>
        <label className="viber-upload"><ImagePlus size={24}/><strong>{label("Upload product photo", "ဖိနပ်ဓာတ်ပုံ ထည့်ရန်")}</strong><small>JPEG / PNG / WebP · 10 MB</small><input key={productId} type="file" accept="image/jpeg,image/png,image/webp" disabled={Boolean(busy)||!product} onChange={e=>{const file=e.target.files?.[0]||null; if(file && validatePhotoFile(file)){setError(label("Choose a JPEG, PNG or WebP image up to 10 MB.", "10 MB အထိရှိသော JPEG၊ PNG သို့မဟုတ် WebP ဓာတ်ပုံ ရွေးပါ။"));e.target.value="";choosePhoto(null);}else {choosePhoto(file);}}}/>{photo && <span>{photo.name}</span>}</label>
        <button type="button" className="viber-secondary viber-full" disabled={Boolean(busy)||!product||!checked.length||!Number.isInteger(Number(bundle))||Number(bundle)<1||Number(bundle)>100} onClick={makePreview}>{label("Generate caption preview", "ကြော်ငြာစာသား ပြင်ဆင်ရန်")}</button>
      </div>
      <div className="viber-card viber-preview"><h2>{label("Post preview", "မတင်ခင် ကြိုကြည့်ရန်")}</h2>
        <div className="viber-message"><div className="viber-channel-name"><MessageCircle size={18}/><strong>{channel?.channel_name || label("Your channel", "သင့် Channel")}</strong></div>{photoUrl ? <img src={photoUrl} alt={label("Selected product", "ရွေးထားသော ဖိနပ်ပုံ")}/> : <div className="viber-placeholder"><ImagePlus size={32}/>{label("Select a product photo", "ဖိနပ်ဓာတ်ပုံ ရွေးပါ")}</div>}
        <div className="viber-message-text">{(preview && caption) || label("Generate a caption from your product and variants.", "ကုန်ပစ္စည်းနှင့် ဆိုဒ်/အရောင် ရွေးချယ်ပြီး စာသားပြင်ဆင်ပါ။")}</div></div>
        <label className="viber-field"><span>{label("Edit caption (keep the product code)", "ကြော်ငြာစာသား ပြင်ရန် (ကုန်ပစ္စည်းကုဒ် မဖျက်ပါနှင့်)")}</span><textarea rows={8} value={preview ? caption : ""} disabled={!preview||Boolean(busy)} onChange={e=>setCaption(e.target.value)}/><small className={Array.from(caption).length>768?"viber-overlimit":""}>{Array.from(caption).length}/768</small></label>
        <button type="button" className="viber-primary viber-full" disabled={!canPublish||Boolean(busy)} onClick={submitPost}><Send size={18}/>{busy==="publish"?label("Publishing…", "တင်နေပါသည်…"):label("Publish to Viber", "Viber Channel သို့ တင်ရန်")}</button>
        <p className="viber-small">{label("Publishing is manual. A post does not change any stock or sales records.", "အတည်ပြုမှသာ Post တင်ပါမည်။ အရောင်းစာရင်းနှင့် လက်ကျန် မပြောင်းလဲပါ။")}</p>
      </div>
    </div>
    <div className="viber-card viber-history"><div className="viber-list-title"><h2>{label("Post history", "တင်ထားသော ကြော်ငြာမှတ်တမ်း")}</h2><button type="button" className="viber-secondary" disabled={Boolean(busy)} onClick={()=>execute("history",loadPosts)}><RefreshCw size={16}/>{label("Refresh", "ပြန်ကြည့်ရန်")}</button></div>{historyError && <p role="alert">{t(historyError)}</p>}{posts.length===0?(!historyError && <p>{label("No posts yet.", "တင်ထားသော Post မရှိသေးပါ။")}</p>):<div className="viber-history-table"><table><thead><tr><th>{label("Product", "ကုန်ပစ္စည်း")}</th><th>{label("Channel", "Channel")}</th><th>{label("Status", "အခြေအနေ")}</th><th>{label("Date", "ရက်စွဲ")}</th></tr></thead><tbody>{posts.map(post=><tr key={post.id}><td><strong>{post.product_code} · {post.product_name}</strong><details><summary>{label("Caption", "ကြော်ငြာစာသား")}</summary><div className="viber-history-caption">{post.caption}</div>{post.detail&&<small>{post.detail}</small>}</details></td><td>{post.channel_name}</td><td><span className={`viber-badge ${post.state.toLowerCase()}`}>{stateLabel(post.state)}</span></td><td>{new Date(post.created_at).toLocaleString()}</td></tr>)}</tbody></table></div>}</div>
  </section>;
}
