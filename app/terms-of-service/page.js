import Link from 'next/link';
import Brand from '../brand.js';

export const metadata = { title: 'Terms of service | Follow Your Dreams' };

export default function TermsOfServicePage() {
  return (
    <>
      <header><Brand /></header>
      <main>
        <article className="panel public-page">
          <p className="eyebrow">Using the service</p>
          <h2>Terms of service</h2>
          <p>Follow Your Dreams is operated by DreamsDojo in Denmark. By using the service, you agree to these terms. For questions, <Link href="/support">contact support</Link>.</p>
          <h3>Your account</h3>
          <p>Keep your account credentials secure and provide an email address you can access. You are responsible for activity under your account. Contact us if you believe your account has been compromised.</p>
          <h3>Acceptable use and your content</h3>
          <p>Use the service lawfully and do not interfere with its operation or access other users&apos; accounts. You retain responsibility for the content you enter and permit us and our service providers to process it to operate the service. Do not enter content you do not have the right to use.</p>
          <h3>Availability and memberships</h3>
          <p>The service helps you organize dreams, objectives, goals and actions. Features and membership limits may change. Reminders depend on third-party delivery and may be delayed or missed; do not rely on them as your only reminder for important events. The app does not currently collect payments.</p>
          <h3>Ending use</h3>
          <p>You may stop using the service and delete your account through Account settings. We may restrict access when necessary to protect the service or address misuse, subject to applicable law.</p>
          <h3>Disclaimer and liability</h3>
          <p>The service is provided as available. We do not guarantee uninterrupted operation or that it will achieve any particular result. Nothing in these terms limits rights or remedies that cannot be excluded under applicable law.</p>
          <h3>Privacy and changes</h3>
          <p>Our <Link href="/privacy-policy">privacy policy</Link> describes how we handle personal information. We may update these terms as the service changes, subject to applicable notice requirements.</p>
        </article>
      </main>
    </>
  );
}
