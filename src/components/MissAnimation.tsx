import { useEffect } from 'react';
import type { CSSProperties } from 'react';
import { activePlayerDef } from '../../shared/catalog';
import PixelPlayer from './PixelPlayer';

const DURATION = 1600;

function Ball() {
  return (
    <svg viewBox="0 0 8 8" className="h-full w-full" aria-hidden="true">
      <rect x="2" y="0" width="4" height="1" fill="#f7f8f4" />
      <rect x="1" y="1" width="6" height="1" fill="#f7f8f4" />
      <rect x="0" y="2" width="8" height="4" fill="#f7f8f4" />
      <rect x="1" y="6" width="6" height="1" fill="#f7f8f4" />
      <rect x="3" y="2" width="2" height="2" fill="#16211b" />
      <rect x="0" y="4" width="1" height="1" fill="#16211b" />
      <rect x="7" y="4" width="1" height="1" fill="#16211b" />
      <rect x="3" y="6" width="2" height="1" fill="#16211b" />
    </svg>
  );
}

export default function MissAnimation({
  player,
  onDone,
  inline = true,
}: {
  player: ReturnType<typeof activePlayerDef>;
  onDone: () => void;
  inline?: boolean;
}) {
  useEffect(() => {
    const done = window.setTimeout(onDone, DURATION + 120);
    return () => window.clearTimeout(done);
  }, [onDone]);

  const style = {
    '--ga-net-delay': '900ms',
    '--ga-color': '#9aa8a1',
  } as CSSProperties;

  return (
    <div className={inline ? 'ga-inline' : 'ga-overlay'}>
      <div
        className="ga-stage"
        data-goal="miss"
        style={style}
        role="status"
        aria-live="assertive"
        aria-label="Miss. No goal."
      >
        <div className="ga-crowd" />
        <div className="ga-light ga-light--left" />
        <div className="ga-light ga-light--right" />
        <div className="ga-boards">
          <span>KICKION</span>
          <span>TIME UP</span>
          <span>MISS</span>
        </div>
        <div className="ga-pitch" />
        <div className="ga-goal">
          <div className="ga-net" />
          <div className="ga-post ga-post--top" />
          <div className="ga-post ga-post--back" />
        </div>
        <div className="ga-keeper">
          <PixelPlayer player={player} />
        </div>
        <div className="ga-striker">
          <PixelPlayer player={player} />
        </div>
        <div className="ga-ball">
          <Ball />
        </div>
        <div className="ga-flash" style={{ background: '#9aa8a1' }} />

        <div className="ga-banner">
          <p className="ga-kicker">Miss</p>
          <p className="ga-name" style={{ color: '#9aa8a1' }}>No goal</p>
          <p className="ga-meta">Time ran out · No answer</p>
        </div>
        <div className="ga-points" style={{ color: '#9aa8a1' }}>+0</div>
      </div>
    </div>
  );
}