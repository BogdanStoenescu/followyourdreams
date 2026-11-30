'use client';

import Link from 'next/link';
import { useState } from 'react';

export default function ForgotPassword() {
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event) {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      const email = new FormData(event.currentTarget).get('email');
      const response = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email })
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || `Request failed (${response.status})`);
      setSent(true);
    } catch (error) {
      setError(error.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <header><div><p className="eyebrow">Make it happen</p><h1>Follow Your Dreams</h1></div></header>
      <main>
        <section className="panel narrow">
          {sent ? (
            <>
              <h2>Check your email</h2>
              <p>If an account exists for that address, we&apos;ve sent a password reset link. Check your spam folder too.</p>
            </>
          ) : (
            <>
              <h2>Forgot password?</h2>
              <p>Enter your email and we&apos;ll send you a link to reset your password.</p>
              <form onSubmit={submit}>
                <label>Email <input name="email" type="email" autoComplete="email" required /></label>
                {error && <p className="alert" role="alert">{error}</p>}
                <button disabled={busy}>{busy ? 'Sending…' : 'Send reset link'}</button>
              </form>
            </>
          )}
          <p><Link href="/">Return to sign in</Link></p>
        </section>
      </main>
    </>
  );
}
