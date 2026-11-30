import { apiError, jsonResponse, readJson, requireSameOrigin, HttpError } from '../../../../lib/api.js';
import { createSupabaseServerClient } from '../../../../lib/supabase/server.js';
import { getPasswordErrors } from '../../../../lib/password.js';

export async function POST(request) {
  try {
    requireSameOrigin(request);
    const input = await readJson(request);
    if (!input || typeof input !== 'object' || Array.isArray(input) ||
        typeof input.email !== 'string' || typeof input.password !== 'string' ||
        typeof input.confirmPassword !== 'string' ||
        Object.keys(input).some(key => !['email', 'password', 'confirmPassword'].includes(key))) {
      throw new HttpError('Email, password and password confirmation are required');
    }
    const passwordErrors = getPasswordErrors(input.password);
    if (passwordErrors.length) throw new HttpError(passwordErrors.join(' '));
    if (input.password !== input.confirmPassword) throw new HttpError('Passwords do not match.');
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.auth.signUp({
      email: input.email,
      password: input.password,
      options: { emailRedirectTo: new URL('/auth/confirm', request.url).toString() }
    });
    if (error) {
      if (error.status >= 400 && error.status < 500) {
        throw new HttpError('Could not create account. Check the email and password, then try again.', 400);
      }
      throw error;
    }
    return jsonResponse({ ok: true, needsConfirmation: !data.session });
  } catch (error) {
    return apiError(error);
  }
}
