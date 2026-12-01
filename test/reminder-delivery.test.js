import { test } from 'node:test';
import assert from 'node:assert/strict';
import { authorizedReminderRequest, runReminderDelivery } from '../lib/reminder-delivery.js';
import { POST } from '../app/api/reminders/run/route.js';

const secret = 'a'.repeat(32);
const due = Date.now() + 3600000;
const event = { delivery_id: 'delivery-1', recipient: 'person@example.test', title: 'Private task',
  due_at: new Date(due).toISOString(), timezone: 'Etc/GMT+5',
  due_local: new Date(due - 5 * 3600000).toISOString().slice(0, 19).replace('T', ' '), reminder_days: 1,
  first_attempt_at: new Date().toISOString(), lease_until: new Date(Date.now() + 120000).toISOString() };
function clientFor(responses) {
  const calls = [];
  return { calls, async rpc(name, args) { calls.push([name, args]); const next = responses.shift(); assert.equal(name, next.name); return next.result; } };
}
const result = data => ({ data, error: null });
const claim = () => ({ name: 'claim_reminder', result: result([{ delivery_id: event.delivery_id, token: 'lease' }]) });
const prepare = (data = [event]) => ({ name: 'prepare_reminder', result: result(data) });
const finish = (data = true) => ({ name: 'finish_reminder', result: result(data) });
const empty = () => ({ name: 'claim_reminder', result: result([]) });

test('requires an exact bearer secret and keeps the endpoint private when misconfigured', async () => {
  assert.equal(authorizedReminderRequest(`Bearer ${secret}`, secret), true);
  for (const header of [null, secret, `Bearer ${secret} `, `bearer ${secret}`, `Bearer ${secret}x`]) assert.equal(authorizedReminderRequest(header, secret), false);
  assert.equal(authorizedReminderRequest('Bearer short', 'short'), false);
  const previous = process.env.REMINDER_SCHEDULER_SECRET;
  try {
    process.env.REMINDER_SCHEDULER_SECRET = secret;
    const response = await POST(new Request('https://example.test/api/reminders/run', { method: 'POST' }));
    assert.equal(response.status, 401);
    assert.equal(response.headers.get('cache-control'), 'no-store');
  } finally {
    if (previous === undefined) delete process.env.REMINDER_SCHEDULER_SECRET; else process.env.REMINDER_SCHEDULER_SECRET = previous;
  }
});

test('sends one recipient per claimed event with a stable idempotency key and confirms only after success', async () => {
  const client = clientFor([claim(), prepare(), finish(), empty()]);
  const requests = [];
  const fetcher = async (url, options) => { requests.push([url, options]); return { ok: true }; };
  assert.deepEqual(await runReminderDelivery({ client, apiKey: 'key', from: 'sender@example.test', fetcher }), { sent: 1 });
  const [, options] = requests[0];
  assert.equal(options.headers['Idempotency-Key'], 'reminder/delivery-1');
  assert.deepEqual(JSON.parse(options.body).to, ['person@example.test']);
  assert.match(JSON.parse(options.body).text, new RegExp(`Due: ${event.due_local} \\(Etc/GMT\\+5\\)`));
  assert.ok(!JSON.parse(options.body).text.includes(event.due_at));
  assert.equal(client.calls[2][1].p_sent, true);
});

test('retries use the same frozen payload and key and report provider failure', async () => {
  const requests = [];
  for (let attempt = 0; attempt < 2; attempt++) {
    const client = clientFor([claim(), prepare(), finish()]);
    await assert.rejects(runReminderDelivery({ client, apiKey: 'key', from: 'sender@example.test', fetcher: async (_, options) => {
      requests.push(options); if (!attempt) throw new Error('timeout with secret'); return { ok: false };
    } }), /Reminder email request failed/);
    assert.equal(client.calls[2][1].p_sent, false);
  }
  assert.equal(requests[0].body, requests[1].body);
  assert.equal(requests[0].headers['Idempotency-Key'], requests[1].headers['Idempotency-Key']);
});

test('never sends ineligible claims and fails closed on database or lease errors', async () => {
  const skipped = clientFor([claim(), prepare([]), finish(), empty()]);
  let requested = false;
  assert.deepEqual(await runReminderDelivery({ client: skipped, fetcher: async () => { requested = true; } }), { sent: 0 });
  assert.equal(requested, false);
  const dbFailure = clientFor([{ name: 'claim_reminder', result: { data: null, error: new Error('sensitive') } }]);
  await assert.rejects(runReminderDelivery({ client: dbFailure }), { message: 'Reminder database operation failed' });
  const lost = clientFor([claim(), prepare(), finish(false)]);
  await assert.rejects(runReminderDelivery({ client: lost, fetcher: async () => ({ ok: true }) }), /lease lost/);
  const expired = clientFor([claim(), prepare([{ ...event, lease_until: new Date(Date.now() - 1).toISOString() }]), finish()]);
  await assert.rejects(runReminderDelivery({ client: expired, fetcher: async () => { throw new Error('must not send'); } }), /claim expired/);
  const malformed = clientFor([{ name: 'claim_reminder', result: result(null) }]);
  await assert.rejects(runReminderDelivery({ client: malformed }), /Invalid reminder database response/);
});

test('endpoint logs only a sanitized failure when delivery fails', async () => {
  const keys = ['REMINDER_SCHEDULER_SECRET', 'NEXT_PUBLIC_SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'RESEND_API_KEY', 'REMINDER_FROM_EMAIL'];
  const previous = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  const oldFetch = globalThis.fetch;
  const oldError = console.error;
  const logs = [];
  try {
    Object.assign(process.env, {
      REMINDER_SCHEDULER_SECRET: secret, NEXT_PUBLIC_SUPABASE_URL: 'https://example.test',
      SUPABASE_SERVICE_ROLE_KEY: 'private-service-key', RESEND_API_KEY: 'private-resend-key',
      REMINDER_FROM_EMAIL: 'sender@example.test'
    });
    globalThis.fetch = async () => { throw new Error('private-service-key person@example.test'); };
    console.error = (...args) => logs.push(args);
    const response = await POST(new Request('https://example.test/api/reminders/run', {
      method: 'POST', headers: { authorization: `Bearer ${secret}` }
    }));
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { error: 'Reminder delivery failed' });
    assert.deepEqual(logs, [['Reminder delivery failed']]);
  } finally {
    globalThis.fetch = oldFetch;
    console.error = oldError;
    for (const key of keys) {
      if (previous[key] === undefined) delete process.env[key]; else process.env[key] = previous[key];
    }
  }
});
