import { apiError, jsonResponse, requireUser } from '../../../../lib/api.js';

export async function GET() {
  try {
    const { user, supabase } = await requireUser();
    const { data, error } = await supabase.from('memberships')
      .select('membership').eq('user_id', user.id).single();
    if (error) throw error;
    if (!data || !['free', 'paid', 'admin'].includes(data.membership)) {
      throw new Error('Membership record is missing or invalid');
    }
    return jsonResponse({ membership: data.membership });
  } catch (error) {
    return apiError(error);
  }
}
