import { useEffect, useRef, useState } from 'react';
import { jwtDecode } from 'jwt-decode';
import { ClipboardCheck, Download, FileSpreadsheet, Search, RefreshCw, Upload, Plus, CheckCircle2, X, ArrowLeft } from 'lucide-react';
import api from '../libs/api';
import { useLanguage } from '../i18n/LanguageContext';
import '../assets/common/BulkStockImport.css';
import { MAX_STOCK_IMPORT_ROWS, MAX_STOCK_IMPORT_FILE, PRICE_FIELDS, toggleDisplayedSelection, mergeStockSelection, catalogPage, allCatalogRows, normalizeCatalogPrice, WHOLESALE_PACK_FIELD, WHOLESALE_PACK_SIZES, validPackSize, bundleEditPayload } from '../libs/bulkStockSelection';

const base = 'inventory/bulk-import/';
const money = n => Number(n).toLocaleString('en-US', { maximumFractionDigits: 2 });
const stamp = value => value ? new Date(value).toLocaleString() : '—';
const count = n => Number(n).toLocaleString('en-US');
const errorMessage = (e, fallback) => typeof e.response?.data?.detail === 'string' ? e.response.data.detail : fallback;
function Status({ value, tr }) {
  const labels = {
    APPROVED: tr('Approved list', 'ပစ္စည်းစာရင်း အတည်ပြုပြီး'),
    STAGED: tr('Awaiting posting', 'လက်ကျန်သွင်းရန် စောင့်ဆိုင်း'),
    POSTED: tr('Posted', 'လက်ကျန်သွင်းပြီး'),
    CANCELLED: tr('Cancelled', 'ပယ်ဖျက်ပြီး'),
  };
  return <span className={'bsi-status bsi-' + value.toLowerCase()}>{labels[value] || value}</span>;
}
const modeLabel = (mode, tr) => mode === 'COUNT' ? tr('Physical count', 'မြေပြင်လက်ကျန် စစ်ဆေးခြင်း') : tr('Receive stock', 'ကုန်အသစ် လက်ခံခြင်း');

export default function BulkStockImport() {
  const { language } = useLanguage();
  let role;
  try { role = jwtDecode(localStorage.getItem('access') || '').role; } catch { role = ''; }
  if (!['WAREHOUSE', 'ADMIN'].includes(role)) return <main className="bsi-page"><h1>Bulk Stock Import</h1><p role="alert">{language === 'my' ? 'စီမံသူနှင့် ဂိုဒေါင်ဝန်ထမ်းအတွက်သာ ဖြစ်ပါသည်။' : 'Admin or warehouse access required.'}</p></main>;
  return <ImportWorkspace admin={role === 'ADMIN'} />;
}

