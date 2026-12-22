import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeQuantity, wholeQuantity, pairQuantity } from '../src/libs/viberOrderMath.js';

test('accepts explicit Burmese and Arabic pair counts', () => {
  assert.equal(normalizeQuantity('၁၈'), '18');
  assert.equal(pairQuantity({quantity:'၁၈', unit:'pairs'}),18);
});
test('bundle size must be explicit', () => {
  assert.equal(pairQuantity({quantity:'၃',unit:'bundles',bundleSize:'၆'}),18);
  assert.equal(pairQuantity({quantity:'3',unit:'bundles',bundleSize:''}),null);
});
test('rejects invalid or excessive quantities', () => {
  for (const input of ['','0','-1','1.5','1,000','100001','5e2']) assert.equal(wholeQuantity(input),null);
  assert.equal(pairQuantity({quantity:'1000',unit:'bundles',bundleSize:'101'}),null);
});
