import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getApiErrorDetails, isMissingAuthSession } from '../lib/api-errors.js';

test('reports an uninitialized Supabase schema without hiding the next step', () => {
  assert.deepEqual(getApiErrorDetails({ code: 'PGRST205' }), {
    message: 'The app database is not initialized. Run the Supabase migration, then retry.',
    status: 503
  });
});

test('treats a missing auth session as signed out, not as a server failure', () => {
  assert.equal(isMissingAuthSession({ name: 'AuthSessionMissingError' }), true);
  assert.equal(isMissingAuthSession({ name: 'AuthRetryableFetchError' }), false);
});
