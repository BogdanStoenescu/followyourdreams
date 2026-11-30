import { verifyCurrentPassword } from './verify-password.js';

export async function deleteOwnAccount({ user, supabase, verifier, admin, password }) {
  await verifyCurrentPassword({ user, verifier, password });
  const { error: verificationSignOutError } = await verifier.auth.signOut({ scope: 'local' });
  if (verificationSignOutError) throw verificationSignOutError;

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
