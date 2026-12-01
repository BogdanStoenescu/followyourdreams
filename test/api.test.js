import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getApiErrorDetails, isMissingAuthSession } from '../lib/api-errors.js';
import { getPasswordErrors } from '../lib/password.js';

test('reports an uninitialized Supabase schema without hiding the next step', () => {
  assert.deepEqual(getApiErrorDetails({ code: 'PGRST205' }), {
    message: 'The app database is not initialized. Run the Supabase migration, then retry.',
    status: 503
  });
  assert.equal(getApiErrorDetails({ code: '42703' }).status, 503);
});

test('treats a missing auth session as signed out, not as a server failure', () => {
  assert.equal(isMissingAuthSession({ name: 'AuthSessionMissingError' }), true);
  assert.equal(isMissingAuthSession({ name: 'AuthRetryableFetchError' }), false);
});

test('reports the database dream limit without exposing unrelated database errors', () => {
  assert.deepEqual(getApiErrorDetails({
    code: 'P0001', message: 'Free accounts can have at most two dreams'
  }), { message: 'Free accounts can have at most two dreams.', status: 403 });
  assert.equal(getApiErrorDetails({ code: 'P0001', message: 'Another error' }).status, 500);
});

test('reports the paid membership requirement for reminders', () => {
  assert.deepEqual(getApiErrorDetails({
    code: 'P0001', message: 'Only paid or admin accounts can set reminders'
  }), { message: 'Only paid or admin accounts can set reminders.', status: 403 });
});

test('reports attempts to complete future flexible occurrences', () => {
  assert.deepEqual(getApiErrorDetails({
    code: 'P0001', message: 'This occurrence cannot be completed before its period starts'
  }), { message: 'This occurrence cannot be completed before its period starts.', status: 409 });
});

test('requires a signup password with eight characters, a letter, a number and a special character', () => {
  assert.deepEqual(getPasswordErrors('abc12!'), ['Use at least 8 characters.']);
  assert.deepEqual(getPasswordErrors('abcdefgh'), ['Include at least one number.', 'Include at least one special character.']);
  assert.deepEqual(getPasswordErrors('1234567!'), ['Include at least one letter.']);
  assert.deepEqual(getPasswordErrors('abc123  '), ['Include at least one special character.']);
  assert.deepEqual(getPasswordErrors('abc1234!'), []);
  assert.deepEqual(getPasswordErrors('éclair2!'), []);
});
