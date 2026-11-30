import Link from 'next/link';

export default function Brand() {
  return (
    <Link className="brand" href="/" aria-label="Follow Your Dreams home">
      <p className="eyebrow">Make it happen</p>
      <h1>Follow Your Dreams</h1>
    </Link>
  );
}
