import { createClient } from '@supabase/supabase-js';
import { apiError, HttpError, jsonResponse, readJson, requireSameOrigin } from '../../../../lib/api.js';
import { getSupabaseConfig } from '../../../../lib/supabase/env.js';

export async function POST(request) {
  try {
    requireSameOrigin(request);
    const input = await readJson(request);
    if (!input || typeof input !== 'object' || Array.isArray(input) ||
        typeof input.email !== 'string' || !input.email.trim() || input.email.length > 320 ||
        Object.keys(input).some(key => key !== 'email')) {
      throw new HttpError('A valid email address is required.');
    }
    const { url, key } = getSupabaseConfig();
    const supabase = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false, flowType: 'implicit' }
    });
    const { error } = await supabase.auth.resetPasswordForEmail(input.email.trim(), {
      redirectTo: new URL('/auth/reset-password', request.url).toString()
    });
    if (error && error.code !== 'user_not_found') {
      if (error.status === 429) throw new HttpError('Too many requests. Please try again later.', 429);
      throw error;
    }
    return jsonResponse({ ok: true });
  } catch (error) {
    return apiError(error);
  }
}
