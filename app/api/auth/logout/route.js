import { apiError, jsonResponse, requireSameOrigin } from '../../../../lib/api.js';
import { createSupabaseServerClient } from '../../../../lib/supabase/server.js';

export async function POST(request) {
  try {
    requireSameOrigin(request);
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
    return jsonResponse({ ok: true });
  } catch (error) {
    return apiError(error);
  }
}
