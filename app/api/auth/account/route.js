import { apiError, jsonResponse, requireUser } from '../../../../lib/api.js';

export async function GET() {
  try {
    const { user } = await requireUser();
    return jsonResponse({
      email: user.email ?? null,
      emailConfirmed: Boolean(user.email_confirmed_at),
      createdAt: user.created_at
    });
  } catch (error) {
    return apiError(error);
  }
}
