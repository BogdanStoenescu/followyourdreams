import { createHmac, timingSafeEqual } from 'node:crypto';
import { HttpError } from './api-errors.js';

const API = 'https://api.stripe.com/v1';
const PAID_STATUSES = new Set(['active', 'trialing', 'past_due']);

export const PLANS = {
  monthly: { label: '1 month', env: 'STRIPE_PRICE_MONTHLY', mode: 'subscription' },
  quarterly: { label: '3 months', env: 'STRIPE_PRICE_3_MONTHS', mode: 'subscription' },
  semiannual: { label: '6 months', env: 'STRIPE_PRICE_6_MONTHS', mode: 'subscription' },
  yearly: { label: '12 months', env: 'STRIPE_PRICE_12_MONTHS', mode: 'subscription' },
  lifetime: { label: 'Lifetime', env: 'STRIPE_PRICE_LIFETIME', mode: 'payment' }
};

export function getStripeConfig() {
  const { STRIPE_SECRET_KEY: secretKey, STRIPE_WEBHOOK_SECRET: webhookSecret } = process.env;
  return { secretKey, webhookSecret };
}

export function resolvePlan(plan, env = process.env) {
  if (!Object.hasOwn(PLANS, plan)) return null;
  const priceId = env[PLANS[plan].env];
  return priceId ? { plan, priceId, mode: PLANS[plan].mode } : null;
}

export function membershipUpdateFromCheckout(session) {
  if (session.mode !== 'payment' || session.payment_status !== 'paid' || !session.client_reference_id) return null;
  return {
    userId: session.client_reference_id,
    update: {
      membership: 'paid',
      stripe_customer_id: typeof session.customer === 'string' ? session.customer : session.customer?.id ?? null,
      stripe_subscription_id: null,
      subscription_status: 'lifetime',
      current_period_end: null
    }
  };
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
