import { createClient } from '@supabase/supabase-js';
import { deleteOwnAccount } from '../../../../lib/account-deletion.js';
import { apiError, HttpError, jsonResponse, readJson, requireSameOrigin, requireUser } from '../../../../lib/api.js';
import { getSupabaseConfig } from '../../../../lib/supabase/env.js';

export async function POST(request) {
  try {
    requireSameOrigin(request);
    const input = await readJson(request);
    if (!input || typeof input !== 'object' || Array.isArray(input) ||
        typeof input.password !== 'string' || !input.password ||
        Object.keys(input).some(key => key !== 'password')) {
      throw new HttpError('Your current password is required.');
    }

    const { supabase, user } = await requireUser();
    const { url, key } = getSupabaseConfig();
    const secretKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!secretKey) {
      throw new HttpError('Account deletion is not configured. Contact support.', 503);
    }
    const options = { auth: { persistSession: false, autoRefreshToken: false } };
    const verifier = createClient(url, key, options);
    const admin = createClient(url, secretKey, options);
    return jsonResponse(await deleteOwnAccount({ user, supabase, verifier, admin, password: input.password }));
  } catch (error) {
    return apiError(error);
  }
}
