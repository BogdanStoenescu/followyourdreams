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
          <p>Check your email to confirm your address.</p>
          <Link href="/">Return to sign in</Link>
        </section>
      </main>
    </>
  );
}
