import { HttpError } from './api-errors.js';

export async function deleteOwnAccount({ user, supabase, verifier, admin, password }) {
  if (!user.email) throw new HttpError('This account cannot be verified with a password.', 400);

  const { data, error: verificationError } = await verifier.auth.signInWithPassword({
    email: user.email,
    password
  });
  if (verificationError) {
    if (verificationError.code === 'invalid_credentials') {
      throw new HttpError('Incorrect password.', 401);
    }
    if (verificationError.status === 429) {
      throw new HttpError('Too many attempts. Please try again later.', 429);
    }
    throw verificationError;
  }

  const { error: verificationSignOutError } = await verifier.auth.signOut({ scope: 'local' });
  if (verificationSignOutError) throw verificationSignOutError;
  if (data.user?.id !== user.id) throw new HttpError('Could not verify this account.', 403);

  const { error: deletionError } = await admin.auth.admin.deleteUser(user.id);
  if (deletionError) throw deletionError;

  try {
    const { error } = await supabase.auth.signOut({ scope: 'local' });
    if (error) throw error;
    return { ok: true };
  } catch (error) {
    console.error('Account deleted, but local session cleanup failed:', error);
    return { ok: true, warning: 'Your account was deleted, but session cleanup failed. Clear this site’s browser data.' };
  }
}
