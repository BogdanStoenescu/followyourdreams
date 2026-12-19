import { apiError, jsonResponse, readJson, requireSameOrigin } from '../../../lib/api.js';
import { sendSupportMessage } from '../../../lib/support.js';

export async function POST(request) {
  try {
    requireSameOrigin(request);
    const { RESEND_API_KEY: apiKey, REMINDER_FROM_EMAIL: from } = process.env;
    await sendSupportMessage(await readJson(request), { apiKey, from });
    return jsonResponse({ ok: true });
  } catch (error) {
    return apiError(error);
  }
}
