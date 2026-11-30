import { test } from 'node:test';
import assert from 'node:assert/strict';
import { changePassword } from '../lib/change-password.js';

function setup() {
  const calls = [];
  const user = { id: 'current-user', email: 'user@example.test' };
  const verifier = { auth: {
    signInWithPassword: async credentials => {
      calls.push(['verify', credentials]);
      return { data: { user }, error: null };
    },
    updateUser: async attributes => { calls.push(['update', attributes]); return { error: null }; },
    signOut: async () => { calls.push(['revoke-verification']); return { error: null }; }
  } };
  return { user, verifier, currentPassword: 'Old-password1!', newPassword: 'New-password2!', confirmPassword: 'New-password2!', calls };
}

test('changes the authenticated user password using a freshly verified session', async () => {
  const context = setup();
  assert.deepEqual(await changePassword(context), { ok: true });
  assert.deepEqual(context.calls, [
    ['verify', { email: 'user@example.test', password: 'Old-password1!' }],
    ['update', { password: 'New-password2!' }],
    ['revoke-verification']
  ]);
});

test('rejects invalid new passwords before reauthentication', async () => {
  for (const changes of [
    { newPassword: 'short', confirmPassword: 'short' },
    { confirmPassword: 'Different1!' },
    { newPassword: 'Old-password1!', confirmPassword: 'Old-password1!' },
    { currentPassword: '' }
  ]) {
    const context = { ...setup(), ...changes };
    await assert.rejects(changePassword(context));
    assert.deepEqual(context.calls, []);
  }
});

test('does not change passwords after failed or mismatched verification', async () => {
  const invalid = setup();
  invalid.verifier.auth.signInWithPassword = async () => ({ error: { code: 'invalid_credentials' } });
  await assert.rejects(changePassword(invalid), { message: 'Incorrect password.', status: 401 });
  assert.deepEqual(invalid.calls, []);

  const mismatch = setup();
  mismatch.verifier.auth.signInWithPassword = async () => ({ data: { user: { id: 'other-user' } }, error: null });
  await assert.rejects(changePassword(mismatch), { message: 'Could not verify this account.', status: 403 });
  assert.deepEqual(mismatch.calls, [['revoke-verification']]);
});

test('revokes the verification session if updating the password fails', async () => {
  const context = setup();
  context.verifier.auth.updateUser = async () => ({ error: new Error('Update failed') });
  await assert.rejects(changePassword(context), /Update failed/);
  assert.deepEqual(context.calls.map(call => call[0]), ['verify', 'revoke-verification']);
});

test('reports cleanup failure without claiming the password change failed', async t => {
  const context = setup();
  context.verifier.auth.signOut = async () => ({ error: new Error('Cleanup failed') });
  t.mock.method(console, 'error', () => {});
  const result = await changePassword(context);
  assert.equal(result.ok, true);
  assert.match(result.warning, /password was changed.*could not be revoked/i);
  assert.equal(console.error.mock.callCount(), 1);
});
