import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import { resetPassword } from '../lib/reset-password.js';

function setup() {
  const calls = [];
  const supabase = { auth: {
    getClaims: async token => {
      calls.push(['claims', token]);
      return { data: { claims: { amr: [{ method: 'otp', timestamp: Math.floor(Date.now() / 1000) }] } }, error: null };
    },
    setSession: async session => { calls.push(['session', session]); return { error: null }; },
    updateUser: async values => { calls.push(['update', values]); return { error: null }; },
    signOut: async () => { calls.push(['revoke']); return { error: null }; }
  } };
  return { supabase, accessToken: 'access', refreshToken: 'refresh', newPassword: 'Newpass1!', confirmPassword: 'Newpass1!', calls };
}

test('resets the password with a recent verified email session and revokes it', async () => {
  const context = setup();
  assert.deepEqual(await resetPassword(context), { ok: true });
  assert.deepEqual(context.calls, [
    ['claims', 'access'],
    ['session', { access_token: 'access', refresh_token: 'refresh' }],
    ['update', { password: 'Newpass1!' }],
    ['revoke']
  ]);
});

test('rejects invalid passwords before using recovery credentials', async () => {
  for (const changes of [
    { newPassword: 'short', confirmPassword: 'short' },
    { confirmPassword: 'Mismatch1!' },
    { refreshToken: '' }
  ]) {
    const context = { ...setup(), ...changes };
    await assert.rejects(resetPassword(context));
    assert.deepEqual(context.calls, []);
  }
});

test('rejects invalid, non-OTP and stale recovery sessions without updating passwords', async () => {
  for (const response of [
    { data: null, error: { status: 401 } },
    { data: { claims: { amr: [{ method: 'password', timestamp: Math.floor(Date.now() / 1000) }] } }, error: null },
    { data: { claims: { amr: [{ method: 'otp', timestamp: Math.floor(Date.now() / 1000) - 3601 }] } }, error: null }
  ]) {
    const context = setup();
    context.supabase.auth.getClaims = async () => response;
    await assert.rejects(resetPassword(context), /invalid or has expired/);
    assert.deepEqual(context.calls, []);
  }
});

test('keeps recovery credentials available to retry when the provider rejects the password', async () => {
  const context = setup();
  context.supabase.auth.updateUser = async () => ({ error: { code: 'same_password' } });
  await assert.rejects(resetPassword(context), /different password/);
  assert.deepEqual(context.calls.map(call => call[0]), ['claims', 'session']);
});

test('reports cleanup failure after a successful reset', async t => {
  const context = setup();
  context.supabase.auth.signOut = async () => ({ error: new Error('Cleanup failed') });
  t.mock.method(console, 'error', () => {});
  const result = await resetPassword(context);
  assert.equal(result.ok, true);
  assert.match(result.warning, /password was reset.*could not be revoked/i);
  assert.equal(console.error.mock.callCount(), 1);
});

test('uses the Supabase client to update and revoke a recovery session', async () => {
  const now = Math.floor(Date.now() / 1000);
  const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
  const accessToken = `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({ exp: now + 3600, sub: 'user-id', amr: [{ method: 'otp', timestamp: now }] })}.${Buffer.from('signature').toString('base64url')}`;
  const calls = [];
  const user = { id: 'user-id', email: 'user@example.test', app_metadata: {}, user_metadata: {}, aud: 'authenticated', created_at: '2024-01-01T00:00:00Z' };
  const supabase = createClient('http://localhost:54321', 'test-publishable-key', {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: {
      fetch: async (url, options) => {
        calls.push({ url: String(url), method: options.method, body: options.body });
        return new Response(JSON.stringify(options.method === 'POST' ? {} : user), {
          status: 200, headers: { 'Content-Type': 'application/json' }
        });
      }
    }
  });
  assert.deepEqual(await resetPassword({ supabase, accessToken, refreshToken: 'refresh', newPassword: 'Newpass1!', confirmPassword: 'Newpass1!' }), { ok: true });
  assert.equal(calls.filter(call => call.method === 'PUT' && call.url.endsWith('/auth/v1/user')).length, 1);
  assert.equal(JSON.parse(calls.find(call => call.method === 'PUT').body).password, 'Newpass1!');
  assert.ok(calls.some(call => call.method === 'POST' && call.url.includes('/auth/v1/logout')));
});
