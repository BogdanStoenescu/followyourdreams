import { redirect } from 'next/navigation';

export const dynamic = 'force-dynamic';
export const metadata = { referrer: 'no-referrer' };

export default async function ConfirmEmail({ searchParams }) {
  const { token_hash: tokenHash, code, error } = await searchParams;
  if (typeof code === 'string' && code) {
    redirect(`/auth/callback?${new URLSearchParams({ code })}`);
  }
  const validToken = typeof tokenHash === 'string' && tokenHash.length > 0 && tokenHash.length <= 4096;

  return (
    <>
      <header>
        <div>
          <p className="eyebrow">Make it happen</p>
          <h1>Follow Your Dreams</h1>
        </div>
      </header>
      <main>
        <div className="panel narrow">
          <h2>Confirm your email</h2>
          {validToken && !error ? (
            <>
              <p>Click below to confirm your email and finish creating your account.</p>
              <form action="/api/auth/confirm" method="post">
                <input type="hidden" name="token_hash" value={tokenHash} />
                <button type="submit">Confirm email</button>
              </form>
            </>
          ) : (
            <>
              <p className="alert">This confirmation link is invalid or has expired. Try creating your account again to receive a new email.</p>
              <a href="/">Return to sign in</a>
            </>
          )}
        </div>
      </main>
    </>
  );
}
