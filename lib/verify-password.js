import { HttpError } from './api-errors.js';

export async function verifyCurrentPassword({ user, verifier, password }) {
  if (!user.email) throw new HttpError('This account cannot be verified with a password.', 400);

  const { data, error } = await verifier.auth.signInWithPassword({ email: user.email, password });
  if (error) {
    if (error.code === 'invalid_credentials') throw new HttpError('Incorrect password.', 401);
    if (error.status === 429) throw new HttpError('Too many attempts. Please try again later.', 429);
    throw error;
  }

  if (data.user?.id !== user.id) {
    const { error: signOutError } = await verifier.auth.signOut({ scope: 'local' });
    if (signOutError) throw signOutError;
    throw new HttpError('Could not verify this account.', 403);
  }
}
