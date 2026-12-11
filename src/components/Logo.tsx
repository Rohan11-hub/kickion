import { Link } from 'react-router-dom';

/** KICKION wordmark with a pixel football as the counter of the "O". */
export default function Logo({ size = 'md', asLink = true }: { size?: 'sm' | 'md' | 'lg'; asLink?: boolean }) {
  const text = size === 'sm' ? 'text-lg' : size === 'lg' ? 'text-4xl sm:text-5xl' : 'text-2xl';

  const mark = (
    <span className="inline-flex items-end gap-2">
      <svg viewBox="0 0 16 16" className="pixelated h-[1em] w-[1em]" aria-hidden="true">
        <rect x="6" y="1" width="4" height="1" fill="#f7f8f4" />
        <rect x="4" y="2" width="8" height="1" fill="#f7f8f4" />
        <rect x="3" y="3" width="10" height="10" fill="#f7f8f4" />
        <rect x="4" y="13" width="8" height="1" fill="#f7f8f4" />
        <rect x="6" y="14" width="4" height="1" fill="#f7f8f4" />
        <rect x="7" y="5" width="2" height="2" fill="#0b100e" />
        <rect x="5" y="8" width="2" height="1" fill="#0b100e" />
        <rect x="9" y="8" width="2" height="1" fill="#0b100e" />
        <rect x="7" y="10" width="2" height="2" fill="#0b100e" />
        <rect x="3" y="6" width="1" height="4" fill="#0b100e" opacity="0.25" />
      </svg>
      <span className={`${text} font-extrabold leading-none tracking-tight text-white`}>
        KICK<span className="text-turf-400">I</span>ON
      </span>
    </span>
  );

  if (!asLink) return mark;
  return (
    <Link to="/" aria-label="KICKION home" className="transition-opacity hover:opacity-90">
      {mark}
    </Link>
  );
}
