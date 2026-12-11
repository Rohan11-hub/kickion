import type { PlayerDef } from '../../shared/catalog';
import PixelPlayer, { PixelRects } from './PixelPlayer';
import { ballRects } from '../game/sprite';

/**
 * Your active player balances the ball on one finger while the 3-2-1 clock
 * runs. The ball spins around its base, which sits on the raised hand.
 */
export default function BallSpin({
  player,
  className = 'h-[220px] sm:h-[260px]',
}: {
  player: PlayerDef;
  className?: string;
}) {
  const ball = ballRects();

  return (
    <div className={`relative w-full ${className}`} aria-hidden="true">
      <div className="absolute inset-0 flex items-end justify-center">
        <div className="relative h-full aspect-[3/4] max-w-full">
          <PixelPlayer player={player} className="relative z-0 drop-shadow-[0_14px_18px_rgba(0,0,0,0.45)]" />
          {/* Raised forearm and hand, drawn over the sprite in the player's skin tone. */}
          <svg viewBox="0 0 32 44" className="pointer-events-none absolute inset-0 z-[1] h-full w-full pixelated">
            <rect x="21" y="14" width="2" height="8" fill={player.skin} />
            <rect x="22" y="14" width="1" height="8" fill={player.skinShade} />
            <rect x="20" y="12" width="4" height="2" fill={player.skin} />
            <rect x="20" y="13" width="4" height="1" fill={player.skinShade} />
          </svg>
          <div className="bs3-ball z-[2]">
            <svg viewBox="0 0 8 8" className="pixelated h-full w-full">
              <PixelRects rects={ball} />
            </svg>
          </div>
          <div className="pointer-events-none absolute bottom-1 left-1/2 h-3 w-20 -translate-x-1/2 rounded-full bg-black/40 blur-[3px]" />
        </div>
      </div>
      <span className="sr-only">{player.name} spins a ball on one finger</span>
    </div>
  );
}
