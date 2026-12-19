import Image from 'next/image';
import Link from 'next/link';

export default function Brand() {
  return (
    <Link className="brand" href="/" aria-label="Follow Your Dreams home">
      <Image
        className="brand-logo"
        src="/dreamsdojo-logo.png"
        alt="DreamsDojo"
        width={768}
        height={768}
        priority
      />
      <span className="brand-copy">
        <p className="eyebrow">Make it happen</p>
        <h1>Follow Your Dreams</h1>
      </span>
    </Link>
  );
}
