'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import ChangePassword from './change-password.js';
import Billing from './billing.js';
import Brand from '../brand.js';

export default function AccountPage() {
  const router = useRouter();
  const [account, setAccount] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();

    async function loadAccount() {
      try {
        const response = await fetch('/api/auth/account', { signal: controller.signal });
        if (response.status === 401) {
          router.replace('/');
          return;
        }
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || `Request failed (${response.status})`);
        setAccount(result);
      } catch (error) {
        if (!controller.signal.aborted) setError(error.message);
      }
    }

    loadAccount();
    return () => controller.abort();
  }, [router]);

  return (
    <>
      <header>
        <Brand />
        <Link className="account-back" href="/">Back to workspace</Link>
      </header>
      <main>
        <section className="account-info">
          <p className="eyebrow">Your account</p>
          <h2>Account info</h2>
          <p>Your sign-in details, all in one place.</p>
          {error ? <p className="alert" role="alert">{error}</p> : account ? (
            <>
              <div className="panel account-info-card">
                <dl>
                  <div><dt>Email address</dt><dd>{account.email || 'Not available'}</dd></div>
                  <div><dt>Email verification</dt><dd><span className={account.emailConfirmed ? 'badge active' : 'badge'}>{account.emailConfirmed ? 'Verified' : 'Not verified'}</span></dd></div>
                  <div><dt>Member since</dt><dd>{new Intl.DateTimeFormat('en', { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(account.createdAt))}</dd></div>
                </dl>
              </div>
              <Billing />
              <ChangePassword />
            </>
          ) : <p role="status">Loading your account…</p>}
        </section>
      </main>
    </>
  );
}
