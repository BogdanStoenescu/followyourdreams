'use client';

import Link from 'next/link';
import { useEffect, useId, useRef, useState } from 'react';

export default function AccountControls({ request, onSignOut, onDeleted }) {
  const dialog = useRef(null);
  const form = useRef(null);
  const menu = useRef(null);
  const trigger = useRef(null);
  const menuId = useId();
  const moreId = useId();
  const [menuOpen, setMenuOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [error, setError] = useState('');
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (!menuOpen) return;

    function dismissOnOutsideClick(event) {
      if (!menu.current?.contains(event.target)) closeMenu();
    }

    function dismissOnEscape(event) {
      if (event.key === 'Escape') {
        closeMenu();
        trigger.current?.focus();
      }
    }

    document.addEventListener('pointerdown', dismissOnOutsideClick);
    document.addEventListener('keydown', dismissOnEscape);
    return () => {
      document.removeEventListener('pointerdown', dismissOnOutsideClick);
      document.removeEventListener('keydown', dismissOnEscape);
    };
  }, [menuOpen]);

  function closeMenu() {
    setMenuOpen(false);
    setMoreOpen(false);
  }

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
      <div className="account-menu" ref={menu}
        onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) closeMenu(); }}>
        <button ref={trigger} type="button" className="account-menu-trigger" aria-expanded={menuOpen}
          aria-controls={menuId} onClick={() => { if (menuOpen) closeMenu(); else setMenuOpen(true); }}>
          <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="8" r="3.5" /><path d="M5 20a7 7 0 0 1 14 0" />
          </svg>
          <span>Account</span>
          <svg className="account-menu-chevron" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="m6 9 6 6 6-6" />
          </svg>
        </button>
        <div id={menuId} className="account-menu-panel" hidden={!menuOpen}>
          <p className="account-menu-label">Account actions</p>
          <Link href="/account" onClick={closeMenu}>Account info</Link>
          <button type="button" onClick={() => { closeMenu(); onSignOut(); }}>Sign out</button>
          <button type="button" className="account-menu-more" aria-expanded={moreOpen} aria-controls={moreId}
            onClick={() => setMoreOpen(open => !open)}>
            <span>More</span><span aria-hidden="true">{moreOpen ? '−' : '+'}</span>
          </button>
          <div id={moreId} className="account-menu-extra" hidden={!moreOpen}>
            <button type="button" className="account-menu-delete" onClick={() => { closeMenu(); dialog.current?.showModal(); }}>Delete account</button>
          </div>
        </div>
      </div>
      <dialog ref={dialog} aria-labelledby="delete-account-title"
        onCancel={event => { if (deleting) event.preventDefault(); }}
        onClose={() => { form.current?.reset(); setError(''); trigger.current?.focus(); }}>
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
