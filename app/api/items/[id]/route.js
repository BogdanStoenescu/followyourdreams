import { apiError, jsonResponse, readJson, requireSameOrigin, requireUser } from '../../../../lib/api.js';
import { deleteItem, listItems, updateItem } from '../../../../lib/items.js';
import { InputError } from '../../../../lib/item-domain.js';

export async function GET(_request, { params }) {
  try {
    const { id } = await params;
    const { supabase } = await requireUser();
    const item = (await listItems(supabase)).find(entry => entry.id === id);
    if (!item) throw new InputError('Item not found', 404);
    return jsonResponse(item);
  } catch (error) {
    return apiError(error);
  }
}

export async function PATCH(request, { params }) {
  try {
    requireSameOrigin(request);
    const { id } = await params;
    const { supabase } = await requireUser();
    return jsonResponse(await updateItem(supabase, id, await readJson(request)));
  } catch (error) {
    return apiError(error);
  }
}

export async function DELETE(request, { params }) {
  try {
    requireSameOrigin(request);
    const { id } = await params;
    const { supabase } = await requireUser();
    await deleteItem(supabase, id);
    return jsonResponse({ ok: true });
  } catch (error) {
    return apiError(error);
  }
}
