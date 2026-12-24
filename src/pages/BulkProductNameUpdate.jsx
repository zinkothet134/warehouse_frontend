import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { jwtDecode } from 'jwt-decode';
import { ArrowLeft, Download, FileSpreadsheet, PencilLine, RefreshCw, Upload, CheckCircle2 } from 'lucide-react';
import api from '../libs/api';
import { useLanguage } from '../i18n/LanguageContext';
import { NAME_UPDATE_BASE as base, validNameFile, checkedNameBatch, checkNameTemplate, saveNameTemplate } from '../libs/productNameUpdate';
import '../assets/common/BulkStockImport.css';
import '../assets/common/BulkProductNameUpdate.css';

const stamp = value => value ? new Date(value).toLocaleString() : '—';
const num = value => Number(value).toLocaleString('en-US');
const path = id => base + 'batches/' + id + '/';

export default function BulkProductNameUpdate() {
  const { language } = useLanguage();
  const tr = (en, my) => language === 'my' ? my : en;
  let admin = false;
  try { admin = jwtDecode(localStorage.getItem('access') || '').role === 'ADMIN'; } catch { /* invalid session */ }
  if (!admin) return <main className="bsi-page"><h1>{tr('Bulk product name update','ကုန်ပစ္စည်းအမည် အစုလိုက်ပြင်ရန်')}</h1><p role="alert">{tr('Business administrator access required.','ဆိုင်၏ စီမံသူသာ အသုံးပြုနိုင်ပါသည်။')}</p><Link to="/products">{tr('Back to products','ပစ္စည်းစာရင်းသို့')}</Link></main>;
  return <NameUpdateWorkspace />;
}

