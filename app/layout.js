import './globals.css';

export const metadata = {
  title: 'Follow Your Dreams',
  description: 'Turn dreams into objectives, goals and actions.'
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
