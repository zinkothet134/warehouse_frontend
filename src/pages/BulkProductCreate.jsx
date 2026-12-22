import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { jwtDecode } from 'jwt-decode';
import { PackagePlus, FileSpreadsheet, Download, Upload, RefreshCw, CheckCircle2, ArrowLeft, Copy } from 'lucide-react';
import api from '../libs/api';
import { useLanguage } from '../i18n/LanguageContext';
import '../assets/common/BulkStockImport.css';
import '../assets/common/BulkProductCreate.css';

const base = 'products/bulk-create/';
const amount = n => Number(n).toLocaleString('en-US', { maximumFractionDigits: 2 });
const date = n => n ? new Date(n).toLocaleString() : '—';
const detail = (e, fallback) => typeof e.response?.data?.detail === 'string' ? e.response.data.detail : fallback;

export default function BulkProductCreate() {
  const { language } = useLanguage();
  let role = '';
  try { role = jwtDecode(localStorage.getItem('access') || '').role; } catch { /* API authorizes all requests. */ }
  if (!['ADMIN', 'WAREHOUSE'].includes(role)) {
    return <main className="bsi-page"><h1>Bulk Product Creation</h1><p role="alert">{language === 'my' ? 'စီမံသူနှင့် ဂိုဒေါင်ဝန်ထမ်းအတွက်သာ ဖြစ်ပါသည်။' : 'Admin or warehouse access required.'}</p></main>;
  }
  return <Workspace admin={role === 'ADMIN'} />;
}

