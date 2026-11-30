'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import PasswordFields from '../../password-fields.js';
import { getPasswordErrors } from '../../../lib/password.js';

export default function ResetPassword() {
  const [tokens, setTokens] = useState(null);
  const [ready, setReady] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    function readLink() {
      if (window.location.hash) {
        const params = new URLSearchParams(window.location.hash.slice(1));
        const accessToken = params.get('access_token');
        const refreshToken = params.get('refresh_token');
        window.history.replaceState(null, '', window.location.pathname);
        setTokens(params.get('type') === 'recovery' && accessToken && refreshToken
          ? { accessToken, refreshToken } : null);
        setPassword('');
        setConfirmation('');
        setSubmitted(false);
        setError('');
        setMessage('');
      }
      setReady(true);
    }
    readLink();
    window.addEventListener('hashchange', readLink);
    return () => window.removeEventListener('hashchange', readLink);
  }, []);

  async function submit(event) {
    event.preventDefault();
    setSubmitted(true);
    setError('');
    if (getPasswordErrors(password).length || password !== confirmation) return;
    setBusy(true);
    try {
      const response = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...tokens, newPassword: password, confirmPassword: confirmation })
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || `Request failed (${response.status})`);
      setPassword('');
      setConfirmation('');
      setTokens(null);
      setMessage(result.warning || 'Your password has been reset. You can now sign in.');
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
          <h2>Reset your password</h2>
          {!ready ? <p role="status">Checking your link…</p> : message ? (
            <><p role="status">{message}</p><Link href="/">Return to sign in</Link></>
          ) : !tokens ? (
            <><p className="alert">This reset link is invalid or has expired. Request a new link.</p><Link href="/auth/forgot-password">Request a new link</Link></>
          ) : (
            <>
              <p>Choose a new password for your account.</p>
              <form onSubmit={submit}>
                <PasswordFields password={password} confirmation={confirmation}
                  onPasswordChange={setPassword} onConfirmationChange={setConfirmation}
                  showPassword={showPassword} submitted={submitted} idPrefix="reset-password" />
                <label className="check"><input type="checkbox" checked={showPassword} onChange={event => setShowPassword(event.target.checked)} /> Show passwords</label>
                {error && <p className="alert" role="alert">{error}</p>}
                <button disabled={busy}>{busy ? 'Saving…' : 'Reset password'}</button>
              </form>
              <p><Link href="/auth/forgot-password">Request a new link</Link></p>
            </>
          )}
        </section>
      </main>
    </>
  );
}
