'use client';

import { useState } from 'react';
import { getPasswordErrors } from '../../lib/password.js';

export default function ChangePassword() {
  const [open, setOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const passwordErrors = getPasswordErrors(newPassword);

  function resetForm() {
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setShowPassword(false);
    setSubmitted(false);
    setError('');
  }

  async function submit(event) {
    event.preventDefault();
    setSubmitted(true);
    setError('');
    setMessage('');
    if (passwordErrors.length || newPassword !== confirmPassword) return;
    if (newPassword === currentPassword) {
      setError('Choose a password different from your current password.');
      return;
    }

    setBusy(true);
    try {
      const response = await fetch('/api/auth/change-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPassword, newPassword, confirmPassword })
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || `Request failed (${response.status})`);
      resetForm();
      setOpen(false);
      setMessage(result.warning || 'Your password has been changed.');
    } catch (error) {
      setError(error.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="panel account-security">
      <h3>Password</h3>
      <p>Keep your account secure with a strong password.</p>
      {message && <p role="status">{message}</p>}
      {!open ? (
        <button type="button" className="secondary" onClick={() => { setMessage(''); setOpen(true); }}>Change password</button>
      ) : (
        <form onSubmit={submit}>
          <label>Current password
            <input name="currentPassword" type={showPassword ? 'text' : 'password'} autoComplete="current-password" required
              value={currentPassword} onChange={event => setCurrentPassword(event.target.value)} />
          </label>
          <label>New password
            <input name="newPassword" type={showPassword ? 'text' : 'password'} autoComplete="new-password" required
              value={newPassword} onChange={event => setNewPassword(event.target.value)}
              aria-describedby="new-password-requirements"
              aria-invalid={(submitted || !!newPassword) && passwordErrors.length > 0} />
          </label>
          <div id="new-password-requirements" aria-live="polite">
            {passwordErrors.length ? (
              <ul className="password-requirements">{passwordErrors.map(item => <li key={item}>{item}</li>)}</ul>
            ) : <p className="password-valid">Password meets the requirements.</p>}
          </div>
          <label>Repeat new password
            <input name="confirmPassword" type={showPassword ? 'text' : 'password'} autoComplete="new-password" required
              value={confirmPassword} onChange={event => setConfirmPassword(event.target.value)}
              aria-describedby="new-password-confirmation"
              aria-invalid={(submitted || !!confirmPassword) && newPassword !== confirmPassword} />
          </label>
          <div id="new-password-confirmation" aria-live="polite">
            {(submitted || confirmPassword) && newPassword !== confirmPassword &&
              <p className="alert password-feedback">Passwords do not match.</p>}
          </div>
          <label className="check"><input type="checkbox" checked={showPassword} onChange={event => setShowPassword(event.target.checked)} /> Show passwords</label>
          {error && <p className="alert" role="alert">{error}</p>}
          <div className="account-actions">
            <button type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save password'}</button>
            <button type="button" className="secondary" disabled={busy} onClick={() => { resetForm(); setOpen(false); }}>Cancel</button>
          </div>
        </form>
      )}
    </div>
  );
}
