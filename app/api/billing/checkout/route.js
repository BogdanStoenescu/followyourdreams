import { apiError, HttpError, jsonResponse, readJson, requireSameOrigin, requireUser } from '../../../../lib/api.js';
import { getStripeConfig, resolvePlan, stripePost } from '../../../../lib/stripe.js';

export async function POST(request) {
  try {
    requireSameOrigin(request);
    const input = await readJson(request);
    const selected = resolvePlan(input?.plan);
    if (!selected) throw new HttpError('Choose a valid plan.');
    const { secretKey } = getStripeConfig();
    if (!secretKey) throw new HttpError('Payments are not configured.', 503);
    const { supabase, user } = await requireUser();
    const { data, error } = await supabase.from('memberships')
      .select('membership, stripe_customer_id').eq('user_id', user.id).single();
    if (error) throw error;
    if (data.membership !== 'free') throw new HttpError('Your account already has full access.', 409);

    const origin = new URL(request.url).origin;
    const session = await stripePost('/checkout/sessions', {
      mode: selected.mode,
      line_items: { 0: { price: selected.priceId, quantity: 1 } },
      client_reference_id: user.id,
      ...(data.stripe_customer_id
        ? { customer: data.stripe_customer_id }
        : { customer_email: user.email, ...(selected.mode === 'payment' ? { customer_creation: 'always' } : {}) }),
      ...(selected.mode === 'subscription' ? { subscription_data: { metadata: { user_id: user.id } } } : {}),
      success_url: `${origin}/account?billing=success`,
      cancel_url: `${origin}/account?billing=cancelled`
    }, secretKey);
    return jsonResponse({ url: session.url });
  } catch (error) {
    return apiError(error);
  }
}
