import { useMemo } from 'react';

/** Small deterministic random generator so the crowd is stable between renders. */
function rng(seed: number) {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

const CROWD_COLORS = ['#d9682a', '#c2571f', '#e88940', '#a8461a', '#f0a45c', '#2c5a45', '#3a7560', '#e4b45c'];

/** Pixel-art stadium: stands, crowd, floodlights, ad boards and a striped pitch. */
export default function StadiumScene({ compact = false }: { compact?: boolean }) {
  const crowd = useMemo(() => {
    const random = rng(42);
    const dots: { x: number; y: number; f: string }[] = [];
    for (let row = 0; row < 15; row += 1) {
      for (let col = 0; col < 80; col += 1) {
        if (random() > 0.35) continue;
        dots.push({
          x: col * 4 + 2,
          y: 14 + row * 4,
          f: CROWD_COLORS[Math.floor(random() * CROWD_COLORS.length)],
        });
      }
    }
    return dots;
  }, []);

  return (
    <svg
      viewBox="0 0 320 200"
      preserveAspectRatio="xMidYMax slice"
      className="pixelated h-full w-full"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#0a1410" />
          <stop offset="100%" stopColor="#12211a" />
        </linearGradient>
        <linearGradient id="turf" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#1d6c3f" />
          <stop offset="100%" stopColor="#123c26" />
        </linearGradient>
        <linearGradient id="floodlight" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#eafff1" stopOpacity="0.22" />
          <stop offset="100%" stopColor="#eafff1" stopOpacity="0" />
        </linearGradient>
      </defs>

      <rect width="320" height="200" fill="url(#sky)" />

      {/* floodlights */}
      <g opacity="0.8">
        <rect x="34" y="4" width="26" height="3" fill="#2b3b33" />
        <rect x="36" y="7" width="4" height="9" fill="#223029" />
        <rect x="54" y="7" width="4" height="9" fill="#223029" />
        <rect x="34" y="4" width="26" height="2" fill="#dff7e6" opacity="0.85" />
        <polygon points="34,6 60,6 86,54 8,54" fill="url(#floodlight)" />
        <rect x="258" y="4" width="26" height="3" fill="#2b3b33" />
        <rect x="260" y="7" width="4" height="9" fill="#223029" />
        <rect x="278" y="7" width="4" height="9" fill="#223029" />
        <rect x="258" y="4" width="26" height="2" fill="#dff7e6" opacity="0.85" />
        <polygon points="258,6 284,6 312,54 234,54" fill="url(#floodlight)" />
      </g>

      {/* upper stand */}
      <rect x="0" y="10" width="320" height="66" fill="#33261b" />
      <rect x="0" y="10" width="320" height="4" fill="#1a120c" />
      <rect x="0" y="30" width="320" height="1.5" fill="#14100b" opacity="0.8" />
      <rect x="0" y="50" width="320" height="1.5" fill="#14100b" opacity="0.8" />
      <g>
        {crowd.map((dot, index) => (
          <rect key={index} x={dot.x} y={dot.y} width="2" height="2" fill={dot.f} />
        ))}
      </g>
      <rect x="0" y="68" width="320" height="3" fill="#161d19" />
      <rect x="0" y="71" width="320" height="7" fill="#1d3a2c" />
      <rect x="0" y="78" width="320" height="2" fill="#2fd06a" opacity="0.35" />

      {/* advertising hoardings */}
      <rect x="0" y="80" width="320" height="12" fill="#0d1512" />
      <rect x="6" y="83" width="70" height="6" fill="#15251d" />
      <rect x="82" y="83" width="70" height="6" fill="#15251d" />
      <rect x="158" y="83" width="70" height="6" fill="#15251d" />
      <rect x="234" y="83" width="80" height="6" fill="#15251d" />
      <text x="12" y="88" fill="#4fe07f" fontSize="5" fontFamily="monospace" opacity="0.8">
        KICKION
      </text>
      <text x="88" y="88" fill="#f6c445" fontSize="5" fontFamily="monospace" opacity="0.7">
        RARER = BIGGER
      </text>
      <text x="164" y="88" fill="#9aa8a1" fontSize="5" fontFamily="monospace" opacity="0.7">
        SEVEN GOALS
      </text>
      <text x="240" y="88" fill="#4fe07f" fontSize="5" fontFamily="monospace" opacity="0.8">
        PLAY BOLD
      </text>

      {/* pitch */}
      <rect x="0" y="92" width="320" height="108" fill="url(#turf)" />
      {Array.from({ length: 8 }).map((_, index) => (
        <rect
          key={index}
          x="0"
          y={92 + index * 13.5}
          width="320"
          height={index % 2 === 0 ? 13.5 : 6.75}
          fill="#000"
          opacity={index % 2 === 0 ? 0.14 : 0}
        />
      ))}
      {/* turf texture */}
      {Array.from({ length: 46 }).map((_, index) => (
        <rect
          key={`t${index}`}
          x={(index * 37) % 312}
          y={96 + ((index * 53) % 96)}
          width="3"
          height="1"
          fill="#7af0a4"
          opacity="0.08"
        />
      ))}

      {/* pitch markings */}
      <g fill="none" stroke="#c9e8d4" strokeWidth="1" opacity="0.35">
        <rect x="8" y="100" width="304" height="94" />
        <line x1="8" y1="150" x2="312" y2="150" strokeDasharray="6 6" />
        <ellipse cx="160" cy="150" rx="34" ry="14" />
        <rect x="104" y="100" width="112" height="30" />
        <rect x="126" y="100" width="68" height="14" />
      </g>

      {/* goal */}
      {!compact && (
        <g opacity="0.9" transform="translate(238 104)">
          <rect x="0" y="0" width="62" height="1.5" fill="#dfeae4" />
          <rect x="0" y="0" width="1.5" height="26" fill="#dfeae4" />
          <rect x="60" y="0" width="1.5" height="26" fill="#dfeae4" />
          <g stroke="#dfeae4" strokeWidth="0.6" opacity="0.45">
            {Array.from({ length: 12 }).map((_, i) => (
              <line key={`v${i}`} x1={2 + i * 5} y1="1" x2={2 + i * 5} y2="26" />
            ))}
            {Array.from({ length: 5 }).map((_, i) => (
              <line key={`h${i}`} x1="1" y1={4 + i * 5} x2="61" y2={4 + i * 5} />
            ))}
          </g>
          <rect x="0" y="25" width="62" height="1.5" fill="#dfeae4" opacity="0.35" />
        </g>
      )}

      {/* corner flag */}
      <g opacity="0.55">
        <rect x="12" y="176" width="1" height="14" fill="#dfeae4" />
        <rect x="13" y="176" width="6" height="4" fill="#f6c445" />
      </g>

      {/* atmosphere */}
      <rect x="0" y="0" width="320" height="200" fill="url(#sky)" opacity="0.08" />
    </svg>
  );
}
