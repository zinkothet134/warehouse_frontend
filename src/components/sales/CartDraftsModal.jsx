import React, { useEffect, useState, useRef } from 'react';
import api from '../../libs/api';
import { useLanguage } from '../../i18n/LanguageContext';

const button = { minHeight: 44, padding: '10px 16px', border: '1px solid #cbd5e1', borderRadius: 8, background: '#fff', color: '#0f172a', fontWeight: 600, cursor: 'pointer' };
const dangerButton = { ...button, background: '#b91c1c', borderColor: '#b91c1c', color: '#fff' };
const buttonRow = { display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 16 };

export default function CartDraftsModal({ onClose, onResume }) {
  const { language, t } = useLanguage();
  const tr = (en, my) => language === 'my' ? my : en;
  const [drafts, setDrafts] = useState([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(true);
  const [selected, setSelected] = useState(null);
  const [notice, setNotice] = useState('');
  const gate = useRef(false);
  const dialogRef = useRef(null);
  const cancelRef = useRef(null);
  const headingRef = useRef(null);
  const returnFocus = useRef(null);
  const restoreFocus = useRef(false);

  function errorMessage(e, fallback) {
    const detail = e.response?.data?.detail;
    return typeof detail === 'string' && detail.trim() ? detail : fallback;
  }

  async function load() {
    setBusy(true);
    setError('');
    try {
      const r = await api.get('sales/cart-drafts/');
      setDrafts(r.data);
    } catch (e) {
      setError(errorMessage(e, tr('Could not load saved carts.', 'အရောင်းမူကြမ်းစာရင်း ရယူ၍မရပါ။')));
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => { load(); }, []);

  useEffect(() => {
    if (selected && !busy) {
      cancelRef.current?.focus();
    } else if (!selected && !busy && restoreFocus.current) {
      restoreFocus.current = false;
      const previous = returnFocus.current;
      if (previous?.isConnected) previous.focus();
      else headingRef.current?.focus();
    }
  }, [selected, busy]);

  function requestRemove(d, event) {
    if (busy || gate.current) return;
    returnFocus.current = event.currentTarget;
    setError('');
    setNotice('');
    setSelected(d);
  }

  function cancelRemove() {
    if (busy || gate.current) return;
    restoreFocus.current = true;
    setSelected(null);
    setError('');
  }

  async function confirmRemove() {
    if (!selected || busy || gate.current) return;
    const d = selected;
    gate.current = true;
    setBusy(true);
    setError('');
    try {
      await api.delete(`sales/cart-drafts/${d.id}/`, { data: { revision: d.revision } });
      setDrafts(current => current.filter(item => item.id !== d.id));
      restoreFocus.current = true;
      setSelected(null);
      setNotice(tr('Draft deleted.', 'အရောင်းမူကြမ်း ဖျက်ပြီးပါပြီ။'));
    } catch (e) {
      setError(errorMessage(e, tr('Unable to delete draft. Please try again.', 'မူကြမ်းဖျက်၍မရပါ။ ပြန်စမ်းကြည့်ပါ။')));
    } finally {
      gate.current = false;
      setBusy(false);
    }
  }

  function handleKeys(event) {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      if (busy || gate.current) return;
      if (selected) cancelRemove();
      else onClose();
      return;
    }
    if (event.key !== 'Tab') return;
    const controls = Array.from(dialogRef.current?.querySelectorAll('button:not([disabled])') || []);
    if (!controls.length) { event.preventDefault(); return; }
    const first = controls[0], last = controls[controls.length - 1];
    if (event.shiftKey && (document.activeElement === first || !controls.includes(document.activeElement))) {
      event.preventDefault(); last.focus();
    } else if (!event.shiftKey && (document.activeElement === last || !controls.includes(document.activeElement))) {
      event.preventDefault(); first.focus();
    }
  }

  const customerName = d => d.snapshot.customer_name || tr('Walk-in customer', 'အမည်မသွင်းသော ဖောက်သည်');
  const quantity = d => d.snapshot.items.reduce((n, i) => n + i.quantity, 0);
  const summary = d => d.snapshot.items.map(i => `${i.name} (${i.sku}) × ${i.quantity}`).join(', ');

  return (
    <div role="presentation" style={{ position: 'fixed', inset: 0, zIndex: 1000, background: '#0f172a99', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 12 }}>
      <div ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="cart-drafts-heading" aria-describedby={selected ? 'cart-delete-description' : undefined} aria-busy={busy} onKeyDown={handleKeys} style={{ width: selected ? 'min(480px, 100%)' : 'min(680px, 100%)', maxHeight: '90dvh', overflow: 'auto', background: '#fff', color: '#0f172a', borderRadius: 16, padding: 24, boxShadow: '0 20px 60px #0f172a33' }}>
        {selected ? (
          <>
            <div aria-hidden="true" style={{ width: 48, height: 48, background: '#fee2e2', color: '#b91c1c', borderRadius: '50%', display: 'grid', placeItems: 'center' }}>
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M3 6h18M8 6V4h8v2M5 6l1 15h12l1-15M10 10v7m4-7v7" /></svg>
            </div>
            <h2 id="cart-drafts-heading" style={{ margin: '16px 0 8px' }}>{tr('Delete this draft?', 'အရောင်းမူကြမ်း ဖျက်မလား။')}</h2>
            <p id="cart-delete-description" style={{ lineHeight: 1.7 }}>{tr('This saved draft will be permanently deleted. Stock and payment records will not change.', 'ဒီမူကြမ်းကို ဖျက်ပြီးရင် ပြန်ဖွင့်လို့ မရတော့ပါ။ ကုန်လက်ကျန်နဲ့ ငွေစာရင်း မပြောင်းလဲပါ။')}</p>
            <div style={{ padding: 14, background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 10, overflowWrap: 'anywhere' }}>
              <strong>{customerName(selected)} · {t(selected.snapshot.order_type)}</strong>
              <p style={{ margin: '8px 0' }}>{quantity(selected)} {tr('items', 'ရံ')}</p>
              <div style={{ fontSize: 13, lineHeight: 1.6 }}>{summary(selected)}</div>
            </div>
            {error && <p role="alert" style={{ color: '#b91c1c', overflowWrap: 'anywhere' }}>{error}</p>}
            <div style={{ ...buttonRow, justifyContent: 'flex-end' }}>
              <button ref={cancelRef} type="button" disabled={busy} style={button} onClick={cancelRemove}>{tr('Keep draft', 'မဖျက်တော့ပါ')}</button>
              <button type="button" disabled={busy} style={dangerButton} onClick={confirmRemove}>{busy ? tr('Deleting…', 'ဖျက်နေပါသည်…') : tr('Delete draft', 'မူကြမ်းဖျက်မည်')}</button>
            </div>
          </>
        ) : (
          <>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
              <h2 id="cart-drafts-heading" ref={headingRef} tabIndex={-1} style={{ margin: 0 }}>{tr('Saved carts', 'သိမ်းထားသော အရောင်းမူကြမ်းများ')}</h2>
              <button type="button" aria-label={tr('Close', 'ပိတ်ရန်')} disabled={busy} onClick={onClose} style={button}>×</button>
            </div>
            <p style={{ lineHeight: 1.7 }}>{tr('Drafts are private to your account. No stock is reserved and no payment is recorded.', 'ကိုယ်သိမ်းထားတဲ့ မူကြမ်းတွေကိုပဲ ကြည့်နိုင်ပါသည်။ လက်ကျန်မနုတ်သေးသလို ငွေစာရင်းလည်း မသွင်းရသေးပါ။')}</p>
            {notice && <p role="status" style={{ color: '#166534' }}>{notice}</p>}
            {error && <p role="alert" style={{ color: '#b91c1c' }}>{error}</p>}
            {busy && <p role="status">{tr('Loading…', 'ရယူနေသည်…')}</p>}
            {!busy && !drafts.length && !error && <p>{tr('No saved carts.', 'မူကြမ်းမရှိသေးပါ။')}</p>}
            {drafts.map(d => (
              <div key={d.id} style={{ padding: 14, border: '1px solid #cbd5e1', borderRadius: 10, marginBottom: 10, overflowWrap: 'anywhere' }}>
                <strong>{customerName(d)} · {t(d.snapshot.order_type)}</strong>
                <p>{new Date(d.updated_at).toLocaleString()} · {quantity(d)} {tr('items', 'ရံ')}</p>
                <div style={{ fontSize: 13 }}>{summary(d)}</div>
                {Number(d.snapshot.delivery_fee)>0 && <p>{tr("Delivery fee", "ပို့ဆောင်ခ")}: {Number(d.snapshot.delivery_fee).toLocaleString("en-US",{maximumFractionDigits:2})} MMK</p>}
                <div style={buttonRow}>
                  <button type="button" disabled={busy} onClick={() => onResume(d)} style={button}>{tr('Resume cart', 'မူကြမ်း ပြန်ဖွင့်ရန်')}</button>
                  <button type="button" disabled={busy} onClick={event => requestRemove(d, event)} style={{ ...button, color: '#b91c1c', borderColor: '#fecaca' }}>{tr('Delete draft', 'မူကြမ်းဖျက်ရန်')}</button>
                </div>
              </div>
            ))}
          </>
        )}
      </div>
    </div>
  );
}
