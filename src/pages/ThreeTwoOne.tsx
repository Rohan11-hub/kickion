import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { GOALS, activePlayerDef } from '../../shared/catalog';
import type {
  AnsweredGoal,
  GameSummary,
  PairAnswerResponse,
  PairClubView,
  PairRoundView,
  PairStartResponse,
} from '../../shared/types';
import StadiumScene from '../components/StadiumScene';
import BallSpin from '../components/BallSpin';
import GoalBadge from '../components/GoalBadge';
import GoalAnimation from '../components/GoalAnimation';
import { Button, Chip, ErrorNote, LinkButton, Panel, Points, Spinner } from '../components/ui';
import { useAuth } from '../state/AuthContext';
import { api, ApiError } from '../lib/api';
import { playSound } from '../lib/sound';

type Phase = 'idle' | 'loading' | 'playing' | 'sending' | 'timeout' | 'goal';

interface PendingGoal {
  goal: AnsweredGoal;
  score: number;
  complete: boolean;
  summary?: GameSummary;
}

const ROUNDS = 7;
const SECONDS = 20;
const ROUND_MS = SECONDS * 1000;

function ClubCard({ club }: { club: PairClubView }) {
  return (
    <div className="flex flex-1 items-center gap-3 rounded border border-ink-600 bg-ink-900/80 px-3 py-3">
      <img
        src={club.crest}
        alt=""
        aria-hidden="true"
        className="h-10 w-10 shrink-0 object-contain"
        loading="lazy"
      />
      <span className="min-w-0">
        <span className="block truncate text-sm font-bold text-white sm:text-base">{club.name}</span>
        <span className="block text-[10px] uppercase tracking-[0.18em] text-zinc-500">{club.country}</span>
      </span>
    </div>
  );
}

