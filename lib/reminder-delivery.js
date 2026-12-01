import { timingSafeEqual, createHash } from 'node:crypto';

export function authorizedReminderRequest(header, secret) {
  if (typeof secret !== 'string' || Buffer.byteLength(secret) < 32 || typeof header !== 'string') return false;
  const expected = createHash('sha256').update(`Bearer ${secret}`).digest();
  const actual = createHash('sha256').update(header).digest();
  return timingSafeEqual(expected, actual);
}

async function rpc(client, name, args) {
  const { data, error } = await client.rpc(name, args);
  if (error) throw new Error('Reminder database operation failed');
  return data;
}

function rows(data) {
  if (!Array.isArray(data)) throw new Error('Invalid reminder database response');
  return data;
}

export async function runReminderDelivery({ client, apiKey, from, fetcher = fetch, limit = 2 }) {
  let sent = 0;
  for (let n = 0; n < limit; n++) {
    const [claim] = rows(await rpc(client, 'claim_reminder'));
    if (!claim) break;
    if (!claim.delivery_id || !claim.token) throw new Error('Invalid reminder database response');
    const args = { p_id: claim.delivery_id, p_token: claim.token };
    const [event] = rows(await rpc(client, 'prepare_reminder', args));
    if (!event) {
      if (await rpc(client, 'finish_reminder', { ...args, p_sent: false }) !== true) throw new Error('Reminder lease lost');
      continue;
    }
    const now = Date.now();
    if (event.delivery_id !== claim.delivery_id || !event.recipient || !event.title || !event.timezone || !event.due_local ||
        ![1, 7].includes(event.reminder_days) ||
        !(Date.parse(event.due_at) > now + 10000) || !(Date.parse(event.lease_until) > now + 10000) ||
        !(Date.parse(event.first_attempt_at) > now - (22 * 60 + 55) * 60000)) {
      if (await rpc(client, 'finish_reminder', { ...args, p_sent: false }) !== true) throw new Error('Reminder lease lost');
      throw new Error('Reminder claim expired or invalid');
    }
    let delivered = false;
    try {
      const response = await fetcher('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json', 'Idempotency-Key': `reminder/${event.delivery_id}` },
        body: JSON.stringify({
          from, to: [event.recipient], subject: 'Action reminder',
          text: `Reminder: ${event.title}\nDue: ${event.due_local} (${event.timezone})\nReminder: ${event.reminder_days} day(s) before the due time.`
        }),
        signal: AbortSignal.timeout(8000)
      });
      if (!response.ok) throw new Error('Reminder email request failed');
      delivered = true;
    } catch {
      if (await rpc(client, 'finish_reminder', { ...args, p_sent: false }) !== true) throw new Error('Reminder lease lost');
      throw new Error('Reminder email request failed');
    }
    if (await rpc(client, 'finish_reminder', { ...args, p_sent: delivered }) !== true) throw new Error('Reminder lease lost');
    sent++;
  }
  return { sent };
}
