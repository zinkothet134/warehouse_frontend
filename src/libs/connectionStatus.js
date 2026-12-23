// One tenant-local connection state for the whole frontend. No automatic
// resubmission of business operations, and no credentials or payloads stored.
const online = () => typeof navigator === 'undefined' || navigator.onLine !== false;
const unavailable = new Set(['offline', 'unreachable', 'timeout', 'server']);
export const isConnectionProblem = status => unavailable.has(status);

export function classifyConnectionError(error, isOnline = online()) {
  if (!error || error.code === 'ERR_CANCELED' || error.__CANCEL__) return null;
  const status = error.response?.status;
  if (status === 408 || error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT') {
    return isOnline ? 'timeout' : 'offline';
  }
  if (status >= 500 && status <= 599) return 'server';
  if (!error.response && (error.request || error.code === 'ERR_NETWORK')) return isOnline ? 'unreachable' : 'offline';
  return null;
}

export function isBusinessWrite(config = {}) {
  if (!['post', 'put', 'patch', 'delete'].includes(String(config.method || '').toLowerCase())) return false;
  // Login/refresh are not stock, payment, sale or catalog writes.
  return !/(?:^|\/)accounts\/(?:login|token\/refresh)\/?(?:\?|$|\/)/i.test(String(config.url || ''));
}

// Receipts are only confirmed by an order ID. For uncertain responses it
// is safer to review the order history than to send another non-idempotent POST.
export function requiresCheckoutReview(error) {
  return Boolean(error?.response?.data?.completed_order) ||
    ![400, 401, 403, 404, 422].includes(error?.response?.status);
}

export function shouldEndSession(refreshError) {
  // Expired/invalid refresh credentials can require login. An outage, rate
  // limit or misconfigured endpoint must not discard the user's session/cart.
  return [400, 401, 403].includes(refreshError?.response?.status);
}

export function createConnectionMonitor(isOnline = online) {
  let state = { status: isOnline() ? 'idle' : 'offline', checking: false, unconfirmedWrite: false };
  let revision = 0;
  let active = null;
  const listeners = new Set();
  function update(patch) {
    const next = { ...state, ...patch };
    if (Object.keys(next).every(k => next[k] === state[k])) return;
    state = next;
    listeners.forEach(fn => fn());
  }
  function fail(status, unconfirmedWrite = false) {
    revision += 1;
    update({ status, unconfirmedWrite: state.unconfirmedWrite || unconfirmedWrite });
  }
  return {
    getSnapshot: () => state,
    subscribe: fn => { listeners.add(fn); return () => listeners.delete(fn); },
    offline: () => fail('offline'),
    reportFailure(error, write = isBusinessWrite(error?.config)) {
      const status = classifyConnectionError(error, isOnline());
      if (status) fail(status, write);
      return status;
    },
    beginCheck() {
      if (!isOnline()) { fail('offline'); return null; }
      if (active) return null;
      active = { revision };
      update({ checking: true });
      return active;
    },
    finishCheck(ticket, ok, error) {
      if (ticket !== active || !active) return;
      active = null;
      // Ignore an outdated check when a new failure happened during the probe.
      if (ticket.revision !== revision) { update({ checking: false }); return; }
      if (!ok || !isOnline()) {
        fail(!isOnline() ? 'offline' : classifyConnectionError(error, true) || 'server');
        update({ checking: false });
        return;
      }
      update({ status: isConnectionProblem(state.status) || state.unconfirmedWrite ? 'restored' : 'idle', checking: false });
    },
    dismissRestored() {
      if (state.status === 'restored') update({ status: 'idle', unconfirmedWrite: false });
    },
  };
}

export const connectionMonitor = createConnectionMonitor();
