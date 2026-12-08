import { apiError, jsonResponse, readJson, requireSameOrigin, requireUser } from '../../../../../../lib/api.js';
import { updateOccurrence } from '../../../../../../lib/items.js';

export async function PATCH(request, { params }) {
  try {
    requireSameOrigin(request);
    const { id, occurrenceId } = await params;
    const { supabase } = await requireUser();
    const input = await readJson(request);
    return jsonResponse(await updateOccurrence(supabase, id, occurrenceId, input));
  } catch (error) {
    return apiError(error);
  }
}