function ImportWorkspace({ admin }) {
  const { language } = useLanguage();
  const tr = (en, my) => language === 'my' ? my : en;
  const [tab, setTab] = useState('batches');
  const [batches, setBatches] = useState([]);
  const [query, setQuery] = useState('');
  const [batch, setBatch] = useState(null);
  const [warehouses, setWarehouses] = useState([]);
  const [reference, setReference] = useState('');
  const [location, setLocation] = useState('');
  const [mode, setMode] = useState('RECEIVE');
  const [search, setSearch] = useState('');
  const [results, setResults] = useState([]);
  const [catalog, setCatalog] = useState(null);
  const [selected, setSelected] = useState([]);
  const [editing, setEditing] = useState(null);
  const [priceError, setPriceError] = useState('');
  const [bulkPack, setBulkPack] = useState('');
  const [pasted, setPasted] = useState('');
  const [review, setReview] = useState(null);
  const [approved, setApproved] = useState(false);
  const [file, setFile] = useState(null);
  const [confirmPost, setConfirmPost] = useState(false);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const gate = useRef(false);
  const fileRef = useRef(null);

  useEffect(() => {
    let active = true;
    api.get(base + 'batches/').then(({ data }) => { if (active) setBatches(data); })
      .catch(e => { if (active) setError(errorMessage(e, 'Could not load import history.')); });
    if (admin) api.get(base + 'locations/').then(({ data }) => { if (active) setWarehouses(data); })
      .catch(e => { if (active) setError(errorMessage(e, 'Could not load warehouses.')); });
    return () => { active = false; };
  }, [admin]);

  const run = async (key, work) => {
    if (gate.current) return;
    gate.current = true; setBusy(key); setError(''); setNotice('');
    try { await work(); }
    catch (e) { setError(errorMessage(e, tr('Request failed. Refresh and try again.', 'လုပ်ဆောင်ချက် မအောင်မြင်ပါ။ ပြန်စစ်ပြီး ထပ်စမ်းပါ။'))); }
    finally { gate.current = false; setBusy(''); }
  };
  const reload = async () => {
    const { data } = await api.get(base + 'batches/', { params: { reference: query } });
    setBatches(data);
  };
  const path = id => base + 'batches/' + id + '/';
  const resetUpload = () => { setFile(null); setConfirmPost(false); if (fileRef.current) fileRef.current.value = ''; };
  const open = id => run('open', async () => {
    const { data } = await api.get(path(id)); resetUpload(); setBatch(data); setTab('batches');
  });
  const updateBatch = data => {
    setBatch(data); resetUpload();
    setBatches(old => [data, ...old.filter(x => x.id !== data.id)].slice(0, 100));
  };
  const invalidate = () => { setReview(null); setApproved(false); };
  const codes = [...new Set(pasted.split(/\r?\n|\t|,/).map(s => s.trim()).filter(Boolean))];
  const selectedIds = new Set(selected.map(r => r.id));
  const allDisplayed = results.length > 0 && results.every(r => selectedIds.has(r.id));
  const selectionLimit = selected.length + codes.length > MAX_STOCK_IMPORT_ROWS;
  const selectionError = tr('A batch supports up to 2,000 SKUs, including pasted codes. Remove some selections first.', 'ကူးထည့်ထားသော SKU များအပါအဝင် စာရင်းတစ်ခုတွင် SKU ၂,၀၀၀ အထိ ရွေးနိုင်ပါသည်။ ရွေးထားသော SKU အချို့ကို ဖြုတ်ပါ။');
  const catalogError = tr('Could not verify the complete catalog. Refresh and check that the backend is updated.', 'ပစ္စည်းစာရင်းအပြည့်အစုံကို စစ်ဆေး၍ မရပါ။ စာမျက်နှာ ပြန်ဖွင့်ပြီး Server အပ်ဒိတ်ကို စစ်ဆေးပါ။');
  const toggleRows = rows => {
    if (busy || editing) return;
    try {
      setSelected(toggleDisplayedSelection(selected, rows, codes.length));
      setError('');
      invalidate();
    } catch {
      setError(selectionError);
    }
  };
  const toggle = r => toggleRows([r]);
  const clearSelected = () => { setSelected([]); setError(''); invalidate(); };
  const doSearch = (page = 1, term = search.trim()) => {
    if (editing) return;
    run('search', async () => {
      const { data } = await api.get(base + 'catalog/', { params: { search: term, page } });
      let parsed;
      try { parsed = catalogPage(data, page); }
      catch { setError(catalogError); return; }
      setResults(parsed.results);
      setSelected(old => { const fresh = new Map(parsed.results.map(r => [r.id, r])); return old.map(r => fresh.get(r.id) || r); });
      setCatalog({ search: term, page, count: parsed.count, pageSize: parsed.page_size });
    });
  };
  const selectAllMatches = () => {
    if (editing || !catalog || search.trim() !== catalog.search) return;
    if (catalog.count > MAX_STOCK_IMPORT_ROWS) {
      setError(tr('More than 2,000 matching SKUs. Filter by product or brand and create separate batches; your selection was not changed.', 'SKU ၂,၀၀၀ ကျော်နေပါသည်။ ပစ္စည်း သို့မဟုတ် အမှတ်တံဆိပ်ဖြင့် ခွဲရှာပြီး စာရင်းခွဲ၍ အတည်ပြုပါ။ ရွေးချယ်မှု မပြောင်းလဲပါ။'));
      return;
    }
    run('select-all', async () => {
      const { data } = await api.get(base + 'catalog/', { params: { search: catalog.search, all: '1' } });
      let rows;
      try { rows = allCatalogRows(data); }
      catch { setError(catalogError); return; }
      // The all-results request is authoritative, even if the catalog changed
      // since the visible page was loaded. Refresh the first page and total.
      let merged;
      try { merged = mergeStockSelection(selected, rows, codes.length); }
      catch { setError(selectionError); return; }
      setSelected(merged);
      setResults(rows.slice(0, catalog.pageSize));
      setCatalog({ ...catalog, page: 1, count: rows.length });
      invalidate();
      setNotice(tr(`${count(rows.length)} matching SKUs selected. Review all selected items before approving.`, `တွေ့ရှိသော SKU ${count(rows.length)} ခုအားလုံး ရွေးပြီးပါပြီ။ အတည်မပြုမီ ရွေးထားသော ပစ္စည်းအားလုံးကို စစ်ဆေးပါ။`));
    });
  };
  const doReview = () => {
    if (editing || selectionLimit) return;
    run('review', async () => {
      invalidate();
      const { data } = await api.post(base + 'review/', { location_id: Number(location), variant_ids: selected.map(x => x.id), skus: codes });
      setReview(data);
    });
  };
  const beginPriceEdit = (r, scope) => {
    if (busy || editing) return;
    const original = Object.fromEntries(PRICE_FIELDS.map(k => [k, String(r[k])]));
    setApproved(false);
    setPriceError(''); setError(''); setNotice('');
    setEditing({ id: r.id, sku: r.sku, scope, original, values: { ...original } });
  };
  const cancelPriceEdit = () => { setEditing(null); setPriceError(''); invalidate(); };
  const savePriceEdit = () => {
    if (!editing || busy) return;
    const prices = Object.fromEntries(PRICE_FIELDS.map(k => [k, normalizeCatalogPrice(editing.values[k])]));
    if (Object.values(prices).some(v => v === null)) {
      setPriceError(tr('Use amounts from 0 to 99,999,999.99, with at most 2 decimal places.', 'ဈေးနှုန်းကို ၀ မှ ၉၉,၉၉၉,၉၉၉.၉၉ အထိသာ ဒသမ ၂ နေရာဖြင့် ဖြည့်ပါ။'));
      return;
    }
    if (PRICE_FIELDS.every(k => Number(prices[k]) === Number(editing.original[k]))) {
      cancelPriceEdit(); return;
    }
    const warning = Number(prices.wholesale_price) === 0 || Number(prices.retail_price) === 0 ||
      Number(prices.wholesale_price) < Number(prices.cost_price) || Number(prices.retail_price) < Number(prices.cost_price)
      ? '\n\n' + tr('Check carefully: a selling price is zero or below cost.', 'သတိပြုပါ။ ရောင်းဈေးတစ်ခုသည် သုည သို့မဟုတ် ဝယ်ဈေးထက် နည်းနေပါသည်။') : '';
    if (!window.confirm(tr(
      'Save these prices to the product catalog now? Future sales will use the updated catalog prices. Unposted stock imports approved at the old prices may need a new approval.',
      'ဤဈေးနှုန်းများကို ပစ္စည်းစာရင်းတွင် ယခုသိမ်းမလား။ နောက်ဆက်တွဲ အရောင်းများတွင် ဈေးနှုန်းအသစ် အသုံးပြုမည်။ ဈေးနှုန်းဟောင်းဖြင့် အတည်ပြုထားသော လက်ကျန်စာရင်းများကို ပြန်လည်အတည်ပြုရန် လိုနိုင်ပါသည်။'
    ) + warning)) return;
    setPriceError('');
    run('price', async () => {
      try {
        const { data } = await api.post(base + 'catalog/' + editing.id + '/prices/', {
          expected_sku: editing.sku, expected_prices: editing.original, prices, confirmed: true,
        });
        setResults(old => old.map(r => r.id === data.id ? data : r));
        setSelected(old => old.map(r => r.id === data.id ? data : r));
        cancelPriceEdit();
        setNotice(tr('Catalog prices saved. Review product prices again before approving the stock batch.', 'ပစ္စည်းဈေးနှုန်းများ သိမ်းပြီးပါပြီ။ ကုန်လက်ကျန် အတည်မပြုမီ ဈေးနှုန်းစာရင်း ပြန်စစ်ပါ။'));
      } catch (e) {
        setPriceError(errorMessage(e, tr('Could not save prices. Cancel and refresh the catalog before retrying.', 'ဈေးနှုန်း မသိမ်းနိုင်ပါ။ ပယ်ဖျက်၍ ပစ္စည်းစာရင်း ပြန်ယူပြီး ထပ်စမ်းပါ။')));
        // Any uncertainty or concurrent change must invalidate an earlier review.
        // Keep the editor visible until cancelled or saved.
        setApproved(false);
      }
    });
  };
  const packLabel = value => !validPackSize(value) ? '—' : value === 0
    ? tr('Not configured (0)', 'မသတ်မှတ်ရသေး (၀)') : tr(value + ' pairs / bundle', 'တစ်တွဲ ' + value + ' ရံ');
  const packOptions = WHOLESALE_PACK_SIZES.map(n => <option key={n} value={n}>{packLabel(n)}</option>);
  const changeBundle = (rows, size) => {
    if (!admin || busy || editing || gate.current) return;
    let payload;
    try { payload = bundleEditPayload(rows, size); }
    catch { setError(tr('Refresh and reselect SKUs before editing bundle sizes.', 'အတွဲအရေအတွက် မပြင်မီ SKU စာရင်း ပြန်ယူပြီး ပြန်ရွေးပါ။')); return; }
    const changed = rows.filter(r => r[WHOLESALE_PACK_FIELD] !== size).length;
    if (!changed) {
      setNotice(tr('Selected SKUs already have this bundle size.', 'ရွေးထားသော SKU များ၏ အတွဲအရေအတွက် တူညီပြီးသား ဖြစ်ပါသည်။'));
      return;
    }
    if (!window.confirm(tr(
      `Set online wholesale bundle size to ${packLabel(size)} for ${changed} of ${rows.length} selected SKU(s)? Stock and per-pair prices will not change. Unposted approvals may require a new reference.`,
      `ရွေးထားသော SKU ${rows.length} ခုအနက် ${changed} ခုကို ${packLabel(size)} ဟု ပြောင်းမည်။ လက်ကျန်နှင့် တစ်ရံဈေး မပြောင်းပါ။ မသွင်းရသေးသော စာရင်းများ ပြန်အတည်ပြုရန် လိုနိုင်ပါသည်။`
    ) + (size === 0 ? '\n\n' + tr('This disables online wholesale ordering for these SKUs.', 'ဤ SKU များ၏ အွန်လိုင်းလက်ကား မှာယူမှုကို ပိတ်မည်။') : ''))) return;
    invalidate();
    run('bundle', async () => {
      const { data } = await api.post(base + 'catalog/bundle-sizes/', payload);
      const updated = allCatalogRows({results: data.rows, count: rows.length});
      const byId = new Map(updated.map(r => [r.id, r]));
      if (rows.some(r => byId.get(r.id)?.sku !== r.sku || byId.get(r.id)?.[WHOLESALE_PACK_FIELD] !== size)) throw Error('Invalid bundle response');
      setResults(old => old.map(r => byId.get(r.id) || r));
      setSelected(old => old.map(r => byId.get(r.id) || r));
      setBulkPack('');
      setNotice(tr('Bundle sizes saved. Review the catalog again before stock approval.', 'အတွဲအရေအတွက် သိမ်းပြီးပါပြီ။ လက်ကျန် အတည်မပြုမီ စာရင်းပြန်စစ်ပါ။'));
    });
  };
  const doApprove = () => {
    if (editing || !review || !approved || !reference.trim()) return;
    run('approve', async () => {
      const { data } = await api.post(base + 'batches/', { reference, mode, location_id: Number(location),
        variant_ids: review.rows.map(x => x.id), review_version: review.review_version, confirmed: true });
      updateBatch(data); setReference(''); setSelected([]); setPasted(''); invalidate(); setTab('batches');
      setNotice(tr('Product list approved. Staff can download and fill the template.', 'ပစ္စည်းစာရင်း အတည်ပြုပြီးပါပြီ။ ဝန်ထမ်းများ ဖိုင်ဖြည့်၍ သွင်းနိုင်ပါပြီ။'));
    });
  };
  const download = kind => run('download', async () => {
    const { data } = await api.get(path(batch.id) + 'template/', { params: { kind }, responseType: 'blob' });
    const url = URL.createObjectURL(data);
    const link = document.createElement('a'); link.href = url; link.download = 'stock-import-' + batch.id + '.' + kind;
    document.body.appendChild(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 30000);
  });
  const upload = () => run('upload', async () => {
    const form = new FormData(); form.append('file', file);
    const { data } = await api.post(path(batch.id) + 'upload/', form);
    updateBatch(data);
    setNotice(tr('File validated. Stock and bundle sizes are unchanged until posting.', 'ဖိုင်စစ်ဆေးပြီးပါပြီ။ အတည်ပြုသွင်းခြင်း မပြုမချင်း လက်ကျန်နှင့် တစ်တွဲပါရံ မပြောင်းလဲပါ။'));
  });
  const post = () => {
    if (!confirmPost || !batch.can_post || !batch.preview_version) return;
    if (!window.confirm((batch.mode === 'COUNT'
      ? tr('Replace the listed stock quantities with the counted values now?', 'စာရင်းပါ ပစ္စည်းများ၏ လက်ကျန်ကို ရေတွက်ထားသည့် အရေအတွက်ဖြင့် အစားထိုးမလား။')
      : tr('Add these received quantities to stock now?', 'ယခုရရှိသည့် အရေအတွက်များကို လက်ကျန်တွင် ပေါင်းထည့်မလား။')) + (packChanges ? '\n\n' + tr('The listed bundle changes will also be saved.', 'စာရင်းပါ တစ်တွဲပါရံ ပြောင်းလဲမှုများကိုပါ သိမ်းမည်။') : ''))) return;
    run('post', async () => {
      const { data } = await api.post(path(batch.id) + 'post/', { preview_version: batch.preview_version, confirmed: true });
      updateBatch(data); setCatalog(null); setResults([]); invalidate();
      setNotice(tr('Stock and any approved bundle changes successfully saved.', 'ကုန်လက်ကျန်နှင့် အတည်ပြုထားသော တစ်တွဲပါရံ ပြောင်းလဲမှုများ သိမ်းပြီးပါပြီ။'));
    });
  };
  const cancel = () => {
    const reason = window.prompt(tr('Reason for cancelling this unposted batch:', 'ဤမသွင်းရသေးသော စာရင်းကို ပယ်ဖျက်သည့် အကြောင်းရင်း ရေးပါ။'));
    if (!reason?.trim() || busy) return;
    run('cancel', async () => {
      const { data } = await api.post(path(batch.id) + 'cancel/', { reason: reason.trim(), confirmed: true });
      updateBatch(data); setNotice(tr('Batch cancelled. No inventory was changed.', 'စာရင်း ပယ်ဖျက်ပြီးပါပြီ။ လက်ကျန် မပြောင်းလဲပါ။'));
    });
  };
  const labels = {
    sku: 'SKU', product: tr('Product / variant', 'ပစ္စည်း / အမျိုးအစား'), cost: tr('Cost (MMK)', 'ဝယ်ဈေး (ကျပ်)'),
    wholesale: tr('Wholesale (MMK)', 'လက်ကား (ကျပ်)'), retail: tr('Retail (MMK)', 'လက်လီ (ကျပ်)'),
  };
  const priceTable = (rows, choose = false, editable = false) => {
    const scope = choose ? 'catalog' : 'review';
    const active = r => editing?.id === r.id && editing.scope === scope;
    const cellPrice = (r, key, label) => active(r)
      ? <input className="bsi-price-input" type="text" inputMode="decimal" maxLength={16}
          aria-label={label + ' · ' + r.sku} disabled={!!busy} value={editing.values[key]}
          onChange={e => { const value = e.target.value; setEditing(old => ({ ...old, values: { ...old.values, [key]: value } })); setPriceError(''); }} />
      : money(r[key]);
    return <div className={rows.length > 20 ? "bsi-scroll bsi-long-table" : "bsi-scroll"}><table className={editable ? 'bsi-price-table' : undefined}>
      <thead><tr>{choose && <th>{tr('Select','ရွေးရန်')}</th>}<th>{labels.sku}</th><th>{labels.product}</th>{admin && <th>{labels.cost}</th>}<th>{labels.wholesale}</th><th>{labels.retail}</th><th>{tr('Online wholesale bundle','အွန်လိုင်းလက်ကား တစ်တွဲပါရံ')}</th>{editable && <th>{tr('Price action','ဈေးနှုန်းပြင်ရန်')}</th>}</tr></thead>
      <tbody>{rows.map(r => <tr key={r.id} className={active(r) ? 'bsi-price-editing' : undefined}>
        {choose && <td><input type="checkbox" aria-label={r.sku} checked={selectedIds.has(r.id)} disabled={!!busy || !!editing} onChange={() => toggle(r)} /></td>}
        <td className="bsi-sku">{r.sku}</td><td>{r.product}<small>{r.variant}</small></td>
        {admin && <td>{cellPrice(r, 'cost_price', labels.cost)}</td>}
        <td>{cellPrice(r, 'wholesale_price', labels.wholesale)}</td>
        <td>{cellPrice(r, 'retail_price', labels.retail)}</td>
        <td>{admin && editable && validPackSize(r[WHOLESALE_PACK_FIELD]) ?
          <select className="bsi-pack-select" aria-label={tr('Bundle size','တစ်တွဲပါရံ') + ' · ' + r.sku}
            value={r[WHOLESALE_PACK_FIELD]} disabled={!!busy || !!editing}
            onChange={e => changeBundle([r], Number(e.target.value))}>{packOptions}</select>
          : packLabel(r[WHOLESALE_PACK_FIELD])}</td>
        {editable && <td>{active(r) ? <div className="bsi-price-actions">
          <button type="button" className="bsi-primary" disabled={!!busy} onClick={savePriceEdit}>{tr('Save','သိမ်းရန်')}</button>
          <button type="button" disabled={!!busy} onClick={cancelPriceEdit}>{tr('Cancel','မသိမ်းဘဲပိတ်ရန်')}</button>
          {priceError && <span className="bsi-row-error" role="alert">{priceError}</span>}
        </div> : <button type="button" disabled={!!busy || !!editing} onClick={() => beginPriceEdit(r, scope)}>{tr('Edit prices','ဈေးနှုန်းပြင်ရန်')}</button>}</td>}
      </tr>)}</tbody>
    </table></div>;
  };
  const diff = batch?.preview_rows || [];
  const packChanges = diff.filter(r => validPackSize(r.pack_before) && validPackSize(r.pack_after) && r.pack_before !== r.pack_after).length;
  const before = diff.reduce((s, r) => s + r.before, 0);
  const after = diff.reduce((s, r) => s + r.after, 0);

  return <main className="bsi-page">
    <header className="bsi-heading"><div className="bsi-heading-icon"><ClipboardCheck size={27} /></div><div><h1>{tr('Bulk Stock Import', 'ကုန်လက်ကျန် အစုလိုက်သွင်းရန်')}</h1><p>{tr('Approve products and prices, then import quantities into inventory.', 'ပစ္စည်းနှင့် ဈေးနှုန်းအတည်ပြုပြီး Excel သို့မဟုတ် CSV ဖြင့် လက်ကျန်သွင်းပါ။')}</p></div></header>
    <nav className="bsi-tabs">
      <button type="button" disabled={!!busy || !!editing} className={tab === 'batches' ? 'active' : ''} onClick={() => { setTab('batches'); setBatch(null); setError(''); resetUpload(); }}><FileSpreadsheet size={18} />{tr('Imports & history', 'စာရင်းနှင့် မှတ်တမ်း')}</button>
      {admin && <button type="button" disabled={!!busy || !!editing} className={tab === 'approve' ? 'active' : ''} onClick={() => { setTab('approve'); setError(''); setNotice(''); if (!catalog) doSearch(); }}><Plus size={18} />{tr('New approval', 'စာရင်းအသစ် အတည်ပြုရန်')}</button>}
    </nav>
    {error && <div className="bsi-error" role="alert">{error}</div>}
    {notice && <div className="bsi-notice" role="status"><CheckCircle2 size={19} />{notice}</div>}
    {busy && <p className="bsi-working" role="status">{tr('Working…', 'လုပ်ဆောင်နေပါသည်…')}</p>}

    {tab === 'approve' && admin && <div className="bsi-stack">
      <section className="bsi-card">
        <h2>{tr('Batch details', 'စာရင်းအချက်အလက်')}</h2>
        <div className="bsi-fields">
          <label>{tr('Unique reference', 'စာရင်းအမှတ်')}<input maxLength={80} value={reference} disabled={!!busy || !!editing} placeholder="GRN-2026-001" onChange={e => setReference(e.target.value)} /></label>
          <label>{tr('Warehouse / shop', 'ဂိုဒေါင် / ဆိုင်')}<select value={location} disabled={!!busy || !!editing} onChange={e => { setLocation(e.target.value); invalidate(); }}><option value="">{tr('Select location', 'နေရာရွေးပါ')}</option>{warehouses.map(w => <option key={w.id} value={w.id}>{w.name}</option>)}</select></label>
          <label>{tr('Stock operation', 'လက်ကျန်သွင်းနည်း')}<select value={mode} disabled={!!busy || !!editing} onChange={e => { setMode(e.target.value); setApproved(false); }}><option value="RECEIVE">{modeLabel('RECEIVE', tr)}</option><option value="COUNT">{modeLabel('COUNT', tr)}</option></select></label>
        </div>
        <div className={mode === 'COUNT' ? 'bsi-warning' : 'bsi-hint'}>{mode === 'COUNT' ? tr('Replaces the listed SKU quantities. An admin must approve the counted quantities after upload. Pause sales and stock changes for those SKUs while counting.', 'စာရင်းပါ SKU များ၏ လက်ကျန်ကို အစားထိုးမည်။ ရေတွက်ထားသော အရေအတွက်ကို Admin က ထပ်မံအတည်ပြုရမည်။ ရေတွက်စဉ် ထိုပစ္စည်းများ၏ အရောင်းနှင့် လက်ကျန်အပြောင်းအလဲများ ရပ်ထားပါ။') : tr('Adds received pairs to the current stock. The warehouse uploader can post after validation.', 'လက်ရှိလက်ကျန်တွင် ကုန်အသစ် အရေအတွက် ပေါင်းထည့်မည်။ ဖိုင်သွင်းသည့် ဝန်ထမ်းက စစ်ဆေးပြီး သွင်းနိုင်သည်။')}</div>
      </section>
      <section className="bsi-card">
        <h2>{tr('Select existing SKUs', 'ရှိပြီးသား SKU များ ရွေးရန်')}</h2>
        <form className="bsi-toolbar" onSubmit={e => { e.preventDefault(); doSearch(); }}><input aria-label="Search catalog" maxLength={100} value={search} disabled={!!busy || !!editing} onChange={e => setSearch(e.target.value)} placeholder={tr('Search by SKU, product, brand or P-code', 'SKU၊ အမည်၊ အမှတ်တံဆိပ်၊ P-code ဖြင့် ရှာပါ')} /><button disabled={!!busy || !!editing}><Search size={17} />{tr('Search', 'ရှာရန်')}</button></form>
        {selected.length > 0 && <div className="bsi-bundle-toolbar">
          <label>{tr('Set bundle size for selected SKUs','ရွေးထားသော SKU များ၏ တစ်တွဲပါရံ ပြင်ရန်')} ({count(selected.length)})
            <select value={bulkPack} disabled={!!busy || !!editing} onChange={e => setBulkPack(e.target.value)}>
              <option value="">{tr('Choose bundle size','တစ်တွဲပါရံ ရွေးပါ')}</option>{packOptions}
            </select>
          </label>
          <button type="button" className="bsi-primary" disabled={!!busy || !!editing || bulkPack === '' || selected.some(r => !validPackSize(r[WHOLESALE_PACK_FIELD]))}
            onClick={() => changeBundle(selected, Number(bulkPack))}>{tr('Apply to selected SKUs','ရွေးထားသမျှကို ပြောင်းရန်')}</button>
          <small>{tr('All checked SKUs across pages are included; pasted codes are not included in this action. Prices and stock stay per pair.', 'စာမျက်နှာအားလုံးမှ ရွေးထားသော SKU များ ပါဝင်သည်။ ကူးထည့်ထားသော ကုဒ်များ မပါဝင်ပါ။ ဈေးနှုန်းနှင့် လက်ကျန်ကို တစ်ရံချင်းအတိုင်း ဆက်ထားပါမည်။')}</small>
        </div>}
        {results.length > 0 && <>
          <div className="bsi-actions bsi-start">
            <button type="button" className="bsi-primary" disabled={!!busy || !!editing || search.trim() !== catalog?.search} onClick={selectAllMatches}>
              {catalog?.search ? tr('Select all search results','ရှာဖွေတွေ့ရှိသမျှ SKU အားလုံး ရွေးရန်') : tr('Select all SKUs','SKU အားလုံး ရွေးရန်')} ({count(catalog?.count || 0)})
            </button>
            <button type="button" disabled={!!busy || !!editing} onClick={() => toggleRows(results)}>
              {allDisplayed ? tr('Deselect displayed SKUs','မြင်ရသော SKU များ ရွေးချယ်မှုဖြုတ်ရန်') : tr('Select all displayed SKUs','မြင်ရသော SKU အားလုံး ရွေးရန်')}
            </button>
            {selected.length > 0 && <button type="button" disabled={!!busy || !!editing} onClick={clearSelected}>{tr('Clear all selections','ရွေးထားသမျှ ဖြုတ်ရန်')}</button>}
            <span className="bsi-muted">{count(results.length)} / {count(catalog?.count || 0)} {tr('displayed', 'ပြထားသည်')}</span>
          </div>
          <p>{tr('Edit and save the cost, wholesale or retail price for a SKU directly here. Saving updates the product catalog, not stock quantities.', 'လိုအပ်သည့် SKU ၏ ဝယ်ဈေး၊ လက်ကားဈေးနှင့် လက်လီဈေးကို ဤနေရာတွင် ပြင်၍ သိမ်းနိုင်ပါသည်။ ပစ္စည်းဈေးနှုန်းသာ ပြောင်းမည်၊ လက်ကျန် မပြောင်းပါ။')}</p>
          {priceTable(results, true, true)}
          {catalog && catalog.count > catalog.pageSize && <div className="bsi-actions bsi-catalog-pagination">
            <button type="button" disabled={!!busy || !!editing || catalog.page <= 1 || search.trim() !== catalog.search} onClick={() => doSearch(catalog.page - 1, catalog.search)}>{tr('Previous page','ယခင်စာမျက်နှာ')}</button>
            <span className="bsi-muted">{tr('Page','စာမျက်နှာ')} {catalog.page} / {Math.ceil(catalog.count / catalog.pageSize)}</span>
            <button type="button" disabled={!!busy || !!editing || catalog.page * catalog.pageSize >= catalog.count || search.trim() !== catalog.search} onClick={() => doSearch(catalog.page + 1, catalog.search)}>{tr('Next page','နောက်စာမျက်နှာ')}</button>
          </div>}
        </>}
        {catalog && !results.length && <p className="bsi-muted">{tr('No matching active SKUs.','ကိုက်ညီသော SKU မတွေ့ပါ။')}</p>}
        {catalog && search.trim() !== catalog.search && <p className="bsi-muted">{tr('Press Search to load the new search results.','ရှာဖွေမှုအသစ်အတွက် ရှာရန်ကို နှိပ်ပါ။')}</p>}
        <p className="bsi-muted">{tr('Clear the search and press Search to select the entire active product catalog. Up to 2,000 SKUs per approval.', 'ရှိပြီးသား အသုံးပြုနေသော SKU အားလုံးကို ရွေးရန် ရှာဖွေစာသား ဖျက်ပြီး ရှာရန် နှိပ်ပါ။ စာရင်းတစ်ခုလျှင် SKU ၂,၀၀၀ အထိ ရပါသည်။')}</p>
        {!results.length && selected.length > 0 && <div className="bsi-actions bsi-start"><button type="button" disabled={!!busy || !!editing} onClick={clearSelected}>{tr('Clear all selections','ရွေးထားသမျှ ဖြုတ်ရန်')}</button></div>}
        {selected.length > 0 && <details open={selected.length <= 12 ? true : undefined}>
          <summary>{selected.length} {tr('selected SKUs','ရွေးထားသော SKU များ')}</summary>
          <div className="bsi-selected bsi-selected-scroll">{selected.map(r => <button type="button" className="bsi-chip" key={r.id} disabled={!!busy || !!editing} onClick={() => toggle(r)}>{r.sku}<X size={14} /></button>)}</div>
        </details>}
        <label className="bsi-paste">{tr('Or paste SKU codes (one per line)', 'သို့မဟုတ် SKU ကုဒ်များ တစ်ကြောင်းစီ ကူးထည့်ပါ')}<textarea rows={3} value={pasted} disabled={!!busy || !!editing} onChange={e => { setPasted(e.target.value); invalidate(); }} placeholder="IND-FOO-001" /></label>
        {selectionLimit && <div className="bsi-warning" role="alert">{tr('Max 2,000 selected and pasted SKUs per batch. Remove some before reviewing.','စာရင်းတစ်ခုတွင် ရွေးထားသောနှင့် ကူးထည့်ထားသော SKU စုစုပေါင်း ၂,၀၀၀ အထိသာ ရပါသည်။')}</div>}
        <footer className="bsi-actions"><span>{selected.length} {tr('selected', 'ရွေးထားသည်')} · {codes.length} {tr('pasted', 'ကူးထည့်ထားသည်')}</span><button className="bsi-primary" disabled={!!busy || !!editing || selectionLimit || !location || (!selected.length && !codes.length)} onClick={doReview}>{tr('Review product prices', 'ဈေးနှုန်းစာရင်း စစ်ဆေးရန်')}</button></footer>
      </section>
      {review && <section className="bsi-card">
        <h2>{tr('Admin review', 'စီမံသူ စစ်ဆေးအတည်ပြုရန်')} · {review.rows.length} SKU</h2>
        <p>{tr('Check wholesale, retail and cost prices. Edit any incorrect price here, save it to the catalog and review again before approving.', 'လက်ကားဈေး၊ လက်လီဈေးနှင့် ဝယ်ဈေး စစ်ဆေးပါ။ မှားနေသော ဈေးနှုန်းများကို ဤနေရာတွင် ပြင်၍ သိမ်းပြီး အတည်မပြုမီ ပြန်စစ်ပါ။')}</p>
        {priceTable(review.rows, false, true)}
        <label className="bsi-check"><input type="checkbox" disabled={!!busy || !!editing} checked={approved} onChange={e => setApproved(e.target.checked)} />{tr('I approve these products, prices, bundle sizes, selected warehouse and stock operation.', 'ပစ္စည်း၊ ဈေးနှုန်း၊ တစ်တွဲပါရံ၊ ရွေးထားသော နေရာနှင့် သွင်းနည်းတို့ကို အတည်ပြုပါသည်။')}</label>
        <button className="bsi-primary" disabled={!!busy || !!editing || !approved || !reference.trim()} onClick={doApprove}><CheckCircle2 size={18} />{tr('Approve batch', 'စာရင်း အတည်ပြုရန်')}</button>
      </section>}
    </div>}

    {tab === 'batches' && !batch && <section className="bsi-card">
      <h2>{tr('Import batches', 'ကုန်လက်ကျန်သွင်းရန် စာရင်းများ')}</h2>
      <form className="bsi-toolbar" onSubmit={e => { e.preventDefault(); run('list', reload); }}><input aria-label="Batch reference" value={query} disabled={!!busy} onChange={e => setQuery(e.target.value)} placeholder={tr('Search batch reference', 'စာရင်းအမှတ်ဖြင့် ရှာပါ')} /><button disabled={!!busy}><RefreshCw size={17} />{tr('Search / refresh', 'ရှာရန် / အသစ်ပြန်ယူရန်')}</button></form>
      {batches.length ? <div className="bsi-scroll"><table><thead><tr><th>{tr('Reference','စာရင်းအမှတ်')}</th><th>{tr('Warehouse / mode','နေရာ / သွင်းနည်း')}</th><th>SKU</th><th>{tr('Status','အခြေအနေ')}</th><th>{tr('Updated','ပြင်ဆင်ချိန်')}</th><th></th></tr></thead><tbody>{batches.map(b => <tr key={b.id}><td className="bsi-sku">{b.reference}</td><td>{b.location.name}<small>{modeLabel(b.mode, tr)}</small></td><td>{b.row_count}</td><td><Status value={b.status} tr={tr}/></td><td>{stamp(b.updated_at)}</td><td><button disabled={!!busy} onClick={() => open(b.id)}>{tr('Open','ဖွင့်ရန်')}</button></td></tr>)}</tbody></table></div> : <p className="bsi-empty">{tr('No import batches found. Admins can create a new approval.', 'စာရင်း မတွေ့ပါ။ စီမံသူက စာရင်းအသစ် အတည်ပြုနိုင်ပါသည်။')}</p>}
    </section>}

    {tab === 'batches' && batch && <div className="bsi-stack">
      <div className="bsi-actions"><button disabled={!!busy} onClick={() => { setBatch(null); resetUpload(); setNotice(''); run('list', reload); }}><ArrowLeft size={17}/>{tr('Back to batches','စာရင်းများသို့')}</button><button disabled={!!busy} onClick={() => open(batch.id)}><RefreshCw size={17}/>{tr('Refresh','အသစ်ပြန်ယူရန်')}</button></div>
      <section className="bsi-card">
        <div className="bsi-actions"><h2>{batch.reference}</h2><Status value={batch.status} tr={tr}/></div>
        <div className="bsi-facts"><div><small>{tr('Warehouse','ဂိုဒေါင် / ဆိုင်')}</small><strong>{batch.location.name}</strong></div><div><small>{tr('Operation','သွင်းနည်း')}</small><strong>{modeLabel(batch.mode,tr)}</strong></div><div><small>{tr('Approved by','အတည်ပြုသူ')}</small><strong>{batch.approved_by}</strong></div><div><small>{tr('SKU count','SKU အရေအတွက်')}</small><strong>{batch.row_count}</strong></div></div>
        <details><summary>{tr('Approved product and price list','အတည်ပြုထားသော ပစ္စည်းနှင့် ဈေးနှုန်းစာရင်း')}</summary>{priceTable(batch.approved_rows)}</details>
        {['APPROVED','STAGED'].includes(batch.status) && <div className="bsi-import-box"><h3>{tr('Download approved template','အတည်ပြုထားသော ဖိုင်ပုံစံ ရယူရန်')}</h3><p>{tr('Fill quantity in pairs only. Keep reference, SKU and prices unchanged. Include every approved SKU once.', 'အရေအတွက်ကို ဖိနပ်ရံဖြင့်သာ ဖြည့်ပါ။ စာရင်းအမှတ်၊ SKU နှင့် ဈေးနှုန်း မပြောင်းပါနှင့်။ အတည်ပြုထားသော SKU တစ်ခုစီ တစ်ကြိမ်သာ ပါရမည်။')}</p>
        {batch.approved_rows?.every(r => validPackSize(r[WHOLESALE_PACK_FIELD])) ? <p className="bsi-bundle-help">{admin
          ? tr('Admin: change online_wholesale_pack_size to 3–10 (0 disables online wholesale ordering). Blank or unchanged keeps the existing size. Updates take effect only after posting.', 'Admin: online_wholesale_pack_size တွင် ၃–၁၀ ရံ (၀ ဆိုလျှင် အွန်လိုင်းလက်ကားမှာယူမှု ပိတ်ထားမည်) ဖြည့်ပါ။ အလွတ်ထားလျှင် သို့မဟုတ် မပြောင်းလျှင် မူလအတိုင်း ဖြစ်မည်။ အတည်ပြုသွင်းပြီးမှ ပြောင်းပါမည်။')
          : tr('Leave the bundle size column unchanged; only an admin may change bundle sizes.', 'တစ်တွဲပါရံ ကော်လံကို မပြောင်းပါနှင့်။ Admin သာ ပြင်နိုင်ပါသည်။')}</p>
          : <p className="bsi-muted">{tr('Older approval: create a new approval to edit bundle sizes with stock.', 'ယခင်အတည်ပြုစာရင်း ဖြစ်ပါသည်။ လက်ကျန်နှင့်အတူ တစ်တွဲပါရံပြင်ရန် စာရင်းအသစ် အတည်ပြုပါ။')}</p>}
        <div className="bsi-actions bsi-start"><button disabled={!!busy} onClick={() => download('xlsx')}><Download size={17}/>Excel (.xlsx)</button><button disabled={!!busy} onClick={() => download('csv')}><Download size={17}/>CSV (.csv)</button></div></div>}
      </section>
      {batch.can_upload && <section className="bsi-card">
        <h2>{tr('Upload completed file','ဖြည့်ပြီးသော ဖိုင်သွင်းရန်')}</h2>
        <p>{tr('Up to 2,000 SKUs and 8 MB. Upload for validation; no stock changes yet.', 'SKU ၂,၀၀၀ အထိ၊ ဖိုင် ၈ MB အထိ။ ဖိုင်စစ်ဆေးရန်သာ ဖြစ်၍ လက်ကျန် မပြောင်းလဲသေးပါ။')}</p>
        <div className="bsi-upload"><FileSpreadsheet size={27}/><input ref={fileRef} type="file" accept=".xlsx,.csv" aria-label="Stock spreadsheet" disabled={!!busy} onChange={e => { setFile(e.target.files?.[0] || null); setConfirmPost(false); }} /><button className="bsi-primary" disabled={!!busy || !file || file.size > MAX_STOCK_IMPORT_FILE} onClick={upload}><Upload size={18}/>{tr('Validate & preview','ဖိုင်စစ်ဆေး၍ ကြိုကြည့်ရန်')}</button></div>
      </section>}
      {diff.length > 0 && <section className="bsi-card">
        <div className="bsi-actions"><h2>{batch.status === 'POSTED' ? tr('Posted stock changes','သွင်းပြီးသော လက်ကျန်') : tr('Stock change preview','လက်ကျန်အပြောင်းအလဲ ကြိုကြည့်ရန်')}</h2><span className="bsi-muted">{batch.upload_name}</span></div>
        <div className="bsi-facts"><div><small>{tr('Current / before','မသွင်းမီ')}</small><strong>{count(before)}</strong></div><div><small>{tr('After posting','သွင်းပြီးနောက်')}</small><strong>{count(after)}</strong></div><div><small>{tr('Net change','တိုး / လျော့')}</small><strong className={after-before<0?'bsi-negative':'bsi-positive'}>{after-before>0?'+':''}{count(after-before)}</strong></div><div><small>{tr('Uploaded by','ဖိုင်သွင်းသူ')}</small><strong>{batch.uploaded_by}</strong></div></div>
        <div className={diff.length > 20 ? "bsi-scroll bsi-long-table" : "bsi-scroll"}><table><thead><tr><th>SKU</th><th>{labels.product}</th><th>{tr('Before','မသွင်းမီ')}</th><th>{batch.mode === 'COUNT' ? tr('Counted','ရေတွက်ရရှိ') : tr('Received','အသစ်ရရှိ')}</th><th>{tr('After','သွင်းပြီး')}</th><th>{tr('Bundle change','တစ်တွဲပါရံ ပြောင်းလဲမှု')}</th></tr></thead><tbody>{diff.map(r => <tr key={r.variant_id}><td className="bsi-sku">{r.sku}</td><td>{r.product}<small>{r.variant}</small></td><td>{count(r.before)}</td><td>{count(r.quantity)}</td><td><strong>{count(r.after)}</strong></td><td>{validPackSize(r.pack_before) && validPackSize(r.pack_after) ? <strong className="bsi-pack-change">{packLabel(r.pack_before)} → {packLabel(r.pack_after)}</strong> : '—'}</td></tr>)}</tbody></table></div>
        {packChanges > 0 && <div className="bsi-warning">{tr(`${packChanges} SKU bundle sizes will change (or have changed if posted). Quantities and prices are still per pair.`, `SKU ${packChanges} ခု၏ တစ်တွဲပါရံ ပြောင်းလဲမှု ပါဝင်ပါသည်။ အရေအတွက်နှင့် ဈေးနှုန်းသည် တစ်ရံချင်းအတိုင်း ဖြစ်ပါသည်။`)}</div>}
        {batch.status === 'STAGED' && !batch.can_post && <div className="bsi-warning">{batch.mode === 'COUNT' ? tr('An admin must review and approve these quantities before posting.','Admin က ရေတွက်ထားသော အရေအတွက်ကို စစ်ဆေးအတည်ပြုရမည်။') : tr('The uploader or an admin must post this receipt.','ဖိုင်သွင်းသူ သို့မဟုတ် Admin က လက်ကျန်သွင်းရမည်။')}</div>}
        {batch.can_post && <><label className="bsi-check"><input type="checkbox" disabled={!!busy || !!file} checked={confirmPost} onChange={e => setConfirmPost(e.target.checked)} />{tr('I reviewed all quantities and bundle changes and confirm this update.','အရေအတွက်နှင့် တစ်တွဲပါရံ ပြောင်းလဲမှုအားလုံး စစ်ဆေးပြီး အတည်ပြုပါသည်။')}</label><button className="bsi-primary" disabled={!!busy || !!file || !confirmPost} onClick={post}><CheckCircle2 size={18}/>{batch.mode === 'COUNT' ? tr('Approve & post physical count','ရေတွက်စာရင်း အတည်ပြုသွင်းရန်') : tr('Post received stock','ကုန်ရရှိစာရင်း သွင်းရန်')}</button></>}
        {batch.status === 'POSTED' && <div className="bsi-notice"><CheckCircle2 size={19}/>{tr('Posted by','သွင်းသူ')}: {batch.posted_by} · {stamp(batch.posted_at)}</div>}
      </section>}
      <section className="bsi-card"><div className="bsi-actions"><h2>{tr('Activity history','လုပ်ဆောင်မှု မှတ်တမ်း')}</h2>{batch.can_cancel && <button className="bsi-danger" disabled={!!busy} onClick={cancel}>{tr('Cancel batch','စာရင်း ပယ်ဖျက်ရန်')}</button>}</div><ul className="bsi-activity">{batch.events.map((e,i) => <li key={i}><strong>{{APPROVED:tr('Approved','အတည်ပြုပြီး'),UPLOADED:tr('Uploaded','ဖိုင်သွင်းပြီး'),POSTED:tr('Posted','လက်ကျန်သွင်းပြီး'),CANCELLED:tr('Cancelled','ပယ်ဖျက်ပြီး')}[e.action] || e.action}</strong> · {e.actor}<small>{stamp(e.created_at)}{e.details?.reason ? ' · ' + e.details.reason : ''}</small></li>)}</ul></section>
    </div>}
  </main>;
}
