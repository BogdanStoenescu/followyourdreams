import { HttpError } from './api-errors.js';
import { getPasswordErrors } from './password.js';
import { verifyCurrentPassword } from './verify-password.js';

export async function changePassword({ user, verifier, currentPassword, newPassword, confirmPassword }) {
  if (typeof currentPassword !== 'string' || !currentPassword ||
      typeof newPassword !== 'string' || typeof confirmPassword !== 'string') {
    throw new HttpError('Current password, new password and confirmation are required.');
  }
  const errors = getPasswordErrors(newPassword);
  if (errors.length) throw new HttpError(errors.join(' '));
  if (newPassword !== confirmPassword) throw new HttpError('Passwords do not match.');
  if (newPassword === currentPassword) throw new HttpError('Choose a password different from your current password.');

  await verifyCurrentPassword({ user, verifier, password: currentPassword });
  let updated = false;
  try {
    const { error } = await verifier.auth.updateUser({ password: newPassword });
    if (error?.code === 'same_password') throw new HttpError('Choose a password different from your current password.');
    if (error?.code === 'weak_password') throw new HttpError('This password does not meet the security requirements. Choose a stronger password.');
    if (error) throw error;
    updated = true;
  } finally {
    try {
      const { error } = await verifier.auth.signOut({ scope: 'local' });
      if (error) throw error;
    } catch (error) {
      console.error('Could not revoke password verification session:', error);
      if (updated) return { ok: true, warning: 'Your password was changed, but the verification session could not be revoked. Contact support.' };
    }
  }
  return { ok: true };
}
