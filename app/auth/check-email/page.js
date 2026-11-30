import Link from 'next/link';

export default function CheckEmail() {
  return (
    <>
      <header>
        <div>
          <p className="eyebrow">Make it happen</p>
          <h1>Follow Your Dreams</h1>
        </div>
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