export default function ThreeTwoOne() {
  const { user, loading } = useAuth();
  const navigate = useNavigate();

  const [game, setGame] = useState<PairStartResponse | null>(null);
  const [phase, setPhase] = useState<Phase>('idle');
  const [index, setIndex] = useState(0);
  const [score, setScore] = useState(0);
  const [goals, setGoals] = useState<AnsweredGoal[]>([]);
  const [input, setInput] = useState('');
  const [error, setError] = useState('');
  const [missed, setMissed] = useState(false);
  const [deadline, setDeadline] = useState<number | null>(null);
  const [left, setLeft] = useState(ROUND_MS);
  const [pending, setPending] = useState<PendingGoal | null>(null);
  const [attempts, setAttempts] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const skipRef = useRef<() => void>(() => {});

  const player = activePlayerDef(user?.activePlayer);
  const round: PairRoundView | undefined = game?.rounds[index];
  const total = game?.rounds.length ?? ROUNDS;

  useEffect(() => {
    if (phase === 'playing') inputRef.current?.focus();
  }, [phase, index]);

  const start = useCallback(async () => {
    setPhase('loading');
    setError('');
    setGoals([]);
    setScore(0);
    setIndex(0);
    setInput('');
    setAttempts(0);
    setPending(null);
    setMissed(false);
    try {
      const data = await api.post<PairStartResponse>('/321/start');
      setGame(data);
      setDeadline(Date.now() + ROUND_MS);
      setLeft(ROUND_MS);
      setPhase('playing');
      playSound('whistle');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not start the game.');
      setPhase('idle');
    }
  }, []);

  const advance = useCallback(() => {
    setIndex((current) => current + 1);
    setDeadline(Date.now() + ROUND_MS);
    setLeft(ROUND_MS);
    setInput('');
    setPhase('playing');
  }, []);

  /** The clock ran out: the round is logged as a miss and the next one starts. */
  const skipRound = useCallback(async () => {
    if (!game || !round || phase !== 'playing') return;
    setPhase('timeout');
    setError('');
    playSound('error');
    try {
      const res = await api.post<PairAnswerResponse>(`/321/${game.gameId}/skip`, {
        questionId: round.pairId,
      });
      setScore(res.score ?? score);
      if (res.complete && res.summary) {
        navigate(`/results/${game.gameId}`, { state: { summary: res.summary } });
        return;
      }
      setMissed(true);
      advance();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'The clock could not be stopped.');
      setDeadline(Date.now() + 5000);
      setPhase('playing');
    }
  }, [game, round, phase, score, navigate, advance]);

  useEffect(() => {
    skipRef.current = () => {
      void skipRound();
    };
  }, [skipRound]);

  /* 20-second countdown. It only runs while an answer can be typed. */
  useEffect(() => {
    if (deadline === null || phase !== 'playing') return;
    let timer = 0;
    const tick = () => {
      const remaining = deadline - Date.now();
      setLeft(Math.max(0, remaining));
      if (remaining <= 0) {
        skipRef.current();
        return;
      }
      timer = window.setTimeout(tick, 100);
    };
    tick();
    return () => window.clearTimeout(timer);
  }, [deadline, phase]);

  const submit = async () => {
    if (!game || !round || phase !== 'playing') return;
    const answer = input.trim();
    if (!answer) {
      setError('Type a player first.');
      return;
    }
    setPhase('sending');
    setError('');
    try {
      const res = await api.post<PairAnswerResponse>(`/321/${game.gameId}/answer`, {
        questionId: round.pairId,
        answer,
      });
      if (!res.accepted || !res.lastGoal) {
        setError(res.message ?? 'That player did not play for both clubs. Try another.');
        setAttempts((count) => count + 1);
        playSound('error');
        setPhase('playing');
        inputRef.current?.focus();
        return;
      }
      setMissed(false);
      setPending({
        goal: res.lastGoal,
        score: res.score ?? score + res.lastGoal.points,
        complete: Boolean(res.complete),
        summary: res.summary,
      });
      setInput('');
      setAttempts(0);
      playSound('goal');
      setPhase('goal');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'The answer did not send. Try again.');
      setPhase('playing');
    }
  };

  /** Runs when the goal celebration ends: bank the points, then move on. */
  const finishGoal = useCallback(() => {
    if (!pending) return;
    const finished = pending;
    setPending(null);
    setGoals((list) => [...list, finished.goal]);
    setScore(finished.score);
    if (finished.complete && finished.summary) {
      navigate(`/results/${game?.gameId}`, { state: { summary: finished.summary } });
      return;
    }
    advance();
  }, [pending, game?.gameId, navigate, advance]);

  const secondsLeft = Math.ceil(left / 1000);
  const urgent = secondsLeft <= 5;
  const progress = useMemo(() => (left / ROUND_MS) * 100, [left]);

  if (loading) return <Spinner label="Loading your account" />;

  if (!user) {
    return (
      <div className="shell py-16">
        <Panel className="mx-auto max-w-md p-6 text-center">
          <p className="label">Sign in to play</p>
          <h1 className="mt-2 text-2xl">3-2-1 needs your account</h1>
          <p className="mt-3 text-sm leading-relaxed text-zinc-400">
            Your 3-2-1 goals earn points for the same account and the same shop. Log in or make a
            free account to start a game.
          </p>
          <div className="mt-6 flex justify-center gap-3">
            <LinkButton to="/login" variant="secondary">
              Log in
            </LinkButton>
            <LinkButton to="/signup">Sign up free</LinkButton>
          </div>
        </Panel>
      </div>
    );
  }

  /* ----------------------------- kick-off screen ---------------------------- */
  if (!game || phase === 'idle' || phase === 'loading') {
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
                Two clubs.
                <br />
                One shared player.
              </h1>
              <p className="mt-3 text-sm leading-relaxed text-zinc-300">
                We show you two clubs. You have 20 seconds to name a footballer who played for
                both. The rarer the name, the better the goal — same seven goals, same points.
              </p>
              <div className="mt-5 flex flex-wrap items-center gap-3">
                <Button size="lg" onClick={start} disabled={phase === 'loading'}>
                  {phase === 'loading' ? 'Setting up…' : 'Kick off'}
                </Button>
                <Link to="/play" className="text-xs font-semibold uppercase tracking-wider text-zinc-400 hover:text-white">
                  Play the question game
                </Link>
              </div>
              {error && <div className="mt-4"><ErrorNote>{error}</ErrorNote></div>}
            </div>

            <div className="order-1 flex flex-col items-center sm:order-2">
              <BallSpin player={player} />
              <div className="mt-2 flex items-center gap-3 rounded border border-ink-600 bg-ink-900/80 px-3 py-2">
                <span className="text-xs text-zinc-400">Spinning the ball</span>
                <span className="text-sm font-bold text-white">{player.name}</span>
                <Points amount={user.points} className="text-turf-300 text-sm" />
              </div>
            </div>
          </div>

          <div className="mx-auto mt-8 grid max-w-4xl gap-3 sm:grid-cols-3">
            <Panel className="p-4">
              <p className="label">Rounds</p>
              <p className="mt-1 text-xl font-bold text-white">7</p>
              <p className="text-[11px] text-zinc-500">Seven different pairs of clubs.</p>
            </Panel>
            <Panel className="p-4">
              <p className="label">Per round</p>
              <p className="mt-1 text-xl font-bold text-white">20s</p>
              <p className="text-[11px] text-zinc-500">Then the round is a miss.</p>
            </Panel>
            <Panel className="p-4">
              <p className="label">Rarest goal</p>
              <p className="mt-1 text-xl font-bold text-white">1,000</p>
              <p className="text-[11px] text-zinc-500">Bicycle Kick for an iconic answer.</p>
            </Panel>
          </div>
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
            <Chip color="gold">Round {index + 1}/{total}</Chip>
            <Chip color="muted">3-2-1</Chip>
          </div>
          <div className="flex items-center gap-5">
            <div className="flex flex-col items-end gap-1">
              <p className="label text-[9px]">Score</p>
              <p className="text-lg font-extrabold leading-none text-turf-300 tabular-nums">{score.toLocaleString()}</p>
            </div>
            <div className="flex gap-1" aria-hidden="true">
              {Array.from({ length: total }).map((_, dot) => (
                <span
                  key={dot}
                  className={`h-2.5 w-2.5 rounded-sm ${
                    dot < goals.length ? 'bg-turf-400' : dot === index ? 'bg-gold-400' : 'bg-ink-600'
                  }`}
                />
              ))}
            </div>
          </div>
        </div>

        <div className="grid gap-6 lg:grid-cols-[1fr_260px]">
          <div>
            <Panel className="relative overflow-hidden p-5 sm:p-7">
              <div className="pointer-events-none absolute inset-x-0 top-0 h-0.5 bg-gradient-to-r from-transparent via-gold-400/70 to-transparent" />

              <div className="flex flex-col gap-2 sm:flex-row sm:items-stretch">
                {round && <ClubCard club={round.clubA} />}
                <span className="flex items-center justify-center px-1 text-[10px] font-bold uppercase tracking-[0.24em] text-zinc-500">
                  and
                </span>
                {round && <ClubCard club={round.clubB} />}
              </div>

              <p className="mt-5 font-mono text-base leading-snug text-white sm:text-lg">
                Name a player who played for both clubs.
              </p>
              <p className="mt-1 text-[11px] text-zinc-500">
                {round?.answerCount ?? 0} accepted names. Rarer player, bigger goal.
              </p>

              <form
                className="mt-4"
                onSubmit={(event) => {
                  event.preventDefault();
                  void submit();
                }}
              >
                <div className="mb-3 flex items-center justify-between gap-3">
                  <label htmlFor="pair-answer" className="label">
                    Your player
                  </label>
                  <span
                    className={`inline-flex items-baseline gap-1 font-extrabold tabular-nums ${
                      urgent ? 'text-flare-400' : 'text-white'
                    }`}
                    role="timer"
                    aria-live="off"
                  >
                    <span className="text-2xl">{secondsLeft}</span>
                    <span className="text-[10px] uppercase tracking-widest text-zinc-500">sec</span>
                  </span>
                </div>
                <div className="mb-3 h-1.5 w-full overflow-hidden rounded bg-ink-700">
                  <div
                    className={`h-full transition-[width] duration-100 ${urgent ? 'bg-flare-500' : 'bg-gold-400'}`}
                    style={{ width: `${Math.max(0, progress)}%` }}
                  />
                </div>

                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    id="pair-answer"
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
                  <Button type="submit" size="md" variant="gold" className="sm:w-36" disabled={phase !== 'playing'}>
                    {phase === 'sending' ? 'Checking' : 'Shoot'}
                  </Button>
                </div>

                {error && (
                  <div className="mt-3">
                    <ErrorNote>{error}</ErrorNote>
                    {attempts >= 2 && (
                      <p className="mt-2 text-[11px] text-zinc-500">
                        Tip: use the full common name. Surnames and nicknames count too.
                      </p>
                    )}
                  </div>
                )}
                {phase === 'timeout' && <p className="mt-3 text-sm text-zinc-400">Time. Next round…</p>}
              </form>
            </Panel>

            <div className="mt-3 flex flex-wrap items-center gap-2">
              {GOALS.slice().reverse().map((goal) => (
                <span key={goal.id} className="text-[10px] uppercase tracking-wider text-zinc-600">
                  {goal.name} <span style={{ color: goal.color }}>{goal.points}</span>
                </span>
              ))}
            </div>
          </div>

          {/* side panel */}
          <aside className="space-y-3">
            <Panel className="overflow-hidden">
              <div className="relative min-h-[190px]">
                <div className="absolute inset-0 bg-gradient-to-b from-gold-400/10 to-ink-900" />
                {phase === 'goal' && pending ? (
                  <GoalAnimation
                    goal={pending.goal}
                    player={player}
                    totalScore={pending.score}
                    onDone={finishGoal}
                    inline
                  />
                ) : (
                  <BallSpin player={player} className="h-[190px] sm:h-[210px]" />
                )}
              </div>
              <div className="flex items-center justify-between gap-2 border-t border-ink-700 px-3 py-2">
                <div className="min-w-0">
                  <p className="text-[9px] uppercase tracking-[0.2em] text-zinc-500">On the ball</p>
                  <p className="truncate text-sm font-bold text-white">{player.name}</p>
                </div>
                {missed && <span className="shrink-0 text-[10px] uppercase tracking-wider text-flare-400">Missed</span>}
              </div>
            </Panel>

            <Panel className="p-4">
              <p className="label mb-2">This game</p>
              {goals.length === 0 ? (
                <p className="text-xs text-zinc-500">No goals yet. The clock is your opponent.</p>
              ) : (
                <ul className="space-y-1.5">
                  {goals.map((goal, position) => (
                    <li key={position} className="flex items-center justify-between gap-2">
                      {goal.missed ? (
                        <span className="text-[10px] uppercase tracking-wider text-zinc-500">Missed</span>
                      ) : (
                        <GoalBadge goalId={goal.goalId} size="sm" showPoints={false} />
                      )}
                      <span className="text-xs font-semibold tabular-nums text-zinc-300">
                        {goal.missed ? '—' : `+${goal.points}`}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>

            <Link
              to="/"
              className="block text-center text-[10px] uppercase tracking-[0.18em] text-zinc-600 hover:text-zinc-400"
            >
              Leave game
            </Link>
          </aside>
        </div>
      </div>

    </div>
  );
}
