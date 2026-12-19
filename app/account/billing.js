'use client';

import { useEffect, useState } from 'react';

const PLANS = [['monthly', '1 month'], ['quarterly', '3 months'], ['semiannual', '6 months'], ['yearly', '12 months'], ['lifetime', 'Lifetime']];

export default function Billing() {
  const [membership, setMembership] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [plan, setPlan] = useState('yearly');

  useEffect(() => {
    fetch('/api/auth/membership').then(async response => {
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Could not load your plan');
      setMembership(result.membership);
    }).catch(error => setError(error.message));
  }, []);

  useEffect(() => {
    function resetBusy() {
      setBusy(false);
    }

    window.addEventListener('pageshow', resetBusy);
    return () => window.removeEventListener('pageshow', resetBusy);
  }, []);

  async function go(path, body) {
    setError('');
    setBusy(true);
    try {
      const response = await fetch(path, { method: 'POST', ...(body && { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }) });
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
          <label>Plan <select value={plan} onChange={event => setPlan(event.target.value)}>
            {PLANS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select></label>
          <button type="button" disabled={busy} onClick={() => go('/api/billing/checkout', { plan })}>{busy ? 'Redirecting…' : 'Upgrade to Paid'}</button>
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
