import { useEffect } from 'react';
import { AlertCircle, CheckCircle2, RefreshCw, WifiOff } from 'lucide-react';
import { useLanguage } from '../../i18n/LanguageContext';
import { connectionMonitor, isConnectionProblem } from '../../libs/connectionStatus';
import { checkBackendConnection } from '../../libs/api';
import { useConnectionStatus } from '../../libs/useConnectionStatus';
import '../../assets/common/ConnectionNotice.css';

export default function ConnectionNotice({ login = false }) {
  const { t } = useLanguage();
  const state = useConnectionStatus();

  useEffect(() => {
    const onOffline = () => connectionMonitor.offline();
    const onOnline = () => { void checkBackendConnection(); };
    if (navigator.onLine === false) onOffline();
    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);
    return () => {
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
    };
  }, []);

  useEffect(() => {
    if (!isConnectionProblem(state.status)) return;
    // No healthy-state polling. Only a safe, read-only probe during an outage,
    // and only while the tab is visible. Manual check is also available.
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible' && navigator.onLine !== false) {
        void checkBackendConnection();
      }
    }, 30000);
    return () => clearInterval(timer);
  }, [state.status]);

  useEffect(() => {
    if (state.status !== 'restored' || state.unconfirmedWrite) return;
    const timer = setTimeout(() => connectionMonitor.dismissRestored(), 8000);
    return () => clearTimeout(timer);
  }, [state.status, state.unconfirmedWrite]);

  if (state.status === 'idle') return null;

  const restored = state.status === 'restored';
  const title = {
    offline: 'No internet connection',
    timeout: 'Server response timed out',
    unreachable: 'Cannot connect to the POS server',
    server: 'The POS server could not complete a request',
    restored: 'Server connection check successful',
  }[state.status];
  const instruction = restored
    ? (login ? 'You can try signing in again.' : 'Retry any failed data loads. Your page has not been reloaded.')
    : state.status === 'offline'
      ? 'Check Wi-Fi or mobile data, then check the connection again.'
      : 'Check your internet connection. If it is working, the server may be temporarily unavailable. Please wait and try the connection check again.';
  const Icon = restored ? CheckCircle2 : state.status === 'offline' ? WifiOff : AlertCircle;

  return <section className={'connection-notice ' + (restored && !state.unconfirmedWrite ? 'connection-ok' : 'connection-warning')}
    role={restored && !state.unconfirmedWrite ? 'status' : 'alert'}>
    <Icon className="connection-icon" size={23} aria-hidden="true" />
    <div className="connection-copy">
      <strong>{t(title)}</strong>
      <p>{t(instruction)}</p>
      {!login && state.unconfirmedWrite && <p className="connection-caution">{t('A save or payment request may already have reached the server. Check the relevant records before repeating it. Do not submit the same transaction twice.')}</p>}
      {!login && !restored && !state.unconfirmedWrite && <p>{t('Keep this page open. Changes that need the server may not be saved until the connection returns.')}</p>}
      {!restored && !login && <small>{t('Contact your business administrator if the problem continues.')}</small>}
    </div>
    <div className="connection-actions">
      {restored
        ? <button type="button" onClick={() => connectionMonitor.dismissRestored()}>{t('Dismiss connection notice')}</button>
        : <button type="button" disabled={state.checking} onClick={() => void checkBackendConnection()}>
          <RefreshCw size={16} aria-hidden="true" className={state.checking ? 'connection-spin' : undefined} />
          {t(state.checking ? 'Checking connection…' : 'Check connection')}
        </button>}
    </div>
  </section>;
}
