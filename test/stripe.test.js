import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { membershipUpdateFromSubscription, verifyStripeSignature } from '../lib/stripe.js';

const sign = (payload, secret, t) => `t=${t},v1=${createHmac('sha256', secret).update(`${t}.${payload}`).digest('hex')}`;

test('verifies Stripe signatures and rejects tampering or stale timestamps', () => {
  const now = 1_800_000_000_000;
  const t = now / 1000;
  assert.equal(verifyStripeSignature('{}', sign('{}', 's', t), 's', now), true);
  assert.equal(verifyStripeSignature('{"x":1}', sign('{}', 's', t), 's', now), false);
  assert.equal(verifyStripeSignature('{}', sign('{}', 'other', t), 's', now), false);
  assert.equal(verifyStripeSignature('{}', sign('{}', 's', t - 1000), 's', now), false);
  assert.equal(verifyStripeSignature('{}', null, 's', now), false);
});

test('maps subscription status to membership', () => {
  const base = { id: 'sub_1', customer: 'cus_1', current_period_end: 1_800_000_000 };
  assert.equal(membershipUpdateFromSubscription({ ...base, status: 'active' }).membership, 'paid');
  assert.equal(membershipUpdateFromSubscription({ ...base, status: 'canceled' }).membership, 'free');
  assert.equal(membershipUpdateFromSubscription({ ...base, status: 'unpaid' }).membership, 'free');
});
