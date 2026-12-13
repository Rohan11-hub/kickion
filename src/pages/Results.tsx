import { useEffect, useMemo, useState } from 'react';
import { useLocation, useParams } from 'react-router-dom';
import { GOALS, activePlayerDef, goalByTier } from '../../shared/catalog';
import type { GameSummary } from '../../shared/types';
import { LinkButton, Panel, Points, Spinner, Button, Chip, ErrorNote } from '../components/ui';
import GoalBadge from '../components/GoalBadge';
import GoalAnimation from '../components/GoalAnimation';
import GoalScene from '../components/GoalScene';
import { useAuth } from '../state/AuthContext';
import { api, ApiError } from '../lib/api';
import { playSound } from '../lib/sound';

function Confetti() {
  const pieces = useMemo(
    () =>
      Array.from({ length: 46 }).map((_, index) => ({
        left: (index * 37) % 100,
        delay: (index % 11) * 0.13,
        duration: 2.4 + ((index * 7) % 18) / 10,
        color: ['#4fe07f', '#f6c445', '#7ac7f0', '#ff4d78', '#f2f2f2'][index % 5],
        rotate: (index * 53) % 360,
      })),
    [],
  );
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
      {pieces.map((piece, index) => (
        <span
          key={index}
          className="confetti-piece"
          style={{
            left: `${piece.left}%`,
            animationDelay: `${piece.delay}s`,
            animationDuration: `${piece.duration}s`,
            backgroundColor: piece.color,
            transform: `rotate(${piece.rotate}deg)`,
          }}
        />
      ))}
    </div>
  );
}

function useCountUp(target: number, duration = 1100) {
  const [value, setValue] = useState(0);
  useEffect(() => {
    let frame = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setValue(Math.round(target * eased));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, duration]);
  return value;
}

