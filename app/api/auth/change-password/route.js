import { createClient } from '@supabase/supabase-js';
import { apiError, HttpError, jsonResponse, readJson, requireSameOrigin, requireUser } from '../../../../lib/api.js';
import { changePassword } from '../../../../lib/change-password.js';
import { getSupabaseConfig } from '../../../../lib/supabase/env.js';

export async function POST(request) {
  try {
    requireSameOrigin(request);
    const input = await readJson(request);
    if (!input || typeof input !== 'object' || Array.isArray(input) ||
        Object.keys(input).some(key => !['currentPassword', 'newPassword', 'confirmPassword'].includes(key))) {
      throw new HttpError('Invalid password change request.');
    }
    const { user } = await requireUser();
    const { url, key } = getSupabaseConfig();
    const verifier = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
    return jsonResponse(await changePassword({ user, verifier, ...input }));
  } catch (error) {
    return apiError(error);
  }
}
