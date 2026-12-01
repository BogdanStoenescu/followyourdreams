import Link from 'next/link';
import Brand from '../../brand.js';

export default function CheckEmail() {
  return (
    <>
      <header>
        <Brand />
      </header>
      <main>
        <section className="panel narrow">
          <h2>Check your email</h2>
          <p>If you need to confirm your account, check your email for a confirmation link.</p>
          <p>If you already have an account, sign in or <Link href="/auth/forgot-password">reset your password</Link>.</p>
          <Link href="/">Return to sign in</Link>
        </section>
      </main>
    </>
  );
}
