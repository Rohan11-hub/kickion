import { useEffect, useState } from 'react';
import type { LeaderRow } from '../../shared/types';
import { PlayerAvatar } from '../components/KickUps';
import { Chip, EmptyState, ErrorNote, LinkButton, Panel, Points, Spinner } from '../components/ui';
import { useAuth } from '../state/AuthContext';
import { api, ApiError } from '../lib/api';

export default function Leaderboard() {
  const { user } = useAuth();
  const [rows, setRows] = useState<LeaderRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    api
      .get<{ leaderboard: LeaderRow[] }>('/leaderboard')
      .then((data) => setRows(data.leaderboard))
      .catch((err) => setError(err instanceof ApiError ? err.message : 'Could not load the leaderboard.'))
      .finally(() => setLoading(false));
  }, []);

  const medal = (rank: number) => (rank === 1 ? 'gold' : rank === 2 ? 'muted' : rank === 3 ? 'flare' : 'turf');

  return (
    <div className="shell py-8 sm:py-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="label">Numbers on the board</p>
          <h1 className="mt-1 text-3xl sm:text-4xl">Leaderboard</h1>
          <p className="mt-2 max-w-xl text-sm text-zinc-400">
            Ranked by total points earned from completed games. Only real accounts appear here.
          </p>
        </div>
        <LinkButton to="/play" size="md">Play a game</LinkButton>
      </div>

      <div className="mt-6">
        {loading ? (
          <Spinner label="Loading the table" />
        ) : error ? (
          <ErrorNote>{error}</ErrorNote>
        ) : rows.length === 0 ? (
          <EmptyState
            title="The board is empty"
            action={<LinkButton to="/play" size="sm" className="mt-2">Be the first</LinkButton>}
          >
            Finish one game and your name goes here. Every completed game counts.
          </EmptyState>
        ) : (
          <Panel className="overflow-hidden">
            <div className="hidden grid-cols-[64px_1fr_120px_120px_100px] gap-2 border-b border-ink-700 bg-ink-900/80 px-4 py-2.5 text-[10px] font-bold uppercase tracking-[0.16em] text-zinc-500 sm:grid">
              <span>Rank</span>
              <span>Player</span>
              <span className="text-right">Total earned</span>
              <span className="text-right">Best game</span>
              <span className="text-right">Games</span>
            </div>
            <ul className="divide-y divide-ink-800">
              {rows.map((row) => {
                const isMe = user?.username.toLowerCase() === row.username.toLowerCase();
                return (
                  <li
                    key={row.username}
                    className={`grid grid-cols-[44px_1fr_auto] items-center gap-2 px-4 py-3 sm:grid-cols-[64px_1fr_120px_120px_100px] ${
                      isMe ? 'bg-turf-500/5' : ''
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      <span
                        className={`inline-flex h-7 w-7 items-center justify-center rounded border text-xs font-extrabold tabular-nums ${
                          row.rank === 1
                            ? 'border-gold-400/60 bg-gold-400/15 text-gold-400'
                            : row.rank === 2
                              ? 'border-zinc-400/50 bg-zinc-400/10 text-zinc-300'
                              : row.rank === 3
                                ? 'border-flare-400/50 bg-flare-500/10 text-flare-400'
                                : 'border-ink-600 bg-ink-800 text-zinc-500'
                        }`}
                      >
                        {row.rank}
                      </span>
                    </span>

                    <div className="flex min-w-0 items-center gap-2">
                      <PlayerAvatar playerId={row.activePlayer} className="h-8 w-8" />
                      <div className="min-w-0">
                        <p className="flex items-center gap-2 truncate text-sm font-semibold text-white">
                          {row.username}
                          {isMe && <Chip color="turf">You</Chip>}
                        </p>
                        <p className="text-[11px] text-zinc-500 sm:hidden">
                          {row.totalEarned.toLocaleString()} pts · best {row.bestScore.toLocaleString()} · {row.gamesPlayed} games
                        </p>
                      </div>
                    </div>

                    <span className="hidden text-right font-bold tabular-nums text-turf-300 sm:block">
                      {row.totalEarned.toLocaleString()}
                    </span>
                    <span className="hidden text-right tabular-nums text-zinc-300 sm:block">
                      {row.bestScore.toLocaleString()}
                    </span>
                    <span className="hidden text-right tabular-nums text-zinc-400 sm:block">{row.gamesPlayed}</span>

                    <span className="text-right sm:hidden">
                      <Points amount={row.totalEarned} className="text-sm text-turf-300" />
                    </span>
                  </li>
                );
              })}
            </ul>
          </Panel>
        )}
      </div>

      <div className="mt-6 grid gap-3 sm:grid-cols-3">
        {[
          { label: 'Total earned', body: 'Every point from every completed game.' },
          { label: 'Best game', body: 'Your highest single-game score out of 7,000.' },
          { label: 'Games', body: 'Seven answers per game. No half-finished entries.' },
        ].map((item) => (
          <Panel key={item.label} className="p-4">
            <p className="label">{item.label}</p>
            <p className="mt-1 text-xs leading-relaxed text-zinc-400">{item.body}</p>
          </Panel>
        ))}
      </div>
    </div>
  );
}
