import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { activePlayerDef, type GoalId } from '../../shared/catalog';
import type { AnsweredGoal, CareerRoundView, CareerStartResponse, CareerGuessResponse, GameSummary } from '../../shared/types';
import GoalAnimation from '../components/GoalAnimation';
import StadiumScene from '../components/StadiumScene';
import BallSpin from '../components/BallSpin';
import GoalBadge from '../components/GoalBadge';
import { Button, Chip, ErrorNote, LinkButton, Panel, Points, Spinner } from '../components/ui';
import { AnswerRejected, Verifying } from '../components/AnswerResult';
import { useAuth } from '../state/AuthContext';
import { api, ApiError } from '../lib/api';
import { playSound } from '../lib/sound';

type Phase = 'idle' | 'loading' | 'playing' | 'verifying' | 'success' | 'rejected' | 'revealed' | 'over';

const ROUNDS = 7;
const SECONDS = 20;
const ROUND_MS = SECONDS * 1000;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const POSITION_LABEL: Record<string, string> = {
  attack: 'Attack',
  mid: 'Midfield',
  def: 'Defence',
  gk: 'Goalkeeper',
};

export default function CareerPath() {
  const { user, loading } = useAuth();
  const player = activePlayerDef(user?.activePlayer);

  const [gameId, setGameId] = useState<string | null>(null);
  const [round, setRound] = useState<CareerRoundView | null>(null);
  const [playerMeta, setPlayerMeta] = useState<{ position: string; country: string } | null>(null);
  const [phase, setPhase] = useState<Phase>('idle');
  const [input, setInput] = useState('');
  const [error, setError] = useState('');
  const [score, setScore] = useState(0);
  const [roundIndex, setRoundIndex] = useState(0);
  const [left, setLeft] = useState(ROUND_MS);
  const [deadline, setDeadline] = useState<number | null>(null);
  const [hintsLeft, setHintsLeft] = useState(2);
  const [hint, setHint] = useState<{ position: string; flag: string } | null>(null);
  const [lastAnswer, setLastAnswer] = useState<{ name: string; points: number } | null>(null);
  const [over, setOver] = useState<{ summary?: GameSummary } | null>(null);
  const [revealedName, setRevealedName] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const timeoutRef = useRef<() => void>(() => {});
  const metaMapRef = useRef<Map<string, { position: string; country: string }>>(new Map());

  const playerName = player.name;

  const start = useCallback(async () => {
    setPhase('loading');
    setError('');
    setOver(null);
    setScore(0);
    setRoundIndex(0);
    setInput('');
    setHint(null);
    setHintsLeft(2);
    try {
      const data = await api.post<CareerStartResponse>('/career/start');
      setGameId(data.gameId);
      setRound(data.round);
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

  // We need player position/country for hints. Fetch from a local lookup? The client doesn't have career data.
  // Instead, the hint is provided by server? We'll store meta in a map populated lazily via a new endpoint? 
  // Simpler: include meta in round view? CareerRoundView lacks position/country to avoid leaking identity? 
  // Position/country is the hint itself, so leaking is intended only after click. We'll request hint from server.

  const fetchHint = useCallback(async () => {
    if (hintsLeft <= 0 || !gameId || !round) return;
    // Reveal position + flag by calling a hint endpoint. Not implemented server-side; instead we
    // ask the server to return meta for the current round via guess? We'll implement client-side by
    // calling a lightweight endpoint /career/:id/hint.
    try {
      const res = await api.post<{ position: string; country: string }>(`/career/${gameId}/hint`, { roundId: round.roundId });
      setHint({ position: POSITION_LABEL[res.position] ?? res.position, flag: res.country.toLowerCase() });
      setHintsLeft((h) => h - 1);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not get a hint.');
    }
  }, [gameId, round, hintsLeft]);

  const submit = async () => {
    if (!gameId || !round || phase !== 'playing') return;
    const answer = input.trim();
    if (!answer) { setError('Type a player first.'); return; }
    setPhase('verifying');
    setError('');
    const startedAt = Date.now();
    try {
      const secondsLeft = Math.max(0, Math.ceil(left / 1000));
      const res = await api.post<CareerGuessResponse>(`/career/${gameId}/guess`, { roundId: round.roundId, answer, secondsLeft });
      const elapsed = Date.now() - startedAt;
      if (elapsed < 400) await sleep(400 - elapsed);
      if (res.accepted) {
        setScore(res.score);
        setLastAnswer({ name: answer, points: res.roundScore ?? 0 });
        playSound('goal');
        if (res.nextRound) {
          setPhase('success');
          window.setTimeout(() => {
            setRound(res.nextRound!);
            setRoundIndex((i) => i + 1);
            setHint(null);
            setHintsLeft(2);
            setDeadline(Date.now() + ROUND_MS);
            setLeft(ROUND_MS);
            setInput('');
            setPhase('playing');
          }, 1100);
          if (res.summary) setOver({ summary: res.summary });
        } else {
          setOver({ summary: res.summary });
          setPhase('over');
        }
        return;
      }
      setError(res.message ?? 'Not quite.');
      setPhase('playing');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'The answer did not send. Try again.');
      setPhase('playing');
    }
  };

  const finishSuccess = useCallback(() => {
    const next = (window as any).__nextCareer;
    if (next) {
      setRound(next);
      setRoundIndex((i) => i + 1);
      setHint(null);
      setHintsLeft(2);
      setDeadline(Date.now() + ROUND_MS);
      setLeft(ROUND_MS);
      setInput('');
      setPhase('playing');
      delete (window as any).__nextCareer;
    } else {
      setPhase('over');
    }
  }, []);

  const reveal = async () => {
    if (!gameId || !round || phase !== 'playing') return;
    setPhase('verifying');
    try {
      const res = await api.post<CareerGuessResponse>(`/career/${gameId}/reveal`, { roundId: round.roundId });
      setRevealedName(res.revealedName ?? null);
      setScore(res.score);
      setPhase('revealed');
      playSound('error');
      // advance after short delay
      window.setTimeout(() => {
        if (res.nextRound) {
          setRound(res.nextRound);
          setRoundIndex((i) => i + 1);
          setHint(null);
          setHintsLeft(2);
          setDeadline(Date.now() + ROUND_MS);
          setLeft(ROUND_MS);
          setInput('');
          setRevealedName(null);
          setPhase('playing');
        } else {
          setOver({ summary: res.summary });
          setPhase('over');
        }
      }, 1800);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not reveal.');
      setPhase('playing');
    }
  };

  const skipTimeout = useCallback(async () => {
    if (!gameId || !round) return;
    await reveal();
  }, [gameId, round]);

  useEffect(() => {
    timeoutRef.current = () => { void skipTimeout(); };
  }, [skipTimeout]);

  useEffect(() => {
    if (deadline === null || phase !== 'playing') return;
    let timer = 0;
    const tick = () => {
      const remaining = deadline - Date.now();
      setLeft(Math.max(0, remaining));
      if (remaining <= 0) { timeoutRef.current(); return; }
      timer = window.setTimeout(tick, 100);
    };
    tick();
    return () => window.clearTimeout(timer);
  }, [deadline, phase]);

  useEffect(() => {
    if (phase === 'playing') inputRef.current?.focus();
  }, [phase, round]);

  if (loading) return <Spinner label="Loading your account" />;
  if (!user) {
    return (
      <div className="shell py-16">
        <Panel className="mx-auto max-w-md p-6 text-center">
          <p className="label">Sign in to play</p>
          <h1 className="mt-2 text-2xl">Career Path needs your account</h1>
          <p className="mt-3 text-sm leading-relaxed text-zinc-400">Your score uses the same account and shop as the other games.</p>
          <div className="mt-6 flex justify-center gap-3">
            <LinkButton to="/login" variant="secondary">Log in</LinkButton>
            <LinkButton to="/signup">Sign up free</LinkButton>
          </div>
        </Panel>
      </div>
    );
  }

  if (!round || phase === 'idle' || phase === 'loading') {
    return (
      <div className="relative overflow-hidden">
        <div className="absolute inset-0 opacity-70"><StadiumScene compact /></div>
        <div className="absolute inset-0 bg-gradient-to-b from-ink-950/70 via-ink-950/90 to-ink-950" />
        <div className="shell relative py-10 sm:py-14">
          <div className="mx-auto grid max-w-4xl gap-8 sm:grid-cols-[1fr_1.1fr] sm:items-center">
            <div className="order-2 sm:order-1">
              <Chip color="gold">Career Path</Chip>
              <h1 className="mt-3 text-3xl sm:text-4xl">Guess the player from their clubs.</h1>
              <p className="mt-3 text-sm leading-relaxed text-zinc-300">
                Seven rounds. Twenty seconds each. The faster you guess, the more points you earn.
                Two hints per round reveal position and nationality.
              </p>
              <div className="mt-5 flex flex-wrap items-center gap-3">
                <Button size="lg" onClick={start} disabled={phase === 'loading'}>{phase === 'loading' ? 'Setting up…' : 'Kick off'}</Button>
                <Link to="/play" className="text-xs font-semibold uppercase tracking-wider text-zinc-400 hover:text-white">Play the question game</Link>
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
        </div>
      </div>
    );
  }

  const secondsLeft = Math.ceil(left / 1000);
  const urgent = secondsLeft <= 5 && phase === 'playing';
  const progress = Math.max(0, Math.min(100, (left / ROUND_MS) * 100));

  if (phase === 'over' && over) {
    return (
      <div className="relative min-h-[calc(100vh-4rem)] overflow-hidden">
        <div className="absolute inset-0 opacity-60"><StadiumScene compact /></div>
        <div className="absolute inset-0 bg-gradient-to-b from-ink-950/80 via-ink-950/92 to-ink-950" />
        <div className="shell relative py-10">
          <Panel className="mx-auto max-w-lg p-6 text-center">
            <Chip color="gold">Run over</Chip>
            <h1 className="mt-3 text-2xl">Career Path complete</h1>
            <div className="mt-6 grid grid-cols-2 gap-3">
              <div className="rounded border border-ink-600 bg-ink-900/70 p-3">
                <p className="label text-[9px]">Rounds</p>
                <p className="mt-1 text-3xl font-extrabold tabular-nums text-gold-400">{roundIndex + (over.summary ? 1 : 0)}/{ROUNDS}</p>
              </div>
              <div className="rounded border border-ink-600 bg-ink-900/70 p-3">
                <p className="label text-[9px]">Score</p>
                <p className="mt-1 text-3xl font-extrabold tabular-nums text-turf-300">{score.toLocaleString()}</p>
              </div>
            </div>
            {over.summary && <p className="mt-3 text-[11px] text-zinc-500">{score.toLocaleString()} points added. New balance {over.summary.newBalance.toLocaleString()}.</p>}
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

  return (
    <div className="relative min-h-[calc(100vh-4rem)] overflow-hidden">
      <div className="absolute inset-0 opacity-75"><StadiumScene /></div>
      <div className="absolute inset-0 bg-gradient-to-b from-ink-950/85 via-ink-950/90 to-ink-950" />
      <div className="shell relative py-6 sm:py-10">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Chip color="gold">Career Path</Chip>
            <Chip color="muted">Round {roundIndex + 1}/{ROUNDS}</Chip>
          </div>
          <div className="flex items-center gap-5">
            <div className="flex flex-col items-end gap-1">
              <p className="label text-[9px]">Score</p>
              <p className="text-lg font-extrabold leading-none text-turf-300 tabular-nums">{score.toLocaleString()}</p>
            </div>
            <span className={`inline-flex items-baseline gap-1 font-extrabold tabular-nums ${urgent ? 'text-flare-400' : 'text-white'}`} role="timer" aria-live="off">
              <span className="text-3xl">{secondsLeft}</span>
              <span className="text-[10px] uppercase tracking-widest text-zinc-500">sec</span>
            </span>
          </div>
        </div>
        <div className="mb-5 h-2 w-full overflow-hidden rounded bg-ink-700">
          <div className={`h-full transition-[width] duration-100 ${urgent ? 'bg-flare-500' : 'bg-gold-400'}`} style={{ width: `${progress}%` }} />
        </div>

        <div className="grid gap-6 lg:grid-cols-[1fr_280px]">
          <div>
            <Panel className="relative overflow-hidden p-5 sm:p-7">
              <span className="pointer-events-none absolute inset-x-0 top-0 h-0.5 bg-gradient-to-r from-transparent via-gold-400/70 to-transparent" />
              <p className="label mb-3">Club journey</p>
              <ol className="space-y-2">
                {round.clubs.map((c, i) => (
                  <li key={i} className="flex items-center gap-3 rounded border border-ink-600 bg-ink-900/70 px-3 py-2">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded bg-ink-800 text-[10px] font-bold text-zinc-400">{i + 1}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-bold text-white">{c.name}</span>
                      <span className="block text-[10px] uppercase tracking-wider text-zinc-500">
                        {c.from}{c.to ? `–${c.to}` : '–'}{c.loan ? ' · loan' : ''}
                      </span>
                    </span>
                  </li>
                ))}
              </ol>

              {hint && (
                <div className="mt-4 flex items-center gap-3 rounded border border-turf-500/50 bg-turf-500/10 px-3 py-2">
                  <img src={`https://flagcdn.com/w40/${hint.flag}.png`} alt="" className="h-5 w-7 rounded-sm border border-black/40 object-cover" />
                  <span className="text-sm font-bold text-turf-300">{hint.position}</span>
                </div>
              )}

              {revealedName && (
                <div className="mt-4 rounded border border-flare-500/50 bg-flare-500/10 px-3 py-2 text-sm font-bold text-flare-400">
                  Answer: {revealedName}
                </div>
              )}

              <form className="mt-5" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
                <label htmlFor="career-answer" className="label mb-2 block">Your player</label>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    id="career-answer"
                    ref={inputRef}
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    placeholder="Type a player name…"
                    autoComplete="off"
                    autoCapitalize="off"
                    spellCheck={false}
                    disabled={phase !== 'playing'}
                    className="w-full rounded border-2 border-ink-500 bg-ink-950/70 px-3 py-3 text-base text-white placeholder:text-zinc-600 focus:border-gold-400 focus:outline-none disabled:opacity-60"
                  />
                  <Button type="submit" size="md" variant="gold" className="sm:w-36" disabled={phase !== 'playing'}>
                    {phase === 'verifying' ? 'Checking' : 'Submit'}
                  </Button>
                </div>
                {error && <div className="mt-3"><ErrorNote>{error}</ErrorNote></div>}
              </form>

              <div className="mt-4 flex flex-wrap gap-2">
                <Button size="sm" variant="secondary" onClick={fetchHint} disabled={hintsLeft <= 0 || phase !== 'playing'}>
                  Hint ({hintsLeft})
                </Button>
                <Button size="sm" variant="ghost" onClick={reveal} disabled={phase !== 'playing'}>
                  Reveal
                </Button>
              </div>
            </Panel>
          </div>

          <aside className="space-y-3">
            <Panel className="overflow-hidden">
              <div className="relative min-h-[210px] p-3">
                <div className="absolute inset-0 bg-gradient-to-b from-gold-400/10 to-ink-900" />
                <div className="relative">
                  {phase === 'verifying' ? <Verifying answer={input} /> : <BallSpin player={player} className="h-[190px] sm:h-[200px]" />}
                </div>
              </div>
              <div className="relative flex items-center justify-between gap-2 border-t border-ink-700 px-3 py-2">
                <div className="min-w-0">
                  <p className="text-[9px] uppercase tracking-[0.2em] text-zinc-500">On the ball</p>
                  <p className="truncate text-sm font-bold text-white">{playerName}</p>
                </div>
              </div>
            </Panel>
            <Panel className="p-4">
              <p className="label mb-2">How it works</p>
              <ul className="space-y-1.5 text-[11px] leading-relaxed text-zinc-400">
                <li>• 7 rounds, 20 seconds each.</li>
                <li>• Faster guess = more points (seconds × 50).</li>
                <li>• 2 hints per round: position + flag.</li>
                <li>• Reveal ends the round with 0 points.</li>
                <li>• No player repeats in a game.</li>
              </ul>
            </Panel>
            <Link to="/" className="block text-center text-[10px] uppercase tracking-[0.18em] text-zinc-600 hover:text-zinc-400">Leave</Link>
          </aside>
        </div>
      </div>

      {phase === 'success' && lastAnswer && (
        <div className="ga-overlay">
          <div className="ga-stage" data-goal="tap-in">
            <div className="ga-banner">
              <p className="ga-kicker">Goal</p>
              <p className="ga-name">{lastAnswer.name}</p>
              <p className="ga-meta">+{lastAnswer.points} points</p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
