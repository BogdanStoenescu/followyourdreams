'use client';

import { useState } from 'react';

export default function SupportForm() {
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setSent(false);
    const form = event.currentTarget;
    const data = new FormData(form);
    try {
      const response = await fetch('/api/support', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: data.get('email'), message: data.get('message') })
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || `Request failed (${response.status})`);
      form.reset();
      setSent(true);
    } catch (error) {
      setError(error.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit}>
      <label>Email <input name="email" type="email" autoComplete="email" maxLength={320} required /></label>
      <label>How can we help? <textarea name="message" maxLength={5000} required /></label>
      {error && <p className="alert" role="alert">{error}</p>}
      {sent && <p role="status">Your message was submitted. We&apos;ll reply by email.</p>}
      <button disabled={busy}>{busy ? 'Sending…' : 'Send message'}</button>
    </form>
  );
}
