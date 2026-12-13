import { useEffect, useMemo, useState } from 'react';
import type { CSSProperties } from 'react';
import { activePlayerDef, goalById, playerById } from '../../shared/catalog';
import type { AnsweredGoal } from '../../shared/types';
import PixelPlayer from './PixelPlayer';

/** How long each celebration runs before the next question appears. */
const DURATION: Record<string, number> = {
  'tap-in': 1700,
  chip: 2350,
  header: 2100,
  volley: 2150,
  screamer: 2050,
  curved: 2300,
  bicycle: 2450,
};

/** When the ball hits the net, in ms. */
const IMPACT: Record<string, number> = {
  'tap-in': 780,
  chip: 1400,
  header: 1150,
  volley: 1180,
  screamer: 850,
  curved: 1350,
  bicycle: 1450,
};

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

/**
 * Full-screen goal celebration for one answer. The goal type comes from the
 * answer rarity, so each of the seven goals has its own ball flight, keeper
 * reaction and striker movement. The next question only starts when `onDone`
 * fires, which stops double answers.
 */
export default function GoalAnimation({
  goal,
  player,
  totalScore,
  onDone,
  inline = false,
}: {
  goal: AnsweredGoal;
  player: ReturnType<typeof activePlayerDef>;
  totalScore: number;
  onDone: () => void;
  inline?: boolean;
}) {
  const def = goalById(goal.goalId);
  const duration = DURATION[goal.goalId] ?? 1900;
  const impact = IMPACT[goal.goalId] ?? 1000;
  const keeper = playerById('neuer') ?? player;

  const [ticked, setTicked] = useState(0);
  const sparkles = useMemo(
    () =>
      Array.from({ length: goal.tier >= 4 ? 16 : 8 }).map((_, index) => ({
        left: 46 + ((index * 37) % 48),
        bottom: 10 + ((index * 23) % 60),
        delay: (index % 7) * 0.06,
        color: def?.color ?? '#4fe07f',
      })),
    [goal.tier, def?.color],
  );

  useEffect(() => {
    const done = window.setTimeout(onDone, duration + 120);
    return () => window.clearTimeout(done);
  }, [duration, onDone]);

  useEffect(() => {
    let frame = 0;
    const start = performance.now() + impact;
    const tick = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - start) / 550));
      setTicked(Math.round(goal.points * (1 - Math.pow(1 - t, 3))));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [goal.points, impact]);

  const style = {
    '--ga-net-delay': `${impact}ms`,
    '--ga-color': def?.color ?? '#4fe07f',
  } as CSSProperties;

  return (
    <div className={inline ? 'ga-inline' : 'ga-overlay'}>
      <div
        className="ga-stage"
        data-goal={goal.goalId}
        style={style}
        role="status"
        aria-live="assertive"
        aria-label={`Goal. ${goal.goalName}. ${goal.points} points.`}
      >
        <div className="ga-crowd" />
        <div className="ga-light ga-light--left" />
        <div className="ga-light ga-light--right" />
        <div className="ga-boards">
          <span>KICKION</span>
          <span>RARER = BIGGER</span>
          <span>GOAL!</span>
        </div>
        <div className="ga-pitch" />
        <div className="ga-goal">
          <div className="ga-net" />
          <div className="ga-post ga-post--top" />
          <div className="ga-post ga-post--back" />
        </div>
        <div className="ga-speedlines" aria-hidden="true">
          <span />
          <span />
          <span />
        </div>
        {goal.goalId === 'curved' && (
          <div className="ga-wall" aria-hidden="true">
            {[0, 1, 2, 3].map((index) => (
              <span key={index} className="ga-wall-man">
                <i className="ga-wall-head" />
                <i className="ga-wall-body" />
                <i className="ga-wall-shorts" />
                <i className="ga-wall-leg" />
              </span>
            ))}
          </div>
        )}
        {goal.goalId === 'chip' && (
          <div className="ga-slider" aria-hidden="true">
            <i className="ga-slider-body" />
            <i className="ga-slider-head" />
            <i className="ga-slider-leg" />
          </div>
        )}
        {goal.goalId === 'volley' && (
          <div className="ga-dust" aria-hidden="true">
            <span />
            <span />
            <span />
            <span />
          </div>
        )}
        <div className="ga-keeper">
          <PixelPlayer player={keeper} />
        </div>
        <div className="ga-striker">
          <PixelPlayer player={player} />
        </div>
        <div className="ga-ball">
          <Ball />
        </div>
        <div className="ga-flash" />
        {sparkles.map((spark, index) => (
          <span
            key={index}
            className="ga-spark"
            style={{
              left: `${spark.left}%`,
              bottom: `${spark.bottom}%`,
              animationDelay: `${spark.delay + impact / 1000}s`,
              backgroundColor: spark.color,
            }}
          />
        ))}

        <div className="ga-banner">
          <p className="ga-kicker">Goal</p>
          <p className="ga-name">{def?.name ?? goal.goalName}</p>
          <p className="ga-meta">
            {goal.rarityLabel} answer · {goal.answer}
          </p>
        </div>
        <div className="ga-total">
          <span className="ga-total-label">Score</span>
          <span className="ga-total-value">{(totalScore - goal.points + ticked).toLocaleString()}</span>
        </div>
        <div className="ga-points">+{ticked.toLocaleString()}</div>
      </div>
    </div>
  );
}
