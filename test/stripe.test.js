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

test('resolves configured plans only', async () => {
  const { resolvePlan, membershipUpdateFromCheckout } = await import('../lib/stripe.js');
  const env = { STRIPE_PRICE_LIFETIME: 'price_l', STRIPE_PRICE_MONTHLY: 'price_m' };
  assert.deepEqual(resolvePlan('lifetime', env), { plan: 'lifetime', priceId: 'price_l', mode: 'payment' });
  assert.equal(resolvePlan('monthly', env).mode, 'subscription');
  assert.equal(resolvePlan('yearly', env), null);
  assert.equal(resolvePlan('toString', env), null);
  const session = { mode: 'payment', payment_status: 'paid', client_reference_id: 'u1', customer: 'cus_1' };
  assert.equal(membershipUpdateFromCheckout(session).update.subscription_status, 'lifetime');
  assert.equal(membershipUpdateFromCheckout({ ...session, payment_status: 'unpaid' }), null);
  assert.equal(membershipUpdateFromCheckout({ ...session, mode: 'subscription' }), null);
});
