import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { activePlayerDef, type GoalId } from '../../shared/catalog';
import type { AnsweredGoal, GameSummary, RunAnswerResponse, RunRoundView, RunStartResponse } from '../../shared/types';
import GoalAnimation from '../components/GoalAnimation';
import StadiumScene from '../components/StadiumScene';
import BallSpin from '../components/BallSpin';
import GoalBadge from '../components/GoalBadge';
import { Button, Chip, ErrorNote, LinkButton, Panel, Points, Spinner } from '../components/ui';
import { AnswerRejected, Verifying } from '../components/AnswerResult';
import { useAuth } from '../state/AuthContext';
import { api, ApiError } from '../lib/api';
import { playSound } from '../lib/sound';

type Phase = 'idle' | 'loading' | 'playing' | 'verifying' | 'success' | 'rejected' | 'failed' | 'timeout' | 'over';

const SECONDS = 20;
const ROUND_MS = SECONDS * 1000;
const MIN_VERIFY_MS = 650;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function ClubCard({ round }: { round: RunRoundView }) {
  return (
    <div className="flex flex-1 items-center gap-3 rounded border border-ink-600 bg-ink-900/80 px-3 py-3">
      <img
        src={round.club.crest}
        alt={`${round.club.name} crest`}
        className="h-11 w-11 shrink-0 object-contain"
      />
      <span className="min-w-0">
        <span className="block truncate text-sm font-bold text-white sm:text-base">{round.club.name}</span>
        <span className="block text-[10px] uppercase tracking-[0.18em] text-zinc-500">Club</span>
      </span>
    </div>
  );
}

function CountryCard({ round }: { round: RunRoundView }) {
  return (
    <div className="flex flex-1 items-center gap-3 rounded border border-ink-600 bg-ink-900/80 px-3 py-3">
      <img
        src={round.country.flag}
        alt={`${round.country.name} flag`}
        className="h-8 w-11 shrink-0 rounded-sm border border-black/40 object-cover"
      />
      <span className="min-w-0">
        <span className="block truncate text-sm font-bold text-white sm:text-base">{round.country.name}</span>
        <span className="block text-[10px] uppercase tracking-[0.18em] text-zinc-500">Country</span>
      </span>
    </div>
  );
}

