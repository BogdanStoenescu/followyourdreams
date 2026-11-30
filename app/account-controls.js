'use client';

import { useRef, useState } from 'react';

export default function AccountControls({ request, onSignOut, onDeleted }) {
  const dialog = useRef(null);
  const form = useRef(null);
  const [error, setError] = useState('');
  const [deleting, setDeleting] = useState(false);

  async function deleteAccount(event) {
    event.preventDefault();
    setError('');
    setDeleting(true);
    try {
      const result = await request('/api/auth/delete-account', {
        method: 'POST',
        body: JSON.stringify({ password: new FormData(event.currentTarget).get('password') })
      });
      dialog.current?.close();
      onDeleted(result.warning);
    } catch (error) {
      setError(error.message);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <>
      <div className="account-actions">
        <button className="secondary" onClick={() => dialog.current?.showModal()}>Delete account</button>
        <button className="secondary" onClick={onSignOut}>Sign out</button>
      </div>
      <dialog ref={dialog} aria-labelledby="delete-account-title"
        onCancel={event => { if (deleting) event.preventDefault(); }}
        onClose={() => { form.current?.reset(); setError(''); }}>
        <h2 id="delete-account-title">Delete your account?</h2>
        <p>This permanently deletes your account and all your dreams, objectives, goals, actions and dependencies. This cannot be undone.</p>
        {error && <p className="alert" role="alert">{error}</p>}
        <form ref={form} onSubmit={deleteAccount}>
          <label>Current password <input name="password" type="password" autoComplete="current-password" required /></label>
          <label className="check"><input type="checkbox" required /> I understand this cannot be undone.</label>
          <div className="account-actions">
            <button type="submit" className="danger" disabled={deleting}>{deleting ? 'Deleting…' : 'Delete my account'}</button>
            <button type="button" className="secondary" disabled={deleting} onClick={() => dialog.current?.close()}>Cancel</button>
          </div>
        </form>
      </dialog>
    </>
  );
}
