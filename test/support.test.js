import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sendSupportMessage } from '../lib/support.js';

test('support form rejects invalid submissions', async () => {
  const valid = { email: 'person@example.test', message: 'Please help' };
  for (const body of [
    { ...valid, email: 'invalid' },
    { ...valid, email: 'person@example.test\nBcc: other@example.test' },
    { ...valid, message: '  ' },
    { ...valid, message: 'x'.repeat(5001) },
    { ...valid, extra: true }
  ]) {
    await assert.rejects(sendSupportMessage(body, {}), { status: 400 });
  }
});

test('support form delivers the request and surfaces configuration and provider failures', async () => {
  const body = { email: ' person@example.test ', message: ' Please help ' };
  await assert.rejects(sendSupportMessage(body, {}), { status: 503 });

  let delivery;
  const config = {
    apiKey: 'test-key',
    from: 'sender@example.test',
    fetcher: async (url, options) => {
      delivery = { url, options };
      return { ok: true };
    }
  };
  await sendSupportMessage(body, config);
  assert.equal(delivery.url, 'https://api.resend.com/emails');
  assert.deepEqual(JSON.parse(delivery.options.body), {
    from: 'sender@example.test',
    to: ['support@dreamsdojo.com'],
    reply_to: 'person@example.test',
    subject: 'Customer support request',
    text: 'Reply to: person@example.test\n\nPlease help'
  });

  const oldError = console.error;
  const logs = [];
  try {
    console.error = (...args) => logs.push(args);
    await assert.rejects(sendSupportMessage(body, { ...config, fetcher: async () => ({ ok: false }) }), { status: 503 });
    await assert.rejects(sendSupportMessage(body, { ...config, fetcher: async () => { throw new Error('private data'); } }), { status: 503 });
    assert.deepEqual(logs, [['Support email delivery failed'], ['Support email delivery failed']]);
  } finally {
    console.error = oldError;
  }
});
