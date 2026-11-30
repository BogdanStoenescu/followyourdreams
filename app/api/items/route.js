import { apiError, jsonResponse, readJson, requireSameOrigin, requireUser } from '../../../lib/api.js';
import { createItem, listItems } from '../../../lib/items.js';

export async function GET() {
  try {
    const { supabase } = await requireUser();
    return jsonResponse(await listItems(supabase));
  } catch (error) {
    return apiError(error);
  }
}

export async function POST(request) {
  try {
    requireSameOrigin(request);
    const { supabase, user } = await requireUser();
    return jsonResponse(await createItem(supabase, user.id, await readJson(request)), { status: 201 });
  } catch (error) {
    return apiError(error);
  }
}
