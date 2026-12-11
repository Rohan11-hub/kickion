import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { GOALS, MAX_GAME_SCORE, activePlayerDef } from '../../shared/catalog';
import type { AnswerResponse, AnsweredGoal, GameStartResponse, GameSummary } from '../../shared/types';
import StadiumScene from '../components/StadiumScene';
import KickUps, { PlayerAvatar } from '../components/KickUps';
import GoalBadge from '../components/GoalBadge';
import GoalAnimation from '../components/GoalAnimation';
import { Button, Chip, ErrorNote, LinkButton, Panel, Points, Spinner } from '../components/ui';
import { useAuth } from '../state/AuthContext';
import { api, ApiError } from '../lib/api';
import { playSound } from '../lib/sound';

type Phase = 'idle' | 'loading' | 'playing' | 'sending' | 'timeout' | 'goal';

const SECONDS = 20;
const ROUND_MS = SECONDS * 1000;

interface PendingGoal {
  goal: AnsweredGoal;
  score: number;
  complete: boolean;
  summary?: GameSummary;
}

export default function Play() {
  const { user, loading } = useAuth();
  const navigate = useNavigate();

  const [game, setGame] = useState<GameStartResponse | null>(null);
  const [phase, setPhase] = useState<Phase>('idle');
  const [index, setIndex] = useState(0);
  const [score, setScore] = useState(0);
  const [goals, setGoals] = useState<AnsweredGoal[]>([]);
  const [input, setInput] = useState('');
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState<AnsweredGoal | null>(null);
  const [pending, setPending] = useState<PendingGoal | null>(null);
  const [attempts, setAttempts] = useState(0);
  const [missed, setMissed] = useState(false);
  const [deadline, setDeadline] = useState<number | null>(null);
  const [left, setLeft] = useState(ROUND_MS);
  const inputRef = useRef<HTMLInputElement>(null);
  const skipRef = useRef<() => void>(() => {});

  const player = activePlayerDef(user?.activePlayer);
  const question = game?.questions[index];
  const total = game?.questions.length ?? 7;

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
    setFeedback(null);
    setPending(null);
    setMissed(false);
    try {
      const data = await api.post<GameStartResponse>('/game/start');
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

  const submit = async () => {
    if (!game || !question || phase !== 'playing') return;
    const answer = input.trim();
    if (!answer) {
      setError('Type an answer first.');
      return;
    }
    setPhase('sending');
    setError('');
    try {
      const res = await api.post<AnswerResponse>(`/game/${game.gameId}/answer`, {
        questionId: question.id,
        answer,
      });
      if (!res.accepted || !res.lastGoal) {
        setError(res.message ?? 'Not an accepted answer. Try another.');
        setAttempts((count) => count + 1);
        playSound('error');
        setPhase('playing');
        inputRef.current?.focus();
        return;
      }

      // The answer is valid: the rarity goal animation plays now. The score and
      // the next question wait until the celebration finishes (finishGoal).
      const goal = res.lastGoal;
      setFeedback(goal);
      setPending({
        goal,
        score: res.score ?? score + goal.points,
        complete: Boolean(res.complete),
        summary: res.summary,
      });
      setInput('');
      setAttempts(0);
      setMissed(false);
      playSound('goal');
      setPhase('goal');
    } catch (err) {
      const message = err instanceof ApiError ? err.message : 'The answer did not send. Try again.';
      setError(message);
      setPhase('playing');
    }
  };

  const advance = useCallback(() => {
    setIndex((current) => current + 1);
    setDeadline(Date.now() + ROUND_MS);
    setLeft(ROUND_MS);
    setInput('');
    setPhase('playing');
  }, []);

  /** The clock ran out: the question is logged as a miss and the next one starts. */
  const skipRound = useCallback(async () => {
    if (!game || !question || phase !== 'playing') return;
    setPhase('timeout');
    setError('');
    playSound('error');
    try {
      const res = await api.post<AnswerResponse>(`/game/${game.gameId}/skip`, {
        questionId: question.id,
      });
      setScore(res.score ?? score);
      setGoals((list) => [
        ...list,
        {
          questionId: question.id,
          questionPrompt: question.prompt ?? '',
          answer: 'No answer',
          goalId: 'tap-in',
          goalName: 'No goal',
          points: 0,
          tier: 1,
          rarityLabel: 'Missed',
          missed: true,
        },
      ]);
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
  }, [game, question, phase, score, navigate, advance]);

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

  /** Called when the goal animation ends: bank the points, then move on. */
  const finishGoal = useCallback(() => {
    if (!pending) return;
    const finished = pending;
    setPending(null);
    setFeedback(null);
    setMissed(false);
    setGoals((list) => [...list, finished.goal]);
    setScore(finished.score);
    if (finished.complete && finished.summary) {
      navigate(`/results/${game?.gameId}`, { state: { summary: finished.summary } });
      return;
    }
    advance();
  }, [pending, game?.gameId, navigate]);

  const progress = useMemo(() => (index / total) * 100, [index, total]);

  if (loading) return <Spinner label="Loading your account" />;

  if (!user) {
    return (
      <div className="shell py-16">
        <Panel className="mx-auto max-w-md p-6 text-center">
          <p className="label">Sign in to play</p>
          <h1 className="mt-2 text-2xl">Your points need a home</h1>
          <p className="mt-3 text-sm leading-relaxed text-zinc-400">
            KICKION saves every score to your account. Log in or make a free account to start a
            seven-question game.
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
              <Chip color="turf">Matchday</Chip>
              <h1 className="mt-3 text-3xl sm:text-4xl">Seven questions.<br />One score.</h1>
              <p className="mt-3 text-sm leading-relaxed text-zinc-300">
                Each answer is matched to a rarity, and the rarity picks your goal. Every goal
                plays out on the pitch before the next question.
              </p>
              <div className="mt-5 flex flex-wrap items-center gap-3">
                <Button size="lg" onClick={start} disabled={phase === 'loading'}>
                  {phase === 'loading' ? 'Setting up…' : 'Kick off'}
                </Button>
                <Link to="/321" className="text-xs font-semibold uppercase tracking-wider text-gold-400 hover:text-gold-500">
                  3-2-1 mode
                </Link>
                <Link to="/shop" className="text-xs font-semibold uppercase tracking-wider text-zinc-400 hover:text-white">
                  Shop players
                </Link>
              </div>
              {error && <div className="mt-4"><ErrorNote>{error}</ErrorNote></div>}
            </div>

            <div className="order-1 flex flex-col items-center sm:order-2">
              <KickUps player={player} />
              <div className="mt-3 flex items-center gap-3 rounded border border-ink-600 bg-ink-900/80 px-3 py-2">
                <span className="text-xs text-zinc-400">Playing as</span>
                <span className="text-sm font-bold text-white">{player.name}</span>
                <Points amount={user.points} className="text-turf-300 text-sm" />
              </div>
            </div>
          </div>

          <div className="mx-auto mt-8 grid max-w-4xl gap-3 sm:grid-cols-3">
            <Panel className="p-4">
              <p className="label">Questions</p>
              <p className="mt-1 text-xl font-bold text-white">7</p>
              <p className="text-[11px] text-zinc-500">Random, never repeated in a game.</p>
            </Panel>
            <Panel className="p-4">
              <p className="label">Rarest goal</p>
              <p className="mt-1 text-xl font-bold text-white">1,000</p>
              <p className="text-[11px] text-zinc-500">Bicycle Kick for an iconic answer.</p>
            </Panel>
            <Panel className="p-4">
              <p className="label">Max game</p>
              <p className="mt-1 text-xl font-bold text-white">{MAX_GAME_SCORE.toLocaleString()}</p>
              <p className="text-[11px] text-zinc-500">Seven bicycle kicks, no misses.</p>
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
            <Chip color="turf">Question {index + 1}/{total}</Chip>
            {question && <Chip color="muted">{question.category}</Chip>}
          </div>
          <div className="flex items-center gap-5">
            <div className="flex flex-col items-end gap-1">
              <p className="label text-[9px]">Score</p>
              <p className="text-lg font-extrabold leading-none text-turf-300 tabular-nums">{score.toLocaleString()}</p>
            </div>
            <span
              className={`inline-flex items-baseline gap-1 font-extrabold tabular-nums ${Math.ceil(left / 1000) <= 5 ? 'text-flare-400' : 'text-white'}`}
              role="timer"
              aria-live="off"
            >
              <span className="text-2xl">{Math.ceil(left / 1000)}</span>
              <span className="text-[10px] uppercase tracking-widest text-zinc-500">sec</span>
            </span>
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

        <div className="mb-5 h-1.5 w-full overflow-hidden rounded bg-ink-700">
          <div
            className="h-full bg-turf-500 transition-[width] duration-500"
            style={{ width: `${Math.max(progress, 4)}%` }}
          />
        </div>
        <div className="mb-5 h-1 w-full overflow-hidden rounded bg-ink-700">
          <div
            className={`h-full transition-[width] duration-100 ${Math.ceil(left / 1000) <= 5 ? 'bg-flare-500' : 'bg-gold-400'}`}
            style={{ width: `${Math.max(0, (left / ROUND_MS) * 100)}%` }}
          />
        </div>

        <div className="grid gap-6 lg:grid-cols-[1fr_260px]">
          <div>
            <Panel className="relative overflow-hidden p-5 sm:p-7">
              <div className="pointer-events-none absolute inset-x-0 top-0 h-0.5 bg-gradient-to-r from-transparent via-turf-500/70 to-transparent" />
              <p className="label mb-3">{question?.category}</p>
              <h1 className="font-mono text-xl leading-snug text-white sm:text-2xl">{question?.prompt}</h1>
              <p className="mt-2 text-[11px] text-zinc-500">
                {question?.answerCount} accepted answers in this question’s key. Rarity decides your goal.
              </p>

              <form
                className="mt-5"
                onSubmit={(event) => {
                  event.preventDefault();
                  void submit();
                }}
              >
                <label htmlFor="answer" className="label mb-2 block">
                  Your answer
                </label>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    id="answer"
                    ref={inputRef}
                    value={input}
                    onChange={(event) => setInput(event.target.value)}
                    placeholder="Type a name, club or country…"
                    autoComplete="off"
                    autoCapitalize="off"
                    spellCheck={false}
                    disabled={phase !== 'playing'}
                    className="w-full rounded border-2 border-ink-500 bg-ink-950/70 px-3 py-3 text-base text-white placeholder:text-zinc-600 focus:border-turf-500 focus:outline-none disabled:opacity-60"
                  />
                  <Button type="submit" size="md" className="sm:w-36" disabled={phase !== 'playing'}>
                    {phase === 'sending' ? 'Checking' : 'Submit'}
                  </Button>
                </div>
                {phase === 'timeout' && <p className="mt-3 text-sm text-zinc-400">Time. Next question…</p>}
                {error && (
                  <div className="mt-3">
                    <ErrorNote>{error}</ErrorNote>
                    {attempts >= 2 && (
                      <p className="mt-2 text-[11px] text-zinc-500">
                        Tip: use the full common name, like “Cristiano Ronaldo”. Surnames count too.
                      </p>
                    )}
                  </div>
                )}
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
              <div className="relative min-h-[180px]">
                <div className="absolute inset-0 bg-gradient-to-b from-turf-800/30 to-ink-900" />
                {phase === 'goal' && feedback ? (
                  <GoalAnimation
                    goal={feedback}
                    player={player}
                    totalScore={pending?.score ?? score}
                    onDone={finishGoal}
                    inline
                  />
                ) : (
                  <KickUps player={player} size="scene" />
                )}
              </div>
              <div className="flex items-center justify-between gap-2 border-t border-ink-700 px-3 py-2">
                <div className="min-w-0">
                  <p className="text-[9px] uppercase tracking-[0.2em] text-zinc-500">Playing as</p>
                  <p className="truncate text-sm font-bold text-white">{player.name}</p>
                </div>
                <PlayerAvatar playerId={player.id} className="h-8 w-8 shrink-0" />
              </div>
            </Panel>

            <Panel className="p-4">
              <p className="label mb-2">This game</p>
              {goals.length === 0 ? (
                <p className="text-xs text-zinc-500">No goals yet. Your first answer sets the tone.</p>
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
