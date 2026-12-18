import { createHmac, timingSafeEqual } from 'node:crypto';
import { HttpError } from './api-errors.js';

const API = 'https://api.stripe.com/v1';
const PAID_STATUSES = new Set(['active', 'trialing', 'past_due']);

export function getStripeConfig() {
  const { STRIPE_SECRET_KEY: secretKey, STRIPE_PRICE_ID: priceId, STRIPE_WEBHOOK_SECRET: webhookSecret } = process.env;
  return { secretKey, priceId, webhookSecret };
}

function flatten(values, prefix = '', out = new URLSearchParams()) {
  for (const [key, value] of Object.entries(values)) {
    if (value === undefined || value === null) continue;
    const name = prefix ? `${prefix}[${key}]` : key;
    if (typeof value === 'object') flatten(value, name, out);
    else out.append(name, String(value));
  }
  return out;
}

export async function stripePost(path, values, secretKey) {
  const response = await fetch(`${API}${path}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${secretKey}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: flatten(values),
    signal: AbortSignal.timeout(10000)
  });
  const result = await response.json();
  if (!response.ok) {
    console.error('Stripe request failed:', result.error?.type, result.error?.message);
    throw new HttpError('Payment provider error. Try again later.', 502);
  }
  return result;
}

export function verifyStripeSignature(payload, header, secret, now = Date.now(), toleranceSeconds = 300) {
  if (!header || !secret) return false;
  const parts = header.split(',').map(part => part.split('='));
  const timestamp = parts.find(([key]) => key === 't')?.[1];
  const signatures = parts.filter(([key]) => key === 'v1').map(([, value]) => value);
  if (!timestamp || !signatures.length || Math.abs(now / 1000 - Number(timestamp)) > toleranceSeconds) return false;
  const expected = createHmac('sha256', secret).update(`${timestamp}.${payload}`).digest();
  return signatures.some(signature => {
    const actual = Buffer.from(signature, 'hex');
    return actual.length === expected.length && timingSafeEqual(actual, expected);
  });
}

export function membershipUpdateFromSubscription(subscription) {
  const periodEnd = subscription.current_period_end ?? subscription.items?.data?.[0]?.current_period_end;
  return {
    membership: PAID_STATUSES.has(subscription.status) ? 'paid' : 'free',
    stripe_customer_id: typeof subscription.customer === 'string' ? subscription.customer : subscription.customer?.id,
    stripe_subscription_id: subscription.id,
    subscription_status: subscription.status,
    current_period_end: periodEnd ? new Date(periodEnd * 1000).toISOString() : null
  };
}
