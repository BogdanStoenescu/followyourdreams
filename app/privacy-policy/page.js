import Link from 'next/link';
import Brand from '../brand.js';

export const metadata = { title: 'Privacy policy | Follow Your Dreams' };

export default function PrivacyPolicyPage() {
  return (
    <>
      <header><Brand /></header>
      <main>
        <article className="panel public-page">
          <p className="eyebrow">Your privacy</p>
          <h2>Privacy policy</h2>
          <p>DreamsDojo, Denmark, operates Follow Your Dreams. Contact us at <a href="mailto:support@dreamsdojo.com">support@dreamsdojo.com</a> or through our <Link href="/support">support page</Link> with privacy questions or requests.</p>

          <h3>Information we collect</h3>
          <ul>
            <li>Account information, including your email address, authentication credentials, verification status and account creation date.</li>
            <li>Information you enter in your workspace, such as dreams, objectives, goals, actions, descriptions, dates, time zones, completion status and reminder settings.</li>
            <li>Your email address and message when you contact support, and our correspondence with you.</li>
            <li>Technical information, such as IP addresses and request or error logs, which our hosting and service providers may process when you use the service. Authentication cookies maintain your signed-in session.</li>
          </ul>

          <h3>How we use information</h3>
          <p>We use this information to create and secure accounts, provide and maintain your workspace, send account-related emails and requested reminders, respond to support requests, troubleshoot problems and protect the service. Reminder delivery records can include the recipient, action title and due time.</p>
          <p>We process account and workspace information to provide the service you request. We also process information for our legitimate interests in support, security and operating the service, and where necessary to comply with legal obligations.</p>

          <h3>Who receives information and how it is disclosed</h3>
          <p>We use Supabase for authentication and database hosting, Vercel for application hosting, and Resend for support and reminder emails. The application sends the information needed for these services to the providers over network connections: for example, your email address and support message go to Resend for delivery to our support mailbox, and reminder emails include the action title and due time. Supabase or its configured email provider sends authentication emails. These providers process information as part of delivering their services to us.</p>
          <p>We may also disclose information to authorities where required by law or as necessary to protect rights and security. Service providers may process information outside Denmark or the European Economic Area; applicable data-protection safeguards depend on their services and arrangements.</p>

          <h3>Security and retention</h3>
          <p>We use authentication, account-specific database access controls and server-side secret keys to help protect your information. Access is limited by the permissions configured for the service. No method of transmission or storage is completely secure; please avoid putting highly sensitive information in your workspace or support messages.</p>
          <p>We keep account and workspace information while your account is active. You can delete your account in Account settings, which deletes your workspace data. Support correspondence, operational records and provider-held copies may be retained as needed for support, security or legal obligations, subject to provider retention practices.</p>

          <h3>Your choices and rights</h3>
          <p>You can update or delete workspace content and delete your account in the app. Depending on applicable law, you may also request access, correction, deletion, restriction or portability of your personal information, or object to certain processing. Contact us using the details above. You may lodge a complaint with the Danish Data Protection Agency (Datatilsynet) or another applicable supervisory authority.</p>
        </article>
      </main>
    </>
  );
}