export default function ThreeTwoOne() {
  const { user, loading } = useAuth();
  const player = activePlayerDef(user?.activePlayer);

  const [gameId, setGameId] = useState<string | null>(null);
  const [round, setRound] = useState<RunRoundView | null>(null);
  const [phase, setPhase] = useState<Phase>('idle');
  const [input, setInput] = useState('');
  const [error, setError] = useState('');
  const [streak, setStreak] = useState(0);
  const [score, setScore] = useState(0);
  const [left, setLeft] = useState(ROUND_MS);
  const [deadline, setDeadline] = useState<number | null>(null);
  const [lastAnswer, setLastAnswer] = useState<{ name: string; goalId: GoalId; points: number } | null>(null);
  const [celebration, setCelebration] = useState<{ goal: AnsweredGoal; score: number; next: RunRoundView | null } | null>(null);
  const [rejection, setRejection] = useState<{ status: 'incorrect' | 'ambiguous' | 'unverifiable'; message: string } | null>(null);
  const [over, setOver] = useState<{ summary?: GameSummary; reason: 'wrong' | 'timeout' } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const timeoutRef = useRef<() => void>(() => {});

  const playerName = player.name;

  const start = useCallback(async () => {
    setPhase('loading');
    setError('');
    setOver(null);
    setRejection(null);
    setStreak(0);
    setScore(0);
    setInput('');
    try {
      const data = await api.post<RunStartResponse>('/321/start');
      setGameId(data.gameId);
      setRound(data.round);
      setStreak(data.streak);
      setScore(data.score);
      setDeadline(Date.now() + data.seconds * 1000);
      setLeft(data.seconds * 1000);
      setPhase('playing');
      playSound('whistle');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not start the game.');
      setPhase('idle');
    }
  }, []);

  const nextRound = useCallback(() => {
    setInput('');
    setError('');
    setRejection(null);
    setDeadline(Date.now() + ROUND_MS);
    setLeft(ROUND_MS);
    setPhase('playing');
  }, []);

  const finishCelebration = useCallback(() => {
    if (celebration?.next) setRound(celebration.next);
    setCelebration(null);
    nextRound();
  }, [celebration, nextRound]);

  const endRun = useCallback((res: RunAnswerResponse, reason: 'wrong' | 'timeout') => {
    setDeadline(null);
    setScore(res.score);
    setStreak(res.streak);
    setOver({ summary: res.summary, reason });
    setPhase('over');
  }, []);

  const submit = async () => {
    if (!gameId || !round || phase !== 'playing') return;
    const answer = input.trim();
    if (!answer) {
      setError('Type a player first.');
      return;
    }
    setPhase('verifying');
    setError('');
    setRejection(null);
    const startedAt = Date.now();
    try {
      const res = await api.post<RunAnswerResponse>(`/321/${gameId}/answer`, {
        roundId: round.roundId,
        answer,
      });
      const elapsed = Date.now() - startedAt;
      if (elapsed < MIN_VERIFY_MS) await sleep(MIN_VERIFY_MS - elapsed);

      if (res.accepted && res.goal) {
        setLastAnswer({ name: res.goal.answer, goalId: res.goal.goalId, points: res.goal.points });
        setScore(res.score);
        setStreak(res.streak);
        playSound('goal');
        // Play the goal on the spot, then load the next club + country.
        setCelebration({ goal: res.goal, score: res.score, next: res.nextRound ?? null });
        setPhase('success');
        return;
      }

      if (res.runOver) {
        playSound('error');
        endRun(res, 'wrong');
        return;
      }

      if (res.nextRound) {
        // A wrong answer skips this round instead of ending the run.
        setScore(res.score);
        setStreak(res.streak);
        setRejection({
          status: 'incorrect',
          message: res.message ?? 'That answer did not count. Skipped to the next round.',
        });
        playSound('error');
        setPhase('rejected');
        window.setTimeout(() => {
          setRound(res.nextRound!);
          setRejection(null);
          setInput('');
          setDeadline(Date.now() + ROUND_MS);
          setLeft(ROUND_MS);
          setPhase('playing');
        }, 900);
        return;
      }

      setRejection({
        status: res.verdict === 'ambiguous' ? 'ambiguous' : res.verdict === 'unverifiable' ? 'unverifiable' : 'incorrect',
        message: res.message ?? 'That answer did not count. Try another player.',
      });
      playSound('error');
      // The clock keeps running: a rejected name does not buy extra time.
      setPhase('playing');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'The answer did not send. Try again.');
      setPhase('playing');
    }
  };

  const skipRound = useCallback(async () => {
    if (!gameId || !round || phase !== 'playing') return;
    setPhase('timeout');
    setError('');
    playSound('error');
    try {
      const res = await api.post<RunAnswerResponse>(`/321/${gameId}/skip`, { roundId: round.roundId });
      window.setTimeout(() => endRun(res, 'timeout'), 900);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'The clock could not be stopped.');
      setDeadline(Date.now() + 4000);
      setPhase('playing');
    }
  }, [gameId, round, phase, endRun]);

  useEffect(() => {
    timeoutRef.current = () => {
      void skipRound();
    };
  }, [skipRound]);

  /* 20-second countdown. It runs only while an answer can be typed. */
  useEffect(() => {
    if (deadline === null || phase !== 'playing') return;
    let timer = 0;
    const tick = () => {
      const remaining = deadline - Date.now();
      setLeft(Math.max(0, remaining));
      if (remaining <= 0) {
        timeoutRef.current();
        return;
      }
      timer = window.setTimeout(tick, 100);
    };
    tick();
    return () => window.clearTimeout(timer);
  }, [deadline, phase]);

  useEffect(() => {
    if (phase === 'playing') inputRef.current?.focus();
  }, [phase, round]);

  const retry = useCallback(() => {
    setRejection(null);
    setPhase('playing');
    inputRef.current?.focus();
  }, []);

  if (loading) return <Spinner label="Loading your account" />;

  if (!user) {
    return (
      <div className="shell py-16">
        <Panel className="mx-auto max-w-md p-6 text-center">
          <p className="label">Sign in to play</p>
          <h1 className="mt-2 text-2xl">3-2-1 needs your account</h1>
          <p className="mt-3 text-sm leading-relaxed text-zinc-400">
            Your streak and points use the same account and shop as the main game. Log in or make a
            free account to start a run.
          </p>
          <div className="mt-6 flex justify-center gap-3">
            <LinkButton to="/login" variant="secondary">Log in</LinkButton>
            <LinkButton to="/signup">Sign up free</LinkButton>
          </div>
        </Panel>
      </div>
    );
  }

  /* ----------------------------- kick-off screen ---------------------------- */
  if (!round || phase === 'idle' || phase === 'loading') {
    return (
      <div className="relative overflow-hidden">
        <div className="absolute inset-0 opacity-70">
          <StadiumScene compact />
        </div>
        <div className="absolute inset-0 bg-gradient-to-b from-ink-950/70 via-ink-950/90 to-ink-950" />
        <div className="shell relative py-10 sm:py-14">
          <div className="mx-auto grid max-w-4xl gap-8 sm:grid-cols-[1fr_1.1fr] sm:items-center">
            <div className="order-2 sm:order-1">
              <Chip color="gold">3-2-1</Chip>
              <h1 className="mt-3 text-3xl sm:text-4xl">
                One club.
                <br />One country.
              </h1>
              <p className="mt-3 text-sm leading-relaxed text-zinc-300">
                Name a footballer who played for the club and won a senior cap for the country. You
                have 20 seconds. Seven rounds per run. A wrong answer skips to the next round; a
                timeout ends the run.
              </p>
              <div className="mt-5 flex flex-wrap items-center gap-3">
                <Button size="lg" onClick={start} disabled={phase === 'loading'}>
                  {phase === 'loading' ? 'Setting up…' : 'Kick off'}
                </Button>
                <Link to="/play" className="text-xs font-semibold uppercase tracking-wider text-zinc-400 hover:text-white">
                  Play KICKION
                </Link>
              </div>
              {error && <div className="mt-4"><ErrorNote>{error}</ErrorNote></div>}
            </div>

            <div className="order-1 flex flex-col items-center sm:order-2">
              <BallSpin player={player} />
              <div className="mt-2 flex items-center gap-3 rounded border border-ink-600 bg-ink-900/80 px-3 py-2">
                <span className="text-xs text-zinc-400">Playing as</span>
                <span className="text-sm font-bold text-white">{playerName}</span>
                <Points amount={user.points} className="text-turf-300 text-sm" />
              </div>
            </div>
          </div>

          <div className="mx-auto mt-8 grid max-w-4xl gap-3 sm:grid-cols-3">
            <Panel className="p-4">
              <p className="label">Clubs</p>
              <p className="mt-1 text-xl font-bold text-white">15</p>
              <p className="text-[11px] text-zinc-500">The biggest clubs in Europe.</p>
            </Panel>
            <Panel className="p-4">
              <p className="label">Countries</p>
              <p className="mt-1 text-xl font-bold text-white">10</p>
              <p className="text-[11px] text-zinc-500">A new random pair every round.</p>
            </Panel>
            <Panel className="p-4">
              <p className="label">Per round</p>
              <p className="mt-1 text-xl font-bold text-white">20s</p>
              <p className="text-[11px] text-zinc-500">Then the run is over.</p>
            </Panel>
          </div>
        </div>
      </div>
    );
  }

  const secondsLeft = Math.ceil(left / 1000);
  const urgent = secondsLeft <= 5 && phase === 'playing';
  const progress = Math.max(0, Math.min(100, (left / ROUND_MS) * 100));

  /* -------------------------------- game over ------------------------------- */
  if (phase === 'over' && over) {
    const summary = over.summary;
    return (
      <div className="relative min-h-[calc(100vh-4rem)] overflow-hidden">
        <div className="absolute inset-0 opacity-60">
          <StadiumScene compact />
        </div>
        <div className="absolute inset-0 bg-gradient-to-b from-ink-950/80 via-ink-950/92 to-ink-950" />
        <div className="shell relative py-10">
          <Panel className="mx-auto max-w-lg p-6 text-center">
            <Chip color={over.reason === 'timeout' ? 'muted' : 'flare'}>
              {over.reason === 'timeout' ? 'Time' : 'Wrong answer'}
            </Chip>
            <h1 className="mt-3 text-2xl">Run over</h1>
            <p className="mt-1 text-sm text-zinc-400">
              {over.reason === 'timeout'
                ? 'The clock beat you this time.'
                : 'That answer did not count, so the run stops here.'}
            </p>

            <div className="mt-6 grid grid-cols-2 gap-3">
              <div className="rounded border border-ink-600 bg-ink-900/70 p-3">
                <p className="label text-[9px]">Streak</p>
                <p className="mt-1 text-3xl font-extrabold tabular-nums text-gold-400">{streak}</p>
              </div>
              <div className="rounded border border-ink-600 bg-ink-900/70 p-3">
                <p className="label text-[9px]">Score</p>
                <p className="mt-1 text-3xl font-extrabold tabular-nums text-turf-300">{score.toLocaleString()}</p>
              </div>
            </div>

            {summary && (
              <p className="mt-3 text-[11px] text-zinc-500">
                {score.toLocaleString()} points added. New balance {summary.newBalance.toLocaleString()}.
              </p>
            )}

            <div className="mt-6 flex flex-col gap-2">
              <Button size="lg" onClick={start}>Play again</Button>
              <LinkButton to="/leaderboard" variant="secondary">Leaderboard</LinkButton>
              <LinkButton to="/" variant="ghost">Home</LinkButton>
            </div>
          </Panel>
        </div>
      </div>
    );
  }

  /* -------------------------------- in game -------------------------------- */
  return (
    <div className="relative min-h-[calc(100vh-4rem)] overflow-hidden">
      <div className="absolute inset-0 opacity-75">
        <StadiumScene />
      </div>
      <div className="absolute inset-0 bg-gradient-to-b from-ink-950/85 via-ink-950/90 to-ink-950" />

      <div className="shell relative py-6 sm:py-10">
        {/* top bar */}
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Chip color="gold">3-2-1</Chip>
            <Chip color="muted">Club vs country</Chip>
          </div>
          <div className="flex items-center gap-5">
            <div className="flex flex-col items-end gap-1">
              <p className="label text-[9px]">Streak</p>
              <p className="text-lg font-extrabold leading-none text-gold-400 tabular-nums">{streak}</p>
            </div>
            <div className="flex flex-col items-end gap-1">
              <p className="label text-[9px]">Score</p>
              <p className="text-lg font-extrabold leading-none text-turf-300 tabular-nums">{score.toLocaleString()}</p>
            </div>
            <span
              className={`inline-flex items-baseline gap-1 font-extrabold tabular-nums ${urgent ? 'text-flare-400' : 'text-white'}`}
              role="timer"
              aria-live="off"
            >
              <span className="text-3xl">{secondsLeft}</span>
              <span className="text-[10px] uppercase tracking-widest text-zinc-500">sec</span>
            </span>
          </div>
        </div>

        <div className="mb-5 h-2 w-full overflow-hidden rounded bg-ink-700">
          <div
            className={`h-full transition-[width] duration-100 ${urgent ? 'bg-flare-500' : 'bg-gold-400'}`}
            style={{ width: `${progress}%` }}
          />
        </div>

        <div className="grid gap-6 lg:grid-cols-[1fr_280px]">
          <div>
            <Panel
              className={`relative overflow-hidden p-5 sm:p-7 ${
                phase === 'success' ? 'run-flash--good' : phase === 'failed' ? 'run-flash--bad' : ''
              }`}
            >
              <span data-round={round.roundId} className="hidden" aria-hidden="true" />
              <div className="pointer-events-none absolute inset-x-0 top-0 h-0.5 bg-gradient-to-r from-transparent via-gold-400/70 to-transparent" />

              <div className="flex flex-col gap-2 sm:flex-row sm:items-stretch">
                <ClubCard round={round} />
                <span className="flex items-center justify-center px-1 text-[10px] font-bold uppercase tracking-[0.24em] text-zinc-500">
                  +
                </span>
                <CountryCard round={round} />
              </div>

              <p className="mt-5 font-mono text-base leading-snug text-white sm:text-lg">
                Name a footballer who played for {round.club.short} and for the {round.country.short} national team.
              </p>
              <p className="mt-1 text-[11px] text-zinc-500">
                Senior first-team games and senior caps only. Loans count.{' '}
                {round.answerCount > 0
                  ? `${round.answerCount} known ${round.answerCount === 1 ? 'answer' : 'answers'}, others checked live.`
                  : 'Any name is checked live with Google Search.'}
              </p>

              <form
                className="mt-4"
                onSubmit={(event) => {
                  event.preventDefault();
                  void submit();
                }}
              >
                <label htmlFor="round-answer" className="label mb-2 block">
                  Your player
                </label>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    id="round-answer"
                    ref={inputRef}
                    value={input}
                    onChange={(event) => setInput(event.target.value)}
                    placeholder="Type a player name…"
                    autoComplete="off"
                    autoCapitalize="off"
                    spellCheck={false}
                    disabled={phase !== 'playing'}
                    className="w-full rounded border-2 border-ink-500 bg-ink-950/70 px-3 py-3 text-base text-white placeholder:text-zinc-600 focus:border-gold-400 focus:outline-none disabled:opacity-60"
                  />
                  <Button
                    type="submit"
                    size="md"
                    variant="gold"
                    className="sm:w-36"
                    disabled={phase !== 'playing'}
                  >
                    {phase === 'verifying' ? 'Checking' : 'Submit'}
                  </Button>
                </div>

                {phase === 'success' && lastAnswer && (
                  <div className="mt-3 flex items-center gap-2 rounded border border-turf-500/50 bg-turf-500/10 px-3 py-2 run-pop">
                    <GoalBadge goalId={lastAnswer.goalId} size="sm" showPoints={false} />
                    <span className="text-sm font-bold text-turf-300">+{lastAnswer.points}</span>
                    <span className="text-xs text-zinc-300">{lastAnswer.name}</span>
                  </div>
                )}
                {rejection && phase !== 'verifying' && phase !== 'success' && (
                  <div className="mt-3">
                    <AnswerRejected
                      status={rejection.status}
                      message={rejection.message}
                      onRetry={retry}
                    />
                  </div>
                )}
                {phase === 'timeout' && <p className="mt-3 text-sm text-flare-400">Time. Run over…</p>}
                {error && <div className="mt-3"><ErrorNote>{error}</ErrorNote></div>}
              </form>
            </Panel>

            <p className="mt-3 text-[10px] uppercase tracking-wider text-zinc-600">
              Correct answer: new club and country, clock resets. Wrong answer or timeout: run over.
            </p>
          </div>

          {/* side panel */}
          <aside className="space-y-3">
            <Panel className="overflow-hidden">
              <div className="relative min-h-[210px] p-3">
                <div className="absolute inset-0 bg-gradient-to-b from-gold-400/10 to-ink-900" />
                <div className="relative">
                  {phase === 'verifying' ? (
                    <Verifying answer={input} />
                  ) : (
                    <BallSpin player={player} className="h-[190px] sm:h-[200px]" />
                  )}
                </div>
              </div>
              <div className="relative flex items-center justify-between gap-2 border-t border-ink-700 px-3 py-2">
                <div className="min-w-0">
                  <p className="text-[9px] uppercase tracking-[0.2em] text-zinc-500">On the ball</p>
                  <p className="truncate text-sm font-bold text-white">{playerName}</p>
                </div>
                <span className="shrink-0 rounded border border-gold-400/40 bg-gold-400/10 px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-gold-400">
                  Streak {streak}
                </span>
              </div>
            </Panel>

            <Panel className="p-4">
              <p className="label mb-2">How the run works</p>
              <ul className="space-y-1.5 text-[11px] leading-relaxed text-zinc-400">
                <li>• 20 seconds per round.</li>
                <li>• Right answer: +1 streak, new pair.</li>
                <li>• Wrong answer: round skipped.</li>
                <li>• Timeout: run ends.</li>
                <li>• No name twice in one run.</li>
              </ul>
            </Panel>

            <Link
              to="/"
              className="block text-center text-[10px] uppercase tracking-[0.18em] text-zinc-600 hover:text-zinc-400"
            >
              Leave the run
            </Link>
          </aside>
        </div>
      </div>

      {phase === 'success' && celebration && (
        <GoalAnimation
          goal={celebration.goal}
          player={player}
          totalScore={celebration.score}
          onDone={finishCelebration}
        />
      )}
    </div>
  );
}
