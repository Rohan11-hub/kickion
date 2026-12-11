import type { PlayerDef } from '../../shared/catalog';
import { bodyRects, legRects, type PixelRect } from '../game/sprite';

function Rects({ rects }: { rects: PixelRect[] }) {
  return (
    <>
      {rects.map((rect, index) => (
        <rect
          key={index}
          x={rect.x}
          y={rect.y}
          width={rect.w}
          height={rect.h}
          fill={rect.f}
          shapeRendering="crispEdges"
        />
      ))}
    </>
  );
}

interface PixelPlayerProps {
  player: PlayerDef;
  /** Animate the kick-up legs and body bob. */
  animate?: boolean;
  className?: string;
  title?: string;
}

/**
 * Draws a KICKION player from the pixel grid in game/sprite.ts.
 * Animation uses SMIL transforms in the sprite's own units, so the loop stays
 * crisp at every screen size.
 */
export default function PixelPlayer({ player, animate = false, className, title }: PixelPlayerProps) {
  return (
    <svg
      viewBox="0 0 32 44"
      className={`pixelated h-full w-full ${className ?? ''}`}
      role="img"
      aria-label={title ?? `${player.name} pixel-art footballer`}
    >
      <ellipse cx="16" cy="43" rx="10" ry="1.4" fill="#000" opacity="0.35" />
      <g>
        {animate && (
          <animateTransform
            attributeName="transform"
            type="rotate"
            dur="1.5s"
            repeatCount="indefinite"
            values="0 13 33; 0 13 33; 0 13 33; 0 13 33; 0 13 33; -14 13 33; 0 13 33"
            keyTimes="0;0.55;0.7;0.8;0.86;0.93;1"
          />
        )}
        <Rects rects={legRects(player, 'left')} />
      </g>
      <g>
        {animate && (
          <animateTransform
            attributeName="transform"
            type="rotate"
            dur="1.5s"
            repeatCount="indefinite"
            values="0 19 33; -14 19 33; 0 19 33; 0 19 33; 0 19 33; 0 19 33; 0 19 33"
            keyTimes="0;0.08;0.2;0.5;0.8;0.9;1"
          />
        )}
        <Rects rects={legRects(player, 'right')} />
      </g>
      <g>
        {animate && (
          <animateTransform
            attributeName="transform"
            type="translate"
            dur="1.5s"
            repeatCount="indefinite"
            values="0 0; 0 -1.2; 0 0.4; 0 0; 0 -1.2; 0 0.4; 0 0"
            keyTimes="0;0.2;0.35;0.5;0.68;0.82;1"
          />
        )}
        <Rects rects={bodyRects(player)} />
      </g>
    </svg>
  );
}

export { Rects as PixelRects };
