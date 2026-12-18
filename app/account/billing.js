'use client';

import { useEffect, useState } from 'react';

export default function Billing() {
  const [membership, setMembership] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetch('/api/auth/membership').then(async response => {
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Could not load your plan');
      setMembership(result.membership);
    }).catch(error => setError(error.message));
  }, []);

  async function go(path) {
    setError('');
    setBusy(true);
    try {
      const response = await fetch(path, { method: 'POST' });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || `Request failed (${response.status})`);
      window.location.assign(result.url);
    } catch (error) {
      setError(error.message);
      setBusy(false);
    }
  }

  if (!membership && !error) return null;
  return (
    <div className="panel account-info-card">
      <h3>Plan</h3>
      {error && <p className="alert" role="alert">{error}</p>}
      {membership === 'free' && (
        <>
          <p>You&apos;re on the Free plan (up to two dreams, no reminders).</p>
          <button type="button" disabled={busy} onClick={() => go('/api/billing/checkout')}>{busy ? 'Redirecting…' : 'Upgrade to Paid'}</button>
        </>
      )}
      {membership === 'paid' && (
        <>
          <p>You&apos;re on the Paid plan.</p>
          <button type="button" className="secondary" disabled={busy} onClick={() => go('/api/billing/portal')}>{busy ? 'Redirecting…' : 'Manage subscription'}</button>
        </>
      )}
      {membership === 'admin' && <p>You have an admin account with full access.</p>}
    </div>
  );
}
