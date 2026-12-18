import { apiError, HttpError, jsonResponse, requireSameOrigin, requireUser } from '../../../../lib/api.js';
import { getStripeConfig, stripePost } from '../../../../lib/stripe.js';

export async function POST(request) {
  try {
    requireSameOrigin(request);
    const { secretKey, priceId } = getStripeConfig();
    if (!secretKey || !priceId) throw new HttpError('Payments are not configured.', 503);
    const { supabase, user } = await requireUser();
    const { data, error } = await supabase.from('memberships')
      .select('membership, stripe_customer_id').eq('user_id', user.id).single();
    if (error) throw error;
    if (data.membership !== 'free') throw new HttpError('Your account already has full access.', 409);

    const origin = new URL(request.url).origin;
    const session = await stripePost('/checkout/sessions', {
      mode: 'subscription',
      line_items: { 0: { price: priceId, quantity: 1 } },
      client_reference_id: user.id,
      ...(data.stripe_customer_id ? { customer: data.stripe_customer_id } : { customer_email: user.email }),
      subscription_data: { metadata: { user_id: user.id } },
      success_url: `${origin}/account?billing=success`,
      cancel_url: `${origin}/account?billing=cancelled`
    }, secretKey);
    return jsonResponse({ url: session.url });
  } catch (error) {
    return apiError(error);
  }
}
