import { apiError, jsonResponse } from '../../../../lib/api.js';
import { isMissingAuthSession } from '../../../../lib/api-errors.js';
import { createSupabaseServerClient } from '../../../../lib/supabase/server.js';

export async function GET() {
  try {
    const supabase = await createSupabaseServerClient();
    const { data: { user }, error } = await supabase.auth.getUser();
    if (error && !isMissingAuthSession(error)) throw error;
    return jsonResponse({ signedIn: Boolean(user) });
  } catch (error) {
    return apiError(error);
  }
}