function Workspace({ admin }) {
  const { language } = useLanguage();
  const tr = (en, my) => language === 'my' ? my : en;
  const [tab, setTab] = useState('list');
  const [batches, setBatches] = useState([]);
  const [batch, setBatch] = useState(null);
  const [options, setOptions] = useState(null);
  const [reference, setReference] = useState('');
  const [query, setQuery] = useState('');
  const [file, setFile] = useState(null);
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const gate = useRef(false);

  useEffect(() => {
    let active = true;
    api.get(base + 'batches/').then(({ data }) => { if (active) setBatches(data); })
      .catch(e => { if (active) setError(detail(e, 'Could not load product import history.')); });
    return () => { active = false; };
  }, []);

  const run = async (label, work) => {
    if (gate.current) return;
    gate.current = true; setBusy(label); setError(''); setNotice('');
    try { await work(); }
    catch (e) { setError(detail(e, tr('Request failed. Refresh and try again.', 'လုပ်ဆောင်ချက် မအောင်မြင်ပါ။ ပြန်စစ်ပြီး ထပ်စမ်းပါ။'))); }
    finally { gate.current = false; setBusy(''); }
  };
  const reload = async () => {
    const { data } = await api.get(base + 'batches/', { params: { reference: query } });
    setBatches(data);
  };
  const path = id => base + 'batches/' + id + '/';
  const show = data => {
    setBatch(data); setTab('list'); setConfirmed(false);
    setBatches(old => [data, ...old.filter(b => b.id !== data.id)].slice(0, 100));
  };
  const open = id => run('open', async () => { const { data } = await api.get(path(id)); show(data); });
  const loadOptions = async () => {
    setOptions(null);
    const { data } = await api.get(base + 'options/');
    setOptions(data);
  };
  const newImport = () => {
    setTab('new'); setBatch(null); setError(''); setNotice(''); setConfirmed(false);
    run('options', loadOptions);
  };
  const download = kind => run('download', async () => {
    await loadOptions();
    // Download from the tenant API; do not build headers from cached client data.
    let data;
    try {
      ({ data } = await api.get(base + 'template/', { params: { kind }, responseType: 'blob' }));
    } catch (e) {
      if (e.response?.data instanceof Blob) {
        try { e.response.data = JSON.parse(await e.response.data.text()); } catch { /* Default error message. */ }
      }
      throw e;
    }
    const url = URL.createObjectURL(data);
    const a = document.createElement('a'); a.href = url; a.download = 'new-products.' + kind;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 30000);
  });
  const submit = () => run('submit', async () => {
    if (!reference.trim() || !file) return;
    const form = new FormData(); form.append('reference', reference.trim()); form.append('file', file);
    const { data } = await api.post(base + 'batches/', form);
    setFile(null); setReference(''); show(data);
    setNotice(tr('Submitted for admin review. No product or stock has been created.', 'စီမံသူ စစ်ဆေးရန် တင်ပြီးပါပြီ။ ပစ္စည်းနှင့် လက်ကျန် မဖန်တီးရသေးပါ။'));
  });
  const approve = () => {
    if (!batch?.can_approve || !confirmed) return;
    if (!window.confirm(tr('Create all reviewed products and variants now? This does not receive stock.', 'စစ်ဆေးထားသော ပစ္စည်းနှင့် မျိုးကွဲအားလုံးကို ဖန်တီးမလား။ လက်ကျန်မသွင်းသေးပါ။'))) return;
    run('approve', async () => {
      const { data } = await api.post(path(batch.id) + 'approve/', { review_version: batch.review_version, confirmed: true });
      show(data); setNotice(tr('Products were created. Receive their quantities in Bulk Stock Import.', 'ပစ္စည်းအသစ် ဖန်တီးပြီးပါပြီ။ ကုန်လက်ကျန် အစုလိုက်သွင်းရန် စာမျက်နှာတွင် အရေအတွက် သွင်းပါ။'));
    });
  };
  const cancel = () => {
    const reason = window.prompt(tr('Reason for cancellation:', 'ပယ်ဖျက်ရသည့် အကြောင်းရင်း:'));
    if (!reason?.trim()) return;
    run('cancel', async () => {
      const { data } = await api.post(path(batch.id) + 'cancel/', { reason: reason.trim(), confirmed: true });
      show(data); setNotice(tr('Batch cancelled. No products were created.', 'စာရင်း ပယ်ဖျက်ပြီးပါပြီ။ ပစ္စည်း မဖန်တီးထားပါ။'));
    });
  };
  const status = value => <span className={'bsi-status bpc-' + value.toLowerCase()}>{({
    REVIEW: tr('Admin review pending', 'စီမံသူ အတည်ပြုရန်'),
    CREATED: tr('Created', 'ပစ္စည်းဖန်တီးပြီး'),
    CANCELLED: tr('Cancelled', 'ပယ်ဖျက်ပြီး'),
  })[value] || value}</span>;
  const warningLabel = warning => ({
    'Wholesale price below cost': tr('Wholesale price below cost', 'လက်ကားဈေးသည် ဝယ်ဈေးထက် နည်းနေသည်'),
    'Retail price below cost': tr('Retail price below cost', 'လက်လီဈေးသည် ဝယ်ဈေးထက် နည်းနေသည်'),
    'Retail price below wholesale': tr('Retail price below wholesale', 'လက်လီဈေးသည် လက်ကားဈေးထက် နည်းနေသည်'),
    'Zero purchase cost': tr('Zero purchase cost', 'ဝယ်ဈေး သုညဖြစ်နေသည်'),
  })[warning] || warning;
  const codes = batch?.created_rows?.map(r => r.sku).join('\n') || '';
  return <main className="bsi-page bpc-page">
    <header className="bsi-heading"><div className="bsi-heading-icon"><PackagePlus size={27}/></div><div>
      <h1>{tr('Bulk Product Creation', 'ပစ္စည်းအသစ် အစုလိုက်ဖန်တီးရန်')}</h1>
      <p>{tr('Register new products and variants from Excel or CSV after admin approval.', 'ပစ္စည်းအသစ်နှင့် မျိုးကွဲများကို Excel သို့မဟုတ် CSV မှ စီမံသူ အတည်ပြုပြီး ဖန်တီးပါ။')}</p>
    </div></header>
    <nav className="bsi-tabs">
      <button disabled={!!busy} className={tab === 'list' ? 'active' : ''} onClick={() => { setTab('list'); setBatch(null); setNotice(''); setError(''); run('list', reload); }}><FileSpreadsheet size={18}/>{tr('Import history','သွင်းထားသောစာရင်း')}</button>
      <button disabled={!!busy} className={tab === 'new' ? 'active' : ''} onClick={newImport}><PackagePlus size={18}/>{tr('New product import','ပစ္စည်းစာရင်းအသစ်')}</button>
    </nav>
    {error && <div className="bsi-error" role="alert">{error}</div>}
    {notice && <div className="bsi-notice" role="status"><CheckCircle2 size={18}/>{notice}</div>}
    {busy && <p role="status">{tr('Working…', 'လုပ်ဆောင်နေပါသည်…')}</p>}

    {tab === 'new' && <div className="bsi-stack">
      <section className="bsi-card">
        <h2>{tr('Prepare product spreadsheet', 'ပစ္စည်းစာရင်း ဖိုင်ပြင်ဆင်ရန်')}</h2>
        <p>{tr('Use one row per SKU / variant. Repeat the same product name, brand, category and description for variants of one new product. Leave SKU and barcode blank to generate internal codes.', 'SKU / မျိုးကွဲ တစ်ခုလျှင် တစ်ကြောင်း ဖြည့်ပါ။ ပစ္စည်းတစ်မျိုးတည်း၏ မျိုးကွဲများအတွက် အမည်၊ အမှတ်တံဆိပ်၊ အမျိုးအစားနှင့် ဖော်ပြချက် တူရပါမည်။ SKU နှင့် barcode ကို အလိုအလျောက် ထုတ်ရန် ကွက်လပ်ထားပါ။')}</p>
        <div className="bsi-actions bsi-start"><button disabled={!!busy} onClick={() => download('xlsx')}><Download size={17}/>Excel (.xlsx)</button><button disabled={!!busy} onClick={() => download('csv')}><Download size={17}/>CSV (.csv)</button></div>
        <div className="bsi-hint">{tr('Each template uses this business’s configured variant columns. Enter existing values directly under each attribute; leave unused cells blank. Download a fresh template after changing variant settings. No stock quantities are included.', 'ဖိုင်ပုံစံတွင် ယခုဆိုင်၏ မျိုးကွဲအမည်များအလိုက် ကော်လံများ ပါဝင်ပါမည်။ သက်ဆိုင်ရာ ကော်လံတွင် ရှိပြီးသား တန်ဖိုးကို တိုက်ရိုက်ဖြည့်ပါ။ မသုံးလျှင် အလွတ်ထားပါ။ မျိုးကွဲသတ်မှတ်ချက် ပြောင်းလဲပါက ဖိုင်ပုံစံအသစ် ပြန်ယူပါ။ လက်ကျန်အရေအတွက် မပါဝင်ပါ။')}</div>
        <details><summary>{tr('Available catalog options','ရှိပြီးသား အမျိုးအစားနှင့် မျိုးကွဲတန်ဖိုးများ')}</summary>
          {!options ? <button disabled={!!busy} onClick={() => run('options', loadOptions)}><RefreshCw size={16}/>{tr('Load options','စာရင်းယူရန်')}</button> :
            <div className="bpc-options">
              <div><strong>{tr('Brands','အမှတ်တံဆိပ်')}</strong><p>{options.brands.join(' · ') || '—'}</p></div>
              <div><strong>{tr('Categories','အမျိုးအစား')}</strong><p>{options.categories.join(' · ') || '—'}</p></div>
              {options.attributes.map((a,i) => <div key={i}><strong>{a.name}</strong><p>{a.values.join(' · ') || '—'}</p></div>)}
            </div>}
          <div className="bsi-actions bsi-start"><button disabled={!!busy} onClick={() => run('options', loadOptions)}><RefreshCw size={16}/>{tr('Refresh options','မျိုးကွဲစာရင်း ပြန်ယူရန်')}</button><Link className="bpc-link" to="/products/attributes">{tr('Brands & Categories','အမှတ်တံဆိပ်နှင့် အမျိုးအစား')}</Link><Link className="bpc-link" to="/variants">{tr('Product Variant','ပစ္စည်းမျိုးကွဲ')}</Link></div>
        </details>
        <details><summary>{tr('Spreadsheet columns','ဖိုင်အတွင်း ဖြည့်ရမည့် အချက်အလက်များ')}</summary>
          <div className="bsi-scroll"><table><thead><tr><th>{tr('Column','ကော်လံ')}</th><th>{tr('Example / instruction','ဥပမာ / ဖြည့်နည်း')}</th></tr></thead><tbody>
            {[
              ['product_name', 'New sandal design'], ['brand', tr('Existing brand name (required)','ရှိပြီးသား အမှတ်တံဆိပ် (လိုအပ်)')],
              ['category', tr('Existing category name (required)','ရှိပြီးသား အမျိုးအစား (လိုအပ်)')],
              ['description', tr('Optional, identical for all variants','ရွေးချယ်ဖြည့်ရန်၊ မျိုးကွဲအားလုံး တူညီရမည်')],
              ...(options?.attributes || []).map(a => [a.column || a.name, a.values.join(' / ') || tr('No configured values; leave blank','တန်ဖိုး မသတ်မှတ်ရသေးပါ၊ အလွတ်ထားပါ')]),
              ['sku / barcode', tr('Optional text; blank = automatic','စာသားအဖြစ် ဖြည့်ပါ၊ အလွတ် = အလိုအလျောက်')],
              ['cost_price / wholesale_price / retail_price', '5000 / 7000 / 8500'],
            ].map(([name,example]) => <tr key={name}><td className="bsi-sku">{name}</td><td>{example}</td></tr>)}
          </tbody></table></div>
          {!options && <p>{tr('Load catalog options to see the current variant columns.', 'မျိုးကွဲကော်လံများ ကြည့်ရန် မျိုးကွဲစာရင်းကို ပြန်ယူပါ။')}</p>}
          <p>{tr('Variant names that overlap standard or legacy headers use the prefix “Attribute:”. Set up missing values in Product Variant first. Earlier templates remain supported.', 'ပုံသေကော်လံအမည်နှင့် တူသော မျိုးကွဲအမည်များရှေ့တွင် “Attribute:” ပါမည်။ မရှိသေးသော တန်ဖိုးများကို ပစ္စည်းမျိုးကွဲ စာမျက်နှာတွင် အရင်သတ်မှတ်ပါ။ ယခင်ဖိုင်ပုံစံများကိုလည်း သုံးနိုင်ပါသည်။')}</p>
        </details>
      </section>
      <section className="bsi-card">
        <h2>{tr('Submit for approval','အတည်ပြုရန် စာရင်းတင်ရန်')}</h2>
        <label>{tr('Unique import reference','စာရင်းအမှတ်')}<input maxLength={80} value={reference} placeholder="NEW-2026-001" disabled={!!busy} onChange={e => setReference(e.target.value)}/></label>
        <p>{tr('Maximum 200 variant rows and 2 MB. No formulas, no existing product updates.', 'မျိုးကွဲ ၂၀၀ ကြောင်း၊ ဖိုင် ၂ MB အထိ။ Formula မသုံးပါနှင့်။ ရှိပြီးသားပစ္စည်းများ မပြင်ပါ။')}</p>
        <div className="bsi-upload"><FileSpreadsheet size={25}/><input type="file" accept=".xlsx,.csv" aria-label="Product spreadsheet" disabled={!!busy} onChange={e => setFile(e.target.files?.[0] || null)}/><button className="bsi-primary" disabled={!!busy || !reference.trim() || !file || file.size > 2*1024*1024} onClick={submit}><Upload size={17}/>{tr('Validate & submit','စစ်ဆေး၍ စာရင်းတင်ရန်')}</button></div>
      </section>
    </div>}

    {tab === 'list' && !batch && <section className="bsi-card">
      <h2>{tr(admin ? 'All product imports' : 'My product imports', admin ? 'ပစ္စည်းသွင်းစာရင်းအားလုံး' : 'မိမိတင်ထားသော စာရင်းများ')}</h2>
      <form className="bsi-toolbar" onSubmit={e => { e.preventDefault(); run('list', reload); }}><input value={query} placeholder={tr('Search reference','စာရင်းအမှတ်ဖြင့် ရှာပါ')} disabled={!!busy} onChange={e => setQuery(e.target.value)}/><button disabled={!!busy}><RefreshCw size={17}/>{tr('Search / refresh','ရှာရန် / ပြန်ယူရန်')}</button></form>
      {batches.length ? <div className="bsi-scroll"><table><thead><tr><th>{tr('Reference','စာရင်းအမှတ်')}</th><th>{tr('Products / SKUs','ပစ္စည်း / SKU')}</th><th>{tr('Submitted by','တင်သွင်းသူ')}</th><th>{tr('Status','အခြေအနေ')}</th><th></th></tr></thead><tbody>{batches.map(b => <tr key={b.id}><td className="bsi-sku">{b.reference}</td><td>{b.product_count} / {b.row_count}</td><td>{b.submitted_by}<small>{date(b.submitted_at)}</small></td><td>{status(b.status)}</td><td><button disabled={!!busy} onClick={() => open(b.id)}>{tr('Open','ဖွင့်ရန်')}</button></td></tr>)}</tbody></table></div> : <p className="bsi-empty">{tr('No product imports yet. Start a new import.', 'စာရင်းမရှိသေးပါ။ စာရင်းအသစ် တင်နိုင်ပါသည်။')}</p>}
    </section>}

    {tab === 'list' && batch && <div className="bsi-stack">
      <div className="bsi-actions"><button disabled={!!busy} onClick={() => { setBatch(null); setNotice(''); run('list', reload); }}><ArrowLeft size={17}/>{tr('Back to imports','စာရင်းများသို့')}</button><button disabled={!!busy} onClick={() => open(batch.id)}><RefreshCw size={17}/>{tr('Refresh','ပြန်ယူရန်')}</button></div>
      <section className="bsi-card">
        <div className="bsi-actions"><h2>{batch.reference}</h2>{status(batch.status)}</div>
        <div className="bsi-facts"><div><small>{tr('New products','ပစ္စည်းအသစ်')}</small><strong>{batch.product_count}</strong></div><div><small>{tr('Variants / SKUs','မျိုးကွဲ / SKU')}</small><strong>{batch.row_count}</strong></div><div><small>{tr('Submitted by','တင်သွင်းသူ')}</small><strong>{batch.submitted_by}</strong></div><div><small>{tr('Source file','မူရင်းဖိုင်')}</small><strong className="bpc-filename">{batch.source_name}</strong></div></div>
        <h3>{tr('Product and price review','ပစ္စည်းနှင့် ဈေးနှုန်း စစ်ဆေးရန်')}</h3>
        <div className="bsi-scroll"><table className="bpc-review-table"><thead><tr><th>{tr('Row','အတန်း')}</th><th>{tr('Product / attributes','ပစ္စည်း / မျိုးကွဲ')}</th><th>SKU / Barcode</th>{admin && <th>{tr('Cost','ဝယ်ဈေး')}</th>}<th>{tr('Wholesale','လက်ကား')}</th><th>{tr('Retail','လက်လီ')}</th></tr></thead>
          <tbody>{batch.rows.map(r => <tr key={r.row_number}><td>{r.row_number}</td><td><strong>{r.product_name}</strong><small>{r.brand} · {r.category}</small><small>{r.attributes.map(a => a.name + ': ' + a.value).join(' · ') || tr('Standard','ပုံမှန်')}</small>{r.description && <small>{r.description}</small>}{admin && r.warnings?.length > 0 && <small className="bpc-price-warning">{r.warnings.map(warningLabel).join(' · ')}</small>}</td><td className="bsi-sku">{r.sku}<small>{r.barcode}</small></td>{admin && <td>{amount(r.cost_price)}</td>}<td>{amount(r.wholesale_price)}</td><td>{amount(r.retail_price)}</td></tr>)}</tbody>
        </table></div>
        {batch.status === 'REVIEW' && !admin && <div className="bsi-warning">{tr('Awaiting admin approval. Nothing has been added to the catalog yet.', 'စီမံသူ အတည်ပြုရန် စောင့်ဆိုင်းနေပါသည်။ ပစ္စည်းစာရင်း မပြောင်းလဲသေးပါ။')}</div>}
        {batch.can_approve && <><div className="bsi-hint">{tr('Correct mistakes by cancelling this batch and uploading a corrected file with a new reference. Approval creates all rows together, with no stock quantities.', 'အမှားရှိပါက စာရင်းကို ပယ်ဖျက်ပြီး စာရင်းအမှတ်အသစ်ဖြင့် ပြန်တင်ပါ။ အတည်ပြုပါက စာရင်းတစ်ခုလုံးကို ဖန်တီးမည်။ ကုန်လက်ကျန် မသွင်းပါ။')}</div><label className="bsi-check"><input type="checkbox" checked={confirmed} disabled={!!busy} onChange={e => setConfirmed(e.target.checked)}/>{tr('I reviewed all product details, prices and codes and approve creating these new products.', 'ပစ္စည်းအချက်အလက်၊ ဈေးနှုန်းနှင့် ကုဒ်များကို စစ်ဆေးပြီး ဖန်တီးရန် အတည်ပြုပါသည်။')}</label><div className="bsi-actions"><button className="bsi-primary" disabled={!!busy || !confirmed} onClick={approve}><CheckCircle2 size={17}/>{tr('Approve & create products','အတည်ပြု၍ ပစ္စည်းဖန်တီးရန်')}</button><button className="bsi-danger" disabled={!!busy} onClick={cancel}>{tr('Cancel batch','စာရင်းပယ်ဖျက်ရန်')}</button></div></>}
        {batch.resolved_at && <p>{tr('Resolved by','ဆောင်ရွက်သူ')}: {batch.resolved_by} · {date(batch.resolved_at)} {batch.resolution_note}</p>}
      </section>
      {batch.status === 'CREATED' && <section className="bsi-card">
        <h2>{tr('Receive stock for the new products','ပစ္စည်းအသစ်များ၏ ကုန်လက်ကျန်သွင်းရန်')}</h2>
        <p>{tr('Copy the new SKU list into Bulk Stock Import. Approve the stock batch, then upload received quantities.', 'SKU စာရင်းကို ကူး၍ ကုန်လက်ကျန် အစုလိုက်သွင်းရန် စာမျက်နှာတွင် ထည့်ပါ။ အတည်ပြုပြီး ရရှိသော အရေအတွက် ဖြည့်၍ သွင်းပါ။')}</p>
        <textarea rows={Math.min(batch.row_count, 7)} aria-label="Created SKU list" readOnly value={codes}/>
        <div className="bsi-actions bsi-start"><button disabled={!!busy} onClick={() => run('copy', async () => { await navigator.clipboard.writeText(codes); setNotice(tr('SKU list copied.', 'SKU စာရင်း ကူးပြီးပါပြီ။')); })}><Copy size={17}/>{tr('Copy SKUs','SKU ကူးရန်')}</button><Link className="bpc-link" to="/inventory/bulk-import">{tr('Open Bulk Stock Import','ကုန်လက်ကျန် အစုလိုက်သွင်းရန်')}</Link><Link className="bpc-link" to="/products">{tr('View catalog','ပစ္စည်းစာရင်း ကြည့်ရန်')}</Link></div>
      </section>}
    </div>}
  </main>;
}
