import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deleteOwnAccount } from '../lib/account-deletion.js';

function setup() {
  const calls = [];
  const user = { id: 'current-user', email: 'user@example.test' };
  const verifier = { auth: {
    signInWithPassword: async credentials => {
      calls.push(['verify', credentials]);
      return { data: { user }, error: null };
    },
    signOut: async () => { calls.push(['revoke-verification']); return { error: null }; }
  } };
  const admin = { auth: { admin: {
    deleteUser: async id => { calls.push(['delete', id]); return { error: null }; }
  } } };
  const supabase = { auth: {
    signOut: async () => { calls.push(['clear-session']); return { error: null }; }
  } };
  return { user, verifier, admin, supabase, password: 'example-password', calls };
}

test('deletes only the authenticated user after password verification and clears the session', async () => {
  const context = setup();
  assert.deepEqual(await deleteOwnAccount(context), { ok: true });
  assert.deepEqual(context.calls, [
    ['verify', { email: 'user@example.test', password: 'example-password' }],
    ['revoke-verification'],
    ['delete', 'current-user'],
    ['clear-session']
  ]);
});

test('rejects invalid passwords and verified identities belonging to another account', async () => {
  const invalid = setup();
  invalid.verifier.auth.signInWithPassword = async () => ({
    error: { code: 'invalid_credentials', status: 400 }
  });
  await assert.rejects(deleteOwnAccount(invalid), { message: 'Incorrect password.', status: 401 });
  assert.deepEqual(invalid.calls, []);

  const mismatch = setup();
  mismatch.verifier.auth.signInWithPassword = async () => ({
    data: { user: { id: 'other-user' } }, error: null
  });
  await assert.rejects(deleteOwnAccount(mismatch), { message: 'Could not verify this account.', status: 403 });
  assert.deepEqual(mismatch.calls, [['revoke-verification']]);
});

test('does not report success or clear the session if deletion fails', async () => {
  const context = setup();
  context.admin.auth.admin.deleteUser = async () => ({ error: new Error('Deletion failed') });
  await assert.rejects(deleteOwnAccount(context), /Deletion failed/);
  assert.deepEqual(context.calls.map(call => call[0]), ['verify', 'revoke-verification']);
});
