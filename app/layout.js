import './globals.css';
import Link from 'next/link';
import ThemeToggle from './theme-toggle.js';

export const metadata = {
  title: 'Follow Your Dreams',
  description: 'Turn dreams into objectives, goals and actions.'
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: `try {
          if (localStorage.getItem('theme') === 'dark') document.documentElement.dataset.theme = 'dark';
        } catch (error) {
          console.warn('Could not restore theme preference:', error);
        }` }} />
      </head>
      <body>
        <div className="theme-bar"><ThemeToggle /></div>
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
