import { createClient } from '@supabase/supabase-js';
import { membershipUpdateFromCheckout, membershipUpdateFromSubscription, getStripeConfig, verifyStripeSignature } from '../../../../lib/stripe.js';

export const runtime = 'nodejs';

const SUBSCRIPTION_EVENTS = new Set([
  'customer.subscription.created', 'customer.subscription.updated', 'customer.subscription.deleted'
]);

export async function POST(request) {
  const { webhookSecret } = getStripeConfig();
  const { NEXT_PUBLIC_SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: serviceKey } = process.env;
  if (!webhookSecret || !url || !serviceKey) return Response.json({ error: 'Not configured' }, { status: 503 });

  const payload = await request.text();
  if (!verifyStripeSignature(payload, request.headers.get('stripe-signature'), webhookSecret)) {
    return Response.json({ error: 'Invalid signature' }, { status: 400 });
  }
  let event;
  try {
    event = JSON.parse(payload);
  } catch {
    return Response.json({ error: 'Invalid payload' }, { status: 400 });
  }
  const isCheckout = event.type === 'checkout.session.completed';
  if (!isCheckout && !SUBSCRIPTION_EVENTS.has(event.type)) return Response.json({ received: true });

  try {
    const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
    if (isCheckout) {
      const lifetime = membershipUpdateFromCheckout(event.data.object);
      if (lifetime) {
        const { error } = await admin.from('memberships').update(lifetime.update)
          .eq('user_id', lifetime.userId).neq('membership', 'admin');
        if (error) throw error;
      }
      return Response.json({ received: true });
    }
    const subscription = event.data.object;
    const update = membershipUpdateFromSubscription(subscription);
    // Lifetime purchases are never changed by subscription events.
    let query = admin.from('memberships').update(update).neq('membership', 'admin')
      .or('subscription_status.is.null,subscription_status.neq.lifetime');
    const userId = subscription.metadata?.user_id;
    query = userId ? query.eq('user_id', userId) : query.eq('stripe_customer_id', update.stripe_customer_id);
    // A late event for an old subscription must not downgrade a newer one.
    if (update.membership === 'free') query = query.or(`stripe_subscription_id.is.null,stripe_subscription_id.eq.${subscription.id}`);
    const { error } = await query;
    if (error) throw error;
    return Response.json({ received: true });
  } catch {
    console.error('Stripe webhook processing failed');
    return Response.json({ error: 'Processing failed' }, { status: 500 });
  }
}
