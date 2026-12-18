import { apiError, HttpError, jsonResponse, requireSameOrigin, requireUser } from '../../../../lib/api.js';
import { getStripeConfig, stripePost } from '../../../../lib/stripe.js';

export async function POST(request) {
  try {
    requireSameOrigin(request);
    const { secretKey } = getStripeConfig();
    if (!secretKey) throw new HttpError('Payments are not configured.', 503);
    const { supabase, user } = await requireUser();
    const { data, error } = await supabase.from('memberships')
      .select('stripe_customer_id').eq('user_id', user.id).single();
    if (error) throw error;
    if (!data.stripe_customer_id) throw new HttpError('No billing account found.', 404);
    const session = await stripePost('/billing_portal/sessions', {
      customer: data.stripe_customer_id,
      return_url: `${new URL(request.url).origin}/account`
    }, secretKey);
    return jsonResponse({ url: session.url });
  } catch (error) {
    return apiError(error);
  }
}
