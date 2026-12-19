import Brand from '../brand.js';
import SupportForm from './support-form.js';

export const metadata = { title: 'Customer support | Follow Your Dreams' };

export default function SupportPage() {
  return (
    <>
      <header><Brand /></header>
      <main>
        <section className="panel public-page">
          <p className="eyebrow">We&apos;re here to help</p>
          <h2>Customer support</h2>
          <p>Have a question or need help with your account? Send us a message or email <a href="mailto:support@dreamsdojo.com">support@dreamsdojo.com</a>.</p>
          <p>Please don&apos;t include your password or other sensitive information.</p>
          <SupportForm />
        </section>
      </main>
    </>
  );
}
