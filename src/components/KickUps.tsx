import { useMemo } from 'react';
import { playerById, type PlayerDef } from '../../shared/catalog';
import PixelPlayer, { PixelRects } from './PixelPlayer';
import { ballRects, bodyRects, legRects } from '../game/sprite';

interface KickUpsProps {
  player: PlayerDef;
  size?: 'hero' | 'scene';
  showShadow?: boolean;
}

/**
 * The homepage hero: the selected player keeps the ball up in a seamless loop.
 * The ball path (CSS `ball-cycle`) and the two leg lifts share one 1.5s cycle.
 */
export default function KickUps({ player, size = 'hero', showShadow = true }: KickUpsProps) {
  const ball = useMemo(() => ballRects(), []);

  return (
    <div className={`relative w-full ${size === 'hero' ? 'h-[280px] sm:h-[380px] lg:h-[450px]' : 'h-[190px] sm:h-[230px]'}`}>
      <div className="absolute inset-0 flex items-end justify-center pb-2">
        <div className="relative h-full aspect-[3/4] max-w-full">
          <PixelPlayer player={player} animate className="relative z-0 drop-shadow-[0_18px_24px_rgba(0,0,0,0.45)]" />
          <div className="kp-ball-layer z-10" aria-hidden="true">
            <svg viewBox="0 0 8 8" className="pixelated h-full w-full">
              <PixelRects rects={ball} />
            </svg>
          </div>
          {showShadow && (
            <div className="pointer-events-none absolute bottom-1 left-1/2 h-3 w-24 -translate-x-1/2 rounded-full bg-black/40 blur-[3px]" />
          )}
        </div>
      </div>
      <span className="sr-only">{player.name} performs kick-ups</span>
    </div>
  );
}

/** Small portrait (head and shoulders) used in lists and menus. */
export function PlayerAvatar({
  playerId,
  className = 'h-10 w-10',
}: {
  playerId: string;
  className?: string;
}) {
  const player = playerById(playerId) ?? playerById('rookie')!;
  return (
    <span
      className={`${className} inline-flex items-center justify-center overflow-hidden rounded border border-ink-600 bg-ink-800`}
    >
      <svg viewBox="7 2 18 18" className="pixelated h-full w-full" aria-hidden="true">
        <PixelRects rects={bodyRects(player)} />
      </svg>
    </span>
  );
}

export { legRects };
