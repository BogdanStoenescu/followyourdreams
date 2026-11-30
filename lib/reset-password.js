import { HttpError } from './api-errors.js';
import { getPasswordErrors } from './password.js';

export async function resetPassword({ supabase, accessToken, refreshToken, newPassword, confirmPassword }) {
  if (typeof accessToken !== 'string' || !accessToken || typeof refreshToken !== 'string' || !refreshToken ||
      typeof newPassword !== 'string' || typeof confirmPassword !== 'string') {
    throw new HttpError('The reset link or password is invalid.');
  }
  const errors = getPasswordErrors(newPassword);
  if (errors.length) throw new HttpError(errors.join(' '));
  if (newPassword !== confirmPassword) throw new HttpError('Passwords do not match.');

  const { data: claimsData, error: claimsError } = await supabase.auth.getClaims(accessToken);
  if (claimsError) {
    if (claimsError.status && claimsError.status >= 500) throw claimsError;
    throw new HttpError('This reset link is invalid or has expired. Request a new link.');
  }
  const now = Math.floor(Date.now() / 1000);
  const methods = claimsData?.claims?.amr;
  if (!Array.isArray(methods) || !methods.some(entry =>
    entry.method === 'otp' && typeof entry.timestamp === 'number' &&
    entry.timestamp >= now - 3600 && entry.timestamp <= now + 60)) {
    throw new HttpError('This reset link is invalid or has expired. Request a new link.');
  }

  const { error: sessionError } = await supabase.auth.setSession({
    access_token: accessToken,
    refresh_token: refreshToken
  });
  if (sessionError) {
    if (sessionError.status && sessionError.status >= 500) throw sessionError;
    throw new HttpError('This reset link is invalid or has expired. Request a new link.');
  }

  const { error: updateError } = await supabase.auth.updateUser({ password: newPassword });
  if (updateError?.code === 'same_password') throw new HttpError('Choose a different password from your current password.');
  if (updateError?.code === 'weak_password') throw new HttpError('This password does not meet the security requirements. Choose a stronger password.');
  if (updateError) throw updateError;

  try {
    const { error } = await supabase.auth.signOut({ scope: 'local' });
    if (error) throw error;
  } catch (error) {
    console.error('Could not revoke password recovery session:', error);
    return { ok: true, warning: 'Your password was reset, but the recovery session could not be revoked. Contact support.' };
  }
  return { ok: true };
}
