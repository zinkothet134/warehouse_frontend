import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyConnectionError, isBusinessWrite, shouldEndSession, requiresCheckoutReview, createConnectionMonitor } from './connectionStatus.js';

test('distinguishes offline, timeout, server and normal API errors', () => {
  assert.equal(classifyConnectionError({code:'ERR_NETWORK'},false),'offline');
  assert.equal(classifyConnectionError({code:'ERR_NETWORK'},true),'unreachable');
  assert.equal(classifyConnectionError({code:'ECONNABORTED'},true),'timeout');
  assert.equal(classifyConnectionError({response:{status:408}},true),'timeout');
  for (const status of [500,502,503,504]) assert.equal(classifyConnectionError({response:{status}},true),'server');
  for (const status of [400,401,403,404,409,429]) assert.equal(classifyConnectionError({response:{status}},true),null);
  assert.equal(classifyConnectionError({code:'ERR_CANCELED'},false),null);
  assert.equal(classifyConnectionError(new Error('local coding error'),true),null);
});

test('authentication is not a business write and outages do not expire sessions', () => {
  for (const url of ['accounts/login/','https://api.example.test/api/accounts/token/refresh/','accounts/login/refresh/']) {
    assert.equal(isBusinessWrite({method:'post',url}),false);
  }
  assert.equal(isBusinessWrite({method:'post',url:'sales/orders/'}),true);
  assert.equal(isBusinessWrite({method:'patch',url:'products/variants/1/'}),true);
  assert.equal(isBusinessWrite({method:'get',url:'sales/orders/'}),false);
  assert.equal(shouldEndSession({code:'ERR_NETWORK'}),false);
  for (const status of [404,429,500,502,503,504]) assert.equal(shouldEndSession({response:{status}}),false);
  for (const status of [400,401,403]) assert.equal(shouldEndSession({response:{status}}),true);
});

test('recovery requires successful check; unknown writes survive it until acknowledged', () => {
  let isOnline = true;
  const m = createConnectionMonitor(() => isOnline);
  m.reportFailure({code:'ERR_NETWORK',config:{method:'post',url:'sales/orders/'}});
  assert.equal(m.getSnapshot().status,'unreachable');
  assert.equal(m.getSnapshot().unconfirmedWrite,true);
  let ticket = m.beginCheck();
  assert.equal(m.beginCheck(),null);
  m.finishCheck(ticket,false,{response:{status:503}});
  assert.equal(m.getSnapshot().status,'server');
  assert.equal(m.getSnapshot().unconfirmedWrite,true);
  ticket = m.beginCheck();
  m.finishCheck(ticket,true);
  assert.equal(m.getSnapshot().status,'restored');
  assert.equal(m.getSnapshot().unconfirmedWrite,true);
  m.dismissRestored();
  assert.equal(m.getSnapshot().status,'idle');
  assert.equal(m.getSnapshot().unconfirmedWrite,false);
  isOnline = false;
  m.offline();
  assert.equal(m.beginCheck(),null);
  assert.equal(m.getSnapshot().status,'offline');
  isOnline = true;
  m.finishCheck(m.beginCheck(),true);
  assert.equal(m.getSnapshot().status,'restored');
});

test('stale probe cannot overwrite a newer failure or canceled requests', () => {
  const m = createConnectionMonitor(() => true);
  m.reportFailure({code:'ERR_NETWORK'});
  const t = m.beginCheck();
  m.reportFailure({response:{status:503},config:{method:'post',url:'inventory/receive/'}});
  m.finishCheck(t,true);
  assert.equal(m.getSnapshot().status,'server');
  assert.equal(m.getSnapshot().unconfirmedWrite,true);
  assert.equal(m.getSnapshot().checking,false);
  m.reportFailure({code:'ERR_CANCELED'});
  assert.equal(m.getSnapshot().status,'server');
});

test('checkout requires review after ambiguous failure, not known rejection', () => {
  for (const status of [400,401,403,404,422]) assert.equal(requiresCheckoutReview({response:{status}}),false);
  for (const status of [408,409,429,500,502,503,504]) assert.equal(requiresCheckoutReview({response:{status}}),true);
  assert.equal(requiresCheckoutReview({code:'ERR_NETWORK'}),true);
  assert.equal(requiresCheckoutReview(new Error('missing order ID')),true);
  assert.equal(requiresCheckoutReview({response:{status:400,data:{completed_order:1}}}),true);
});
