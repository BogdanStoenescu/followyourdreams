import { createClient } from '@supabase/supabase-js';
import { apiError, HttpError, jsonResponse, readJson, requireSameOrigin } from '../../../../lib/api.js';
import { resetPassword } from '../../../../lib/reset-password.js';
import { getSupabaseConfig } from '../../../../lib/supabase/env.js';

export async function POST(request) {
  try {
    requireSameOrigin(request);
    const input = await readJson(request);
    if (!input || typeof input !== 'object' || Array.isArray(input) ||
        Object.keys(input).some(key => !['accessToken', 'refreshToken', 'newPassword', 'confirmPassword'].includes(key))) {
      throw new HttpError('Invalid password reset request.');
    }
    const { url, key } = getSupabaseConfig();
    const supabase = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
    });
    return jsonResponse(await resetPassword({ supabase, ...input }));
  } catch (error) {
    return apiError(error);
  }
}
