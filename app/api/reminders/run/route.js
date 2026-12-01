import { createClient } from '@supabase/supabase-js';
import { authorizedReminderRequest, runReminderDelivery } from '../../../../lib/reminder-delivery.js';

export const runtime = 'nodejs';
export const maxDuration = 60;

export async function POST(request) {
  const secret = process.env.REMINDER_SCHEDULER_SECRET;
  if (!secret || Buffer.byteLength(secret) < 32) {
    return Response.json({ error: 'Reminder service is not configured' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
  if (!authorizedReminderRequest(request.headers.get('authorization'), secret)) {
    return Response.json({ error: 'Unauthorized' }, { status: 401, headers: { 'Cache-Control': 'no-store' } });
  }
  const { NEXT_PUBLIC_SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: serviceKey, RESEND_API_KEY: apiKey, REMINDER_FROM_EMAIL: from } = process.env;
  if (!url || !serviceKey || !apiKey || !from) {
    return Response.json({ error: 'Reminder service is not configured' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
  try {
    const client = createClient(url, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { fetch: (input, init = {}) => fetch(input, { ...init, signal: init.signal ? AbortSignal.any([init.signal, AbortSignal.timeout(5000)]) : AbortSignal.timeout(5000) }) }
    });
    const result = await runReminderDelivery({ client, apiKey, from });
    return Response.json(result, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    console.error('Reminder delivery failed');
    return Response.json({ error: 'Reminder delivery failed' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
}
