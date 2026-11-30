import { apiError, jsonResponse, readJson, requireSameOrigin, requireUser, HttpError } from '../../../../../lib/api.js';
import { replaceDependencies } from '../../../../../lib/items.js';

export async function PUT(request, { params }) {
  try {
    requireSameOrigin(request);
    const { id } = await params;
    const { supabase } = await requireUser();
    const input = await readJson(request);
    if (!input || typeof input !== 'object' || Array.isArray(input) ||
        Object.keys(input).some(key => key !== 'ids')) {
      throw new HttpError('Invalid dependency fields');
    }
    return jsonResponse(await replaceDependencies(supabase, id, input.ids));
  } catch (error) {
    return apiError(error);
  }
}