export default function Results() {
  const { gameId } = useParams();
  const location = useLocation();
  const { user, refresh } = useAuth();
  const stateSummary = (location.state as { summary?: GameSummary } | null)?.summary;

  const [summary, setSummary] = useState<GameSummary | null>(stateSummary ?? null);
  const [loading, setLoading] = useState(!stateSummary);
  const [error, setError] = useState('');

  useEffect(() => {
    if (stateSummary) return;
    if (!gameId) {
      setError('No game selected. Play a game to see results.');
      setLoading(false);
      return;
    }
    api
      .get<GameSummary>(`/game/${gameId}`)
      .then((data) => {
        setSummary(data);
        void refresh();
      })
      .catch((err) => setError(err instanceof ApiError ? err.message : 'Could not load this game.'))
      .finally(() => setLoading(false));
  }, [gameId, stateSummary, refresh]);

  const bestGoal = useMemo(() => {
    if (!summary || summary.goals.length === 0) return null;
    return [...summary.goals].sort((a, b) => b.points - a.points)[0];
  }, [summary]);

  const shownScore = useCountUp(summary?.score ?? 0);
  const player = activePlayerDef(user?.activePlayer);

  /* Full-time celebration: every goal from this game plays in order. The
     individual answers no longer show a celebration, so this is the payoff. */
  const scored = useMemo(() => summary?.goals.filter((goal) => !goal.missed) ?? [], [summary]);
  const [reelStep, setReelStep] = useState(0);
  const [reelOn, setReelOn] = useState(true);
  const reel = reelOn ? scored[reelStep] : undefined;
  const reelTotal = scored
    .slice(0, reelStep + 1)
    .reduce((sum, goal) => sum + goal.points, 0);

  useEffect(() => {
    // Wait for the summary: before it loads the goal list is empty, and that
    // must not switch the celebration off.
    if (!summary) return;
    if (reelOn && reelStep >= scored.length) setReelOn(false);
  }, [summary, reelOn, reelStep, scored.length]);

  useEffect(() => {
    if (summary) playSound('goal');
  }, [summary]);

  if (loading) return <Spinner label="Loading results" />;

  if (error || !summary) {
    return (
      <div className="shell py-16">
        <Panel className="mx-auto max-w-lg p-6">
          <h1 className="text-2xl">No result to show</h1>
          <ErrorNote>{error || 'This game has no result yet.'}</ErrorNote>
          <div className="mt-5 flex gap-3">
            <LinkButton to="/play">Play a game</LinkButton>
            <LinkButton to="/" variant="secondary">Home</LinkButton>
          </div>
        </Panel>
      </div>
    );
  }

  const rarestTier = Math.max(...summary.goals.map((goal) => goal.tier));
  const celebration = bestGoal ? goalByTier(bestGoal.tier) : GOALS[0];
  const perfect = summary.score === 7000;
  const tally = GOALS.map((goal) => ({
    ...goal,
    count: summary.goals.filter((item) => !item.missed && item.goalId === goal.id).length,
  })).filter((goal) => goal.count > 0);
  const missedCount = summary.goals.filter((item) => item.missed).length;

  return (
    <div className="relative overflow-hidden">
      <Confetti />
      <div className="shell relative py-8 sm:py-12">
        {/* celebration */}
        <div className="relative mx-auto max-w-3xl text-center">
          <div
            className="goal-burst pointer-events-none absolute left-1/2 top-6 h-48 w-48 -translate-x-1/2 rounded-full"
            style={{ background: `radial-gradient(circle, ${celebration.color}55, transparent 65%)` }}
          />
          <Chip color="turf" className="relative">
            {perfect ? 'Perfect game' : rarestTier >= 6 ? 'Iconic finishing' : rarestTier >= 4 ? 'Clinical' : 'Full time'}
          </Chip>
          <h1 className="relative mt-4 text-sm font-bold uppercase tracking-[0.3em] text-zinc-400">Full time</h1>
          <p className="relative mt-1 text-[11px] uppercase tracking-[0.2em] text-zinc-600">{summary.gameId.slice(0, 8)}</p>

          <div className="relative mt-4 flex items-end justify-center gap-2">
            <span className="text-5xl font-extrabold tabular-nums text-white sm:text-7xl">{shownScore.toLocaleString()}</span>
            <span className="pb-2 text-xs uppercase tracking-[0.2em] text-zinc-500">points</span>
          </div>

          {reel ? (
            <div className="relative mx-auto mt-4 aspect-video w-full max-w-2xl overflow-hidden rounded-lg border border-ink-600">
              <GoalAnimation
                goal={reel}
                player={player}
                totalScore={reelTotal}
                onDone={() => setReelStep((step) => step + 1)}
                inline
              />
              <button
                type="button"
                onClick={() => setReelOn(false)}
                className="absolute right-2 top-2 z-30 rounded border border-white/20 bg-black/50 px-2 py-1 text-[10px] uppercase tracking-wider text-white/70 hover:text-white"
              >
                Skip {reelStep + 1}/{scored.length}
              </button>
            </div>
          ) : (
            <div className="relative flex flex-col items-center gap-2">
              <GoalScene goalId={celebration.id} />
              {scored.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setReelStep(0);
                    setReelOn(true);
                  }}
                  className="text-[10px] uppercase tracking-[0.18em] text-gold-400 hover:text-gold-500"
                >
                  Watch the {scored.length} goals again
                </button>
              )}
            </div>
          )}

          <div className="relative mx-auto mt-5 w-full max-w-md">
            <div className="relative overflow-hidden rounded-lg border border-ink-600 bg-ink-900/80 p-4">
              <div className="flex items-center justify-between gap-3">
                <div className="text-left">
                  <p className="text-[10px] uppercase tracking-[0.2em] text-zinc-500">Best finish</p>
                  <p className="mt-1 text-lg font-bold" style={{ color: celebration.color }}>
                    {celebration.name}
                  </p>
                  <p className="text-[11px] text-zinc-500">{celebration.blurb}</p>
                </div>
                <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full border" style={{ borderColor: `${celebration.color}66`, backgroundColor: `${celebration.color}12` }}>
                  <span className="text-2xl font-extrabold" style={{ color: celebration.color }}>
                    +{celebration.points}
                  </span>
                </div>
              </div>
              <div className="mt-3 h-1.5 overflow-hidden rounded bg-ink-700">
                <div
                  className="bar-fill h-full"
                  style={{ width: `${(summary.score / 7000) * 100}%`, backgroundColor: celebration.color }}
                />
              </div>
              <p className="mt-2 text-[11px] text-zinc-500">
                {summary.score.toLocaleString()} of 7,000 points from seven answers
              </p>
            </div>
          </div>

          <div className="relative mt-4 flex flex-wrap items-center justify-center gap-3">
            <span className="inline-flex items-center gap-2 rounded border border-ink-600 bg-ink-900/80 px-3 py-2 text-sm">
              <span className="text-[10px] uppercase tracking-wider text-zinc-500">Balance</span>
              <Points amount={summary.newBalance} className="text-turf-300" />
            </span>
            <span className="inline-flex items-center gap-2 rounded border border-ink-600 bg-ink-900/80 px-3 py-2 text-sm">
              <span className="text-[10px] uppercase tracking-wider text-zinc-500">Player</span>
              <span className="font-semibold text-white">{player.name}</span>
            </span>
          </div>
        </div>

        {/* goals */}
        <div className="mx-auto mt-10 grid max-w-5xl gap-4 lg:grid-cols-[1.4fr_1fr]">
          <Panel className="p-5">
            <h2 className="text-base">Your seven answers</h2>
            <ul className="mt-3 divide-y divide-ink-700/70">
              {summary.goals.map((goal, index) => (
                <li key={`${goal.questionId}-${index}`} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                  <div className="min-w-0">
                    <p className="text-sm text-zinc-200">
                      <span className="mr-2 text-[10px] text-zinc-600">{String(index + 1).padStart(2, '0')}</span>
                      {goal.answer}
                    </p>
                    <p className="truncate text-[11px] text-zinc-500">{goal.questionPrompt}</p>
                    {goal.sources && goal.sources.length > 0 && (
                      <a
                        href={goal.sources[0].url}
                        target="_blank"
                        rel="noreferrer noopener"
                        className="truncate text-[10px] text-sky-300 underline decoration-sky-300/40 hover:text-sky-200"
                      >
                        {goal.sources[0].title || goal.sources[0].url}
                      </a>
                    )}
                    {!goal.missed && goal.checkedBy === 'dataset' && (
                      <p className="text-[10px] text-zinc-600">Checked against the answer dataset</p>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    {goal.missed ? (
                      <span className="text-[10px] uppercase tracking-wider text-zinc-500">Time out</span>
                    ) : (
                      <GoalBadge goalId={goal.goalId} size="sm" showPoints={false} />
                    )}
                    <span className="w-12 text-right text-sm font-bold tabular-nums text-zinc-200">
                      {goal.missed ? '—' : `+${goal.points}`}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          </Panel>

          <div className="space-y-4">
            <Panel className="p-5">
              <h2 className="text-base">Goal mix</h2>
              <ul className="mt-3 space-y-2">
                {tally.map((goal) => (
                  <li key={goal.id} className="flex items-center gap-2">
                    <span className="w-28 shrink-0 text-[10px] uppercase tracking-wider" style={{ color: goal.color }}>
                      {goal.name}
                    </span>
                    <span className="h-2 flex-1 overflow-hidden rounded bg-ink-700">
                      <span
                        className="bar-fill block h-full"
                        style={{ width: `${(goal.count / 7) * 100}%`, backgroundColor: goal.color }}
                      />
                    </span>
                    <span className="w-4 text-right text-xs tabular-nums text-zinc-400">×{goal.count}</span>
                  </li>
                ))}
              </ul>
              <div className="mt-4 border-t border-ink-700 pt-3 text-sm">
                {missedCount > 0 && (
                  <div className="mb-1 flex items-center justify-between">
                    <span className="text-zinc-400">Rounds missed</span>
                    <span className="tabular-nums text-zinc-300">{missedCount}</span>
                  </div>
                )}
                <div className="flex items-center justify-between">
                  <span className="text-zinc-400">Game total</span>
                  <span className="font-bold text-white tabular-nums">{summary.score.toLocaleString()}</span>
                </div>
                <div className="mt-1 flex items-center justify-between">
                  <span className="text-zinc-400">New balance</span>
                  <Points amount={summary.newBalance} className="text-turf-300" />
                </div>
              </div>
            </Panel>

            <Panel className="p-5">
              <h2 className="text-base">Next</h2>
              <p className="mt-1 text-xs leading-relaxed text-zinc-400">
                Points are already in your account. Spend them in the shop or go again for a rarer set
                of answers.
              </p>
              <div className="mt-4 flex flex-col gap-2">
                <LinkButton to="/play">Play again</LinkButton>
                <LinkButton to="/shop" variant="secondary">Shop players</LinkButton>
                <LinkButton to="/" variant="ghost">Home</LinkButton>
              </div>
            </Panel>
          </div>
        </div>

        <div className="mx-auto mt-6 flex max-w-5xl items-center justify-between rounded border border-ink-700 bg-ink-900/60 px-4 py-3 text-[11px] text-zinc-500">
          <span>Every point above is also your currency.</span>
          <LinkButton to="/leaderboard" variant="ghost" size="sm">Leaderboard</LinkButton>
        </div>

        {!user && (
          <div className="mx-auto mt-4 max-w-5xl">
            <ErrorNote>Sign in to keep your points and buy players.</ErrorNote>
          </div>
        )}
      </div>
    </div>
  );
}
