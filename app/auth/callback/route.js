import { NextResponse } from 'next/server';
import { createSupabaseServerClient } from '../../../lib/supabase/server.js';

export async function GET(request) {
  const code = request.nextUrl.searchParams.get('code');
  if (code) {
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) {
      console.error('Auth callback failed:', error);
      return NextResponse.redirect(new URL('/?authError=confirmation', request.url));
    }
  }
  return NextResponse.redirect(new URL('/', request.url));
}
