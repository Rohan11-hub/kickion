import { goalById } from '../../shared/catalog';
import type { GoalId } from '../../shared/catalog';

/**
 * Small goal animation used on the results screen: the ball flies into the net
 * and the finished goal type is stamped on top.
 */
export default function GoalScene({ goalId }: { goalId: GoalId }) {
  const goal = goalById(goalId);
  const color = goal?.color ?? '#4fe07f';

  return (
    <div
      className="relative mx-auto mt-6 h-40 w-full max-w-xl overflow-hidden rounded-lg border border-ink-600 sm:h-48"
      style={{ background: 'linear-gradient(180deg, #10241a 0%, #14422a 55%, #0f3220 100%)' }}
      aria-hidden="true"
    >
      {/* crowd + ad board */}
      <div className="absolute inset-x-0 top-0 h-8 bg-[#241a12]" />
      <div className="absolute inset-x-0 top-0 h-8 opacity-70 dotgrid" />
      <div className="absolute inset-x-0 top-8 h-4 border-y border-ink-950/40 bg-[#0e1713]" />

      {/* pitch lines */}
      <div className="absolute inset-x-0 bottom-0 top-12">
        <div className="absolute inset-x-0 top-1/2 h-px bg-white/20" />
        <div className="absolute left-1/2 top-1/2 h-16 w-32 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/15" />
      </div>

      {/* goal */}
      <svg viewBox="0 0 100 52" className="pixelated absolute bottom-2 right-4 h-24 w-40 sm:h-28 sm:w-48">
        <rect x="2" y="4" width="96" height="2" fill="#e8f4ec" />
        <rect x="2" y="4" width="2" height="44" fill="#e8f4ec" />
        <rect x="96" y="4" width="2" height="44" fill="#e8f4ec" />
        <g stroke="#e8f4ec" strokeWidth="0.5" opacity="0.4">
          {Array.from({ length: 16 }).map((_, index) => (
            <line key={index} x1={4 + index * 6} y1="5" x2={4 + index * 6} y2="48" />
          ))}
          {Array.from({ length: 7 }).map((_, index) => (
            <line key={`h${index}`} x1="3" y1={8 + index * 6} x2="97" y2={8 + index * 6} />
          ))}
        </g>
      </svg>

      {/* ball */}
      <div className="shot-ball">
        <div className="pixelated relative h-7 w-7">
          <svg viewBox="0 0 8 8" className="h-full w-full">
            <rect x="2" y="0" width="4" height="1" fill="#f7f8f4" />
            <rect x="1" y="1" width="6" height="1" fill="#f7f8f4" />
            <rect x="0" y="2" width="8" height="4" fill="#f7f8f4" />
            <rect x="1" y="6" width="6" height="1" fill="#f7f8f4" />
            <rect x="3" y="2" width="2" height="2" fill="#16211b" />
            <rect x="0" y="4" width="1" height="1" fill="#16211b" />
            <rect x="7" y="4" width="1" height="1" fill="#16211b" />
            <rect x="3" y="6" width="2" height="1" fill="#16211b" />
          </svg>
        </div>
      </div>

      {/* stamp */}
      <div className="absolute inset-0 flex items-start justify-start pl-5 pt-9 sm:pl-7">
        <div className="goal-stamp">
          <p className="text-[10px] font-bold uppercase tracking-[0.3em] text-white/60">Goal</p>
          <p className="text-2xl font-extrabold leading-tight sm:text-3xl" style={{ color }}>
            {goal?.name ?? 'Goal'}
          </p>
          <p className="text-sm font-bold text-white/80">+{goal?.points?.toLocaleString() ?? 0} points</p>
        </div>
      </div>

      <div
        className="goal-flash pointer-events-none absolute inset-0"
        style={{ backgroundColor: color }}
      />
    </div>
  );
}
