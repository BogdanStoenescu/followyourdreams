import { NextResponse } from 'next/server';
import { createSupabaseServerClient } from './supabase/server.js';
import { getApiErrorDetails, HttpError, isMissingAuthSession } from './api-errors.js';
export { HttpError } from './api-errors.js';

export function jsonResponse(value, init = {}) {
  const headers = new Headers(init.headers);
  headers.set('Cache-Control', 'no-store');
  return NextResponse.json(value, { ...init, headers });
}

export async function requireUser() {
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error && !isMissingAuthSession(error)) throw error;
  if (!user) throw new HttpError('Sign in required', 401);
  return { supabase, user };
}

export function requireSameOrigin(request) {
  const origin = request.headers.get('origin');
  if (!origin || origin !== new URL(request.url).origin) {
    throw new HttpError('Invalid origin', 403);
  }
}

export async function readJson(request) {
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type') ?? '')) {
    throw new HttpError('Content-Type must be application/json', 415);
  }
  const text = await request.text();
  if (new TextEncoder().encode(text).byteLength > 32768) {
    throw new HttpError('Request body is too large', 413);
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new HttpError('Invalid JSON');
  }
}

export function apiError(error) {
  const details = getApiErrorDetails(error);
  if (details.log) console.error('Request failed:', error);
  return jsonResponse({ error: details.message }, { status: details.status });
}
