import { NextResponse } from 'next/server';
import { apiError, requireSameOrigin } from '../../../../lib/api.js';
import { createSupabaseServerClient } from '../../../../lib/supabase/server.js';

export async function POST(request) {
  try {
    requireSameOrigin(request);
    const form = await request.formData();
    const tokenHash = form.get('token_hash');
    if (typeof tokenHash !== 'string' || !tokenHash || tokenHash.length > 4096) {
      return NextResponse.redirect(new URL('/auth/confirm?error=invalid', request.url), 303);
    }

    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: 'email' });
    if (error) {
      if (!error.status || error.status >= 500) throw error;
      console.error('Email confirmation failed:', error.message);
      return NextResponse.redirect(new URL('/auth/confirm?error=invalid', request.url), 303);
    }
    return NextResponse.redirect(new URL('/', request.url), 303);
  } catch (error) {
    return apiError(error);
  }
}
