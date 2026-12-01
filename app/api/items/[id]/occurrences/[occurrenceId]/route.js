import { apiError, jsonResponse, readJson, requireSameOrigin, requireUser } from '../../../../../../lib/api.js';
import { InputError } from '../../../../../../lib/item-domain.js';
import { updateOccurrence } from '../../../../../../lib/items.js';

export async function PATCH(request, { params }) {
  try {
    requireSameOrigin(request);
    const { id, occurrenceId } = await params;
    const { supabase } = await requireUser();
    const input = await readJson(request);
    if (!input || typeof input !== 'object' || Array.isArray(input) ||
        Object.keys(input).length !== 1 || !Object.hasOwn(input, 'completed')) {
      throw new InputError('Invalid occurrence fields');
    }
    return jsonResponse(await updateOccurrence(supabase, id, occurrenceId, input.completed));
  } catch (error) {
    return apiError(error);
  }
}
