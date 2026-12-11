import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { OwnedPlayer, PublicUser, RecentGame } from '../../shared/types';
import { GOALS, PLAYERS, activePlayerDef } from '../../shared/catalog';
import PixelPlayer from '../components/PixelPlayer';
import KickUps from '../components/KickUps';
import { Button, Chip, ErrorNote, LinkButton, Panel, Points, Spinner } from '../components/ui';
import { useAuth } from '../state/AuthContext';
import { api, ApiError } from '../lib/api';

interface ProfileData {
  user: PublicUser;
  owned: OwnedPlayer[];
  recent: RecentGame[];
  activeGameId: string | null;
}

export default function Profile() {
  const { user, loading, selectPlayer } = useAuth();
  const navigate = useNavigate();
  const [data, setData] = useState<ProfileData | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    if (loading) return;
    if (!user) {
      navigate('/login?next=/profile', { replace: true });
      return;
    }
    api
      .get<ProfileData>('/profile')
      .then(setData)
      .catch((err) => setError(err instanceof ApiError ? err.message : 'Could not load your profile.'));
  }, [user, loading, navigate]);

  if (loading || (!data && !error)) return <Spinner label="Loading your profile" />;

  if (!user) return null;
  if (error && !data) {
    return (
      <div className="shell py-16">
        <ErrorNote>{error}</ErrorNote>
      </div>
    );
  }
  if (!data) return null;

  const player = activePlayerDef(user.activePlayer);
  const ownedPlayers = PLAYERS.filter((item) => data.owned.some((entry) => entry.playerId === item.id));

  const handleSelect = async (playerId: string) => {
    setBusy(playerId);
    setError('');
    try {
      await selectPlayer(playerId);
      const fresh = await api.get<ProfileData>('/profile');
      setData(fresh);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not select this player.');
    } finally {
      setBusy(null);
    }
  };

  const stats = [
    { label: 'Points balance', value: user.points.toLocaleString(), accent: 'text-turf-300' },
    { label: 'Games played', value: data.user.gamesPlayed.toString(), accent: 'text-white' },
    { label: 'Total earned', value: data.user.totalEarned.toLocaleString(), accent: 'text-gold-400' },
    { label: 'Best game', value: data.user.bestScore.toLocaleString(), accent: 'text-white' },
  ];

  return (
    <div className="shell py-8 sm:py-10">
      <div className="grid gap-5 lg:grid-cols-[1.2fr_0.8fr]">
        <Panel className="relative overflow-hidden p-5 sm:p-6">
          <div className="pointer-events-none absolute inset-0 dotgrid opacity-10" />
          <div className="relative flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="label">Player profile</p>
              <h1 className="mt-1 text-3xl">{data.user.username}</h1>
              <p className="mt-1 text-xs text-zinc-500">
                Joined {new Date(data.user.createdAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <LinkButton to="/settings" variant="secondary" size="sm">Settings</LinkButton>
              <LinkButton to="/shop" size="sm">Shop</LinkButton>
            </div>
          </div>

          <div className="relative mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {stats.map((stat) => (
              <div key={stat.label} className="rounded border border-ink-700 bg-ink-900/70 p-3">
                <p className="text-[10px] uppercase tracking-[0.14em] text-zinc-500">{stat.label}</p>
                <p className={`mt-1 text-lg font-extrabold tabular-nums ${stat.accent}`}>{stat.value}</p>
              </div>
            ))}
          </div>

          {data.activeGameId && (
            <div className="relative mt-4 flex flex-wrap items-center justify-between gap-3 rounded border border-gold-400/30 bg-gold-400/5 px-3 py-2.5">
              <p className="text-xs text-gold-400">You have a game in progress.</p>
              <LinkButton to="/play" variant="gold" size="sm">Start a fresh game</LinkButton>
            </div>
          )}
        </Panel>

        <Panel className="flex flex-col items-center p-5 text-center">
          <p className="label">Selected player</p>
          <div className="h-[190px] w-36">
            <KickUps player={player} size="scene" showShadow={false} />
          </div>
          <h2 className="mt-2 text-lg">{player.name}</h2>
          <p className="text-[11px] uppercase tracking-wider text-zinc-500">{player.team}</p>
          <div className="mt-3 flex items-center gap-2">
            <Chip color="turf">Active</Chip>
            <Chip color="muted">#{player.number}</Chip>
          </div>
        </Panel>
      </div>

      {error && <div className="mt-4"><ErrorNote>{error}</ErrorNote></div>}

      <section className="mt-8">
        <div className="mb-4 flex items-end justify-between gap-3">
          <div>
            <p className="label">Your squad</p>
            <h2 className="text-xl">{data.owned.length} of {PLAYERS.length} owned</h2>
          </div>
          <Link to="/shop" className="text-[11px] font-bold uppercase tracking-wider text-turf-300 hover:text-turf-200">
            Buy more
          </Link>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {ownedPlayers.map((item) => {
            const isActive = item.id === user.activePlayer;
            return (
              <Panel key={item.id} className={`flex flex-col overflow-hidden ${isActive ? 'border-turf-500/60' : ''}`}>
                <div className="flex h-28 items-end justify-center bg-gradient-to-b from-ink-700/60 to-ink-900">
                  <div className="h-28 w-20 translate-y-1">
                    <PixelPlayer player={item} />
                  </div>
                </div>
                <div className="p-2.5">
                  <p className="truncate text-xs font-bold text-white">{item.name}</p>
                  <p className="truncate text-[10px] uppercase tracking-wider text-zinc-500">{item.team}</p>
                  <div className="mt-2">
                    {isActive ? (
                      <span className="block rounded border border-turf-500/40 bg-turf-500/10 py-1 text-center text-[10px] font-bold uppercase tracking-wider text-turf-300">
                        Selected
                      </span>
                    ) : (
                      <Button
                        size="sm"
                        variant="secondary"
                        className="w-full !px-2 !py-1 !text-[10px]"
                        disabled={busy === item.id}
                        onClick={() => handleSelect(item.id)}
                      >
                        Select
                      </Button>
                    )}
                  </div>
                </div>
              </Panel>
            );
          })}
        </div>
      </section>

      <section className="mt-8">
        <div className="mb-4 flex items-end justify-between gap-3">
          <div>
            <p className="label">Match history</p>
            <h2 className="text-xl">Recent games</h2>
          </div>
          <LinkButton to="/play" size="sm" variant="secondary">Play</LinkButton>
        </div>

        {data.recent.length === 0 ? (
          <Panel className="flex flex-col items-center gap-3 px-6 py-12 text-center">
            <p className="text-sm text-zinc-400">No completed games yet. Seven answers and your first result lands here.</p>
            <LinkButton to="/play" size="sm">Play your first game</LinkButton>
          </Panel>
        ) : (
          <ul className="space-y-2">
            {data.recent.map((game) => {
              const top = [...game.goalsList].sort((a, b) => b.points - a.points)[0];
              const goalMeta = GOALS.find((goal) => goal.name === top?.goalName);
              return (
                <li key={game.gameId}>
                  <Link
                    to={`/results/${game.gameId}`}
                    className="flex flex-wrap items-center justify-between gap-3 rounded border border-ink-700 bg-ink-850/80 px-4 py-3 transition-colors hover:border-turf-600/60"
                  >
                    <div>
                      <p className="text-sm font-bold text-white">
                        <Points amount={game.score} className="text-white" /> <span className="text-[10px] font-normal uppercase tracking-wider text-zinc-500">points</span>
                      </p>
                      <p className="text-[11px] text-zinc-500">
                        {new Date(game.completedAt).toLocaleString(undefined, {
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}{' '}
                        · {game.goals} goals
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      {top && (
                        <span className="text-[11px] font-semibold" style={{ color: goalMeta?.color ?? '#9aa8a1' }}>
                          Best: {top.goalName}
                        </span>
                      )}
                      <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">View →</span>
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