function NameUpdateWorkspace() {
  const { language } = useLanguage();
  const tr = (en, my) => language === 'my' ? my : en;
  const [history, setHistory] = useState([]);
  const [batch, setBatch] = useState(null);
  const [search, setSearch] = useState('');
  const [file, setFile] = useState(null);
  const [confirmed, setConfirmed] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const gate = useRef(false);
  const fileRef = useRef(null);
  const errorText = async e => {
    let data = e.response?.data;
    if (data instanceof Blob) {
      try { data = JSON.parse(await data.text()); } catch { data = null; }
    }
    const fallback = tr('Unable to complete the request. Check the connection and try again.', 'လုပ်ဆောင်၍မရပါ။ ချိတ်ဆက်မှုကို စစ်ဆေးပြီး ထပ်စမ်းပါ။');
    if (e.response?.status === 403) return tr('Business administrator access required.', 'ဆိုင်၏ စီမံသူသာ အသုံးပြုနိုင်ပါသည်။');
    const detail = typeof data?.detail === 'string' ? data.detail : '';
    if (language !== 'my') return detail || fallback;
    // Keep exact server row/P-code diagnostics available, with a Burmese summary.
    if (e.response?.status === 409) return tr('', 'စာရင်းပြောင်းလဲသွားခြင်း သို့မဟုတ် Server အလုပ်များနေခြင်း ဖြစ်နိုင်ပါသည်။ စာရင်းပြန်ဖွင့်၍ စစ်ဆေးပါ။') + (detail ? ' (' + detail + ')' : '');
    if (e.response?.status === 400) return tr('', 'ဖိုင် သို့မဟုတ် အချက်အလက်များ မမှန်ကန်ပါ။ မူရင်းဖိုင်ကို စစ်ဆေးပါ။') + (detail ? ' (' + detail + ')' : '');
    return fallback;
  };
  const setFromBatch = data => {
    const b = checkedNameBatch(data);
    setBatch(b); setConfirmed(false); setUncertain(false);
    setHistory(old => [b, ...old.filter(x => x.id !== b.id)].slice(0, 50));
  };
  const readHistory = async () => {
    const { data } = await api.get(base + 'batches/');
    if (!Array.isArray(data)) throw new Error('Invalid history.');
    setHistory(data.map(b => checkedNameBatch(b, false)));
  };
  useEffect(() => {
    let live = true;
    api.get(base + 'batches/').then(({ data }) => {
      if (live) {
        if (!Array.isArray(data)) throw new Error('Invalid history.');
        setHistory(data.map(b => checkedNameBatch(b, false)));
      }
    }).catch(() => { if (live) setError(tr('Could not load name update history.','အမည်ပြင်ဆင်မှု မှတ်တမ်းရယူ၍မရပါ။')); });
    return () => { live = false; };
    // Initial load only; subsequent refresh uses the selected language.
  }, []);
  const run = async (key, work, mutation = false) => {
    if (gate.current) return;
    gate.current = true; setBusy(key); setError(''); setNotice('');
    try { await work(); }
    catch (e) {
      setError(await errorText(e));
      if (mutation) { setUncertain(true); setConfirmed(false); }
    } finally { gate.current = false; setBusy(''); }
  };
  const clearFile = () => { setFile(null); if (fileRef.current) fileRef.current.value = ''; };
  const download = kind => run('download', async () => {
    const { data } = await api.get(base + 'template/', { params: { kind, search: search.trim() }, responseType: 'blob' });
    saveNameTemplate(await checkNameTemplate(data, kind), kind);
    setNotice(tr('Template downloaded. Edit only new_name.', 'ဖိုင်ရယူပြီးပါပြီ။ new_name ကော်လံတွင်သာ အမည်အသစ် ပြင်ပါ။'));
  });
  const upload = () => {
    if (!validNameFile(file)) return;
    run('upload', async () => {
      const form = new FormData(); form.append('file', file);
      const { data } = await api.post(base + 'batches/', form);
      setFromBatch(data); clearFile();
      setNotice(tr('Review ready. No product names have changed yet.', 'စစ်ဆေးရန် စာရင်းရရှိပါပြီ။ ပစ္စည်းအမည်များ မပြောင်းရသေးပါ။'));
    });
  };
  const open = id => run('open', async () => {
    const { data } = await api.get(path(id)); setFromBatch(data); clearFile();
  });
  const approve = () => {
    if (!batch || batch.status !== 'REVIEW' || !confirmed || uncertain) return;
    if (!window.confirm(tr('Update the reviewed product names now?','စစ်ဆေးထားသော ပစ္စည်းအမည်အသစ်များကို ယခု သိမ်းမလား။'))) return;
    run('approve', async () => {
      const { data } = await api.post(path(batch.id) + 'approve/', { confirmed: true, review_version: batch.review_version });
      setFromBatch(data);
      setNotice(tr('Product names updated successfully.', 'ပစ္စည်းအမည်များ အောင်မြင်စွာ ပြောင်းလဲပြီးပါပြီ။'));
    }, true);
  };
  const cancel = () => {
    if (!batch || batch.status !== 'REVIEW' || uncertain) return;
    if (!window.confirm(tr('Cancel this pending name update?','မအတည်ပြုရသေးသော အမည်ပြင်ဆင်မှုစာရင်းကို ပယ်ဖျက်မလား။'))) return;
    run('cancel', async () => {
      const { data } = await api.post(path(batch.id) + 'cancel/', { confirmed: true });
      setFromBatch(data); setNotice(tr('Batch cancelled. No names changed.', 'စာရင်းပယ်ဖျက်ပြီးပါပြီ။ အမည်များ မပြောင်းပါ။'));
    }, true);
  };
  const status = s => <span className={'bsi-status ' + (s === 'APPLIED' ? 'bsi-posted' : s === 'CANCELLED' ? 'bsi-cancelled' : '')}>{({REVIEW:tr('Review pending','အတည်ပြုရန်ကျန်'),APPLIED:tr('Updated','ပြင်ဆင်ပြီး'),CANCELLED:tr('Cancelled','ပယ်ဖျက်ပြီး')})[s]}</span>;
  const fileInvalid = file && !validNameFile(file);

  return <main className="bsi-page bpn-page">
    <header className="bsi-heading"><div className="bsi-heading-icon"><PencilLine size={27}/></div><div><h1>{tr('Bulk product name update','ကုန်ပစ္စည်းအမည် အစုလိုက်ပြင်ရန်')}</h1><p>{tr('Rename existing products using Excel or CSV without changing SKUs, stock, prices or photos.','SKU၊ လက်ကျန်၊ ဈေးနှုန်းနှင့် ဓာတ်ပုံများ မပြောင်းဘဲ Excel သို့မဟုတ် CSV ဖြင့် ပစ္စည်းအမည် ပြင်ဆင်ပါ။')}</p></div></header>
    <Link className="bpn-back" to="/products"><ArrowLeft size={17}/>{tr('Back to products','ပစ္စည်းစာရင်းသို့')}</Link>
    {error && <div className="bsi-error" role="alert">{error}</div>}
    {notice && <div className="bsi-notice" role="status"><CheckCircle2 size={18}/>{notice}</div>}
    {busy && <p role="status" className="bsi-working">{tr('Working…','လုပ်ဆောင်နေပါသည်…')}</p>}

    <section className="bsi-card">
      <h2>{tr('Download existing product list','ရှိပြီးသား ပစ္စည်းစာရင်း ရယူရန်')}</h2>
      <label>{tr('Filter (optional)','စစ်ထုတ်ရန် (မဖြည့်လည်းရပါသည်)')}<input value={search} disabled={!!busy} maxLength={100} onChange={e => setSearch(e.target.value)} placeholder={tr('Product name, brand, category or P-code','ပစ္စည်းအမည်၊ အမှတ်တံဆိပ်၊ အမျိုးအစား၊ P-code')}/></label>
      <div className="bsi-actions bsi-start"><button type="button" disabled={!!busy} onClick={() => download('xlsx')}><Download size={17}/>Excel (.xlsx)</button><button type="button" disabled={!!busy} onClick={() => download('csv')}><Download size={17}/>CSV (.csv)</button></div>
      <div className="bsi-hint">{tr('Leave the search blank to export every active product (one row per product, up to 2,000). Fill only new_name. Leave it blank to keep that name unchanged. Do not edit codes, existing details or verification.','ရှိပြီးသား အသုံးပြုနေသော ပစ္စည်းအားလုံး ရယူရန် ရှာဖွေစာသား အလွတ်ထားပါ (ပစ္စည်းတစ်ခုလျှင် တစ်ကြောင်း၊ ၂,၀၀၀ အထိ)။ new_name ကော်လံတွင်သာ အမည်အသစ်ဖြည့်ပါ။ မပြောင်းလိုပါက အလွတ်ထားပါ။ ပစ္စည်းကုဒ်၊ မူရင်းအချက်အလက်နှင့် verification မပြောင်းပါနှင့်။')}</div>
    </section>
    <section className="bsi-card">
      <h2>{tr('Upload completed file','ဖြည့်ပြီးသောဖိုင် တင်ရန်')}</h2>
      <p>{tr('Excel or UTF-8 CSV, up to 8 MB. Upload only prepares a preview.','Excel သို့မဟုတ် UTF-8 CSV ဖိုင်၊ ၈ MB အထိ။ ဖိုင်တင်ပြီး စစ်ဆေးရန်သာ ဖြစ်ပါသည်။')}</p>
      <div className="bsi-upload"><FileSpreadsheet size={27}/><input type="file" aria-label={tr('Product name update file','အမည်ပြင်ဆင်ရန်ဖိုင်')} ref={fileRef} accept=".xlsx,.csv" disabled={!!busy} onChange={e => {setFile(e.target.files?.[0] || null);setBatch(null);setConfirmed(false);setUncertain(false);setError('');setNotice('');}}/><button className="bsi-primary" disabled={!!busy || !validNameFile(file)} onClick={upload}><Upload size={17}/>{tr('Validate & preview','ဖိုင်စစ်ဆေး၍ ကြိုကြည့်ရန်')}</button></div>
      {fileInvalid && <div className="bsi-error" role="alert">{tr('Choose a nonempty .xlsx or .csv file up to 8 MB.','၈ MB အောက် Excel သို့မဟုတ် CSV ဖိုင် ရွေးပါ။')}</div>}
    </section>
    {batch && <section className="bsi-card">
      <div className="bsi-actions"><h2>{tr('Name changes','အမည်ပြောင်းလဲမှုစာရင်း')}</h2>{status(batch.status)}</div>
      <div className="bsi-facts"><div><small>{tr('File','ဖိုင်')}</small><strong>{batch.source_name}</strong></div><div><small>{tr('Products in file','ဖိုင်ပါ ပစ္စည်း')}</small><strong>{num(batch.source_row_count)}</strong></div><div><small>{tr('Names to update','ပြောင်းလဲမည့် အမည်')}</small><strong>{num(batch.changed_count)}</strong></div><div><small>{tr('Unchanged','မပြောင်းမည့် အမည်')}</small><strong>{num(batch.source_row_count-batch.changed_count)}</strong></div></div>
      <div className="bsi-scroll bsi-long-table"><table className="bpn-preview"><thead><tr><th>P-code</th><th>{tr('Brand / category','အမှတ်တံဆိပ် / အမျိုးအစား')}</th><th>{tr('Previous name','အမည်ဟောင်း')}</th><th>{tr('New name','အမည်အသစ်')}</th></tr></thead><tbody>{batch.rows.map(r => <tr key={r.product_id}><td className="bsi-sku">{r.product_code}</td><td>{r.brand || '—'}<small>{r.category || '—'}</small></td><td>{r.current_name}</td><td className="bpn-new-name">{r.new_name}</td></tr>)}</tbody></table></div>
      {uncertain && <div className="bsi-warning" role="alert">{tr('The result is uncertain. Refresh the saved batch before continuing.','လုပ်ဆောင်ချက် ရလဒ် မသေချာပါ။ ဆက်မလုပ်မီ စာရင်းပြန်ယူပြီး စစ်ဆေးပါ။')}</div>}
      {batch.status === 'REVIEW' && <><label className="bsi-check"><input type="checkbox" checked={confirmed} disabled={!!busy || uncertain} onChange={e => setConfirmed(e.target.checked)}/>{tr('I reviewed every new name and approve updating these products only.','အမည်အသစ်အားလုံးကို စစ်ဆေးပြီး ဤပစ္စည်းများ၏ အမည်များသာ ပြင်ဆင်ရန် အတည်ပြုပါသည်။')}</label><div className="bsi-actions bsi-start"><button className="bsi-primary" disabled={!!busy || !confirmed || uncertain} onClick={approve}><CheckCircle2 size={17}/>{tr('Approve name update','အမည်ပြောင်းလဲမှု အတည်ပြုရန်')}</button><button className="bsi-danger" disabled={!!busy || uncertain} onClick={cancel}>{tr('Cancel batch','စာရင်း ပယ်ဖျက်ရန်')}</button><button disabled={!!busy} onClick={() => open(batch.id)}><RefreshCw size={17}/>{tr('Refresh status','အခြေအနေ ပြန်စစ်ရန်')}</button></div></>}
      {batch.status === 'APPLIED' && <div className="bsi-notice"><CheckCircle2 size={18}/>{tr('Updated by','ပြင်ဆင်သူ')}: {batch.resolved_by} · {stamp(batch.resolved_at)}</div>}
    </section>}
    <section className="bsi-card">
      <div className="bsi-actions"><h2>{tr('Recent name update history','မကြာသေးမီ အမည်ပြင်ဆင်မှု မှတ်တမ်း')}</h2><button disabled={!!busy} onClick={() => run('history',readHistory)}><RefreshCw size={17}/>{tr('Refresh','အသစ်ပြန်ယူရန်')}</button></div>
      {history.length ? <div className="bsi-scroll"><table><thead><tr><th>{tr('File','ဖိုင်')}</th><th>{tr('Changed','ပြင်ဆင်မှု')}</th><th>{tr('Status','အခြေအနေ')}</th><th>{tr('Date','ရက်စွဲ')}</th><th></th></tr></thead><tbody>{history.map(b => <tr key={b.id}><td>{b.source_name}<small>{b.submitted_by}</small></td><td>{num(b.changed_count)}</td><td>{status(b.status)}</td><td>{stamp(b.submitted_at)}</td><td><button disabled={!!busy} onClick={() => open(b.id)}>{tr('Open','ဖွင့်ရန်')}</button></td></tr>)}</tbody></table></div> : <p className="bsi-empty">{tr('No name updates yet.','အမည်ပြင်ဆင်မှု စာရင်း မရှိသေးပါ။')}</p>}
    </section>
  </main>;
}
