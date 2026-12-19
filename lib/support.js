import { HttpError } from './api-errors.js';

export async function sendSupportMessage(input, { apiKey, from, fetcher = fetch }) {
  if (!input || typeof input !== 'object' || Array.isArray(input) ||
      Object.keys(input).some(key => !['email', 'message'].includes(key)) ||
      typeof input.email !== 'string' || input.email.length > 320 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email.trim()) ||
      typeof input.message !== 'string' || !input.message.trim() || input.message.length > 5000) {
    throw new HttpError('Please enter a valid email address and a message of up to 5,000 characters.');
  }
  if (!apiKey || !from) throw new HttpError('Support form is unavailable. Please email support@dreamsdojo.com.', 503);

  let response;
  try {
    response = await fetcher('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from,
        to: ['support@dreamsdojo.com'],
        reply_to: input.email.trim(),
        subject: 'Customer support request',
        text: `Reply to: ${input.email.trim()}\n\n${input.message.trim()}`
      }),
      signal: AbortSignal.timeout(8000)
    });
  } catch {
    console.error('Support email delivery failed');
    throw new HttpError('Could not send your message. Please email support@dreamsdojo.com.', 503);
  }
  if (!response.ok) {
    console.error('Support email delivery failed');
    throw new HttpError('Could not send your message. Please email support@dreamsdojo.com.', 503);
  }
}
