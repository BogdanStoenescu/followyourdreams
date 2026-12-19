import './globals.css';
import Link from 'next/link';

export const metadata = {
  title: 'Follow Your Dreams',
  description: 'Turn dreams into objectives, goals and actions.'
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>
        {children}
        <footer className="site-footer">
          <nav aria-label="Support and legal">
            <Link href="/support">Support</Link>
            <Link href="/privacy-policy">Privacy policy</Link>
            <Link href="/terms-of-service">Terms of service</Link>
          </nav>
        </footer>
      </body>
    </html>
  );
}
