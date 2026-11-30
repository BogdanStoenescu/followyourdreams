import { apiError, HttpError, jsonResponse, readJson, requireSameOrigin } from '../../../../lib/api.js';
import { createSupabaseServerClient } from '../../../../lib/supabase/server.js';

export async function POST(request) {
  try {
    requireSameOrigin(request);
    const input = await readJson(request);
    if (!input || typeof input !== 'object' || Array.isArray(input) ||
        typeof input.email !== 'string' || typeof input.password !== 'string' ||
        Object.keys(input).some(key => !['email', 'password'].includes(key))) {
      throw new HttpError('Email and password are required');
    }
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.auth.signInWithPassword({ email: input.email, password: input.password });
    if (error) {
      if (error.status >= 400 && error.status < 500) throw new HttpError('Invalid email or password', 401);
      throw error;
    }
    return jsonResponse({ ok: true });
  } catch (error) {
    return apiError(error);
  }
}
