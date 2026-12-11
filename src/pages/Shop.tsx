import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { PLAYERS, ROSTER_LABELS, type Roster } from '../../shared/catalog';
import PixelPlayer from '../components/PixelPlayer';
import { Button, Chip, EmptyState, ErrorNote, LinkButton, Panel, Points, SectionHeading, Spinner } from '../components/ui';
import { useAuth } from '../state/AuthContext';
import { ApiError } from '../lib/api';
import { playSound } from '../lib/sound';

const FILTERS: { id: Roster | 'all'; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'current', label: 'Current stars' },
  { id: 'legend', label: 'Legends' },
  { id: 'icon', label: 'Icons' },
];

export default function Shop() {
  const { user, owned, loading, purchase, selectPlayer } = useAuth();
  const [filter, setFilter] = useState<Roster | 'all'>('all');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const ownedMap = useMemo(() => new Map(owned.map((item) => [item.playerId, item])), [owned]);
  const list = useMemo(
    () => PLAYERS.filter((player) => (filter === 'all' ? true : player.roster === filter)),
    [filter],
  );

  const handleBuy = async (playerId: string, name: string) => {
    setBusy(playerId);
    setError('');
    setNotice('');
    try {
      await purchase(playerId);
      playSound('purchase');
      await selectPlayer(playerId);
      setNotice(`${name} signed and set as your active player.`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'The purchase did not go through.');
      playSound('error');
    } finally {
      setBusy(null);
    }
  };

  const handleSelect = async (playerId: string, name: string) => {
    setBusy(playerId);
    setError('');
    setNotice('');
    try {
      await selectPlayer(playerId);
      playSound('click');
      setNotice(`${name} is now your active player.`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not select this player.');
    } finally {
      setBusy(null);
    }
  };

  if (loading) return <Spinner label="Loading the shop" />;

  return (
    <div className="shell py-8 sm:py-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="label">The transfer market</p>
          <h1 className="mt-1 text-3xl sm:text-4xl">Player shop</h1>
          <p className="mt-2 max-w-lg text-sm text-zinc-400">
            Buy football players with the points you score. Every signed player can be selected and
            will perform your kick-ups on the homepage.
          </p>
        </div>
        {user ? (
          <Panel className="px-4 py-3 text-right">
            <p className="label text-[9px]">Your balance</p>
            <Points amount={user.points} className="text-xl text-turf-300" />
          </Panel>
        ) : (
          <LinkButton to="/signup" size="md">Sign up to buy</LinkButton>
        )}
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-2">
        {FILTERS.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setFilter(item.id)}
            className={`rounded border px-3 py-1.5 text-[11px] font-bold uppercase tracking-[0.16em] transition-colors ${
              filter === item.id
                ? 'border-turf-500/60 bg-turf-500/10 text-turf-300'
                : 'border-ink-600 bg-ink-850 text-zinc-400 hover:text-white'
            }`}
            aria-pressed={filter === item.id}
          >
            {item.label}
          </button>
        ))}
        <span className="ml-auto text-[11px] text-zinc-500">
          {owned.length}/{PLAYERS.length} owned
        </span>
      </div>

      {(error || notice) && (
        <div className="mt-4 max-w-2xl space-y-2">
          {error && <ErrorNote>{error}</ErrorNote>}
          {notice && (
            <p className="clip-pixel border-2 border-turf-500/40 bg-turf-500/10 px-3 py-2 text-sm text-turf-300">{notice}</p>
          )}
        </div>
      )}

      <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {list.map((player) => {
          const isOwned = ownedMap.has(player.id);
          const isActive = user?.activePlayer === player.id;
          const affordable = (user?.points ?? 0) >= player.price;
          const isBusy = busy === player.id;

          return (
            <Panel
              key={player.id}
              className={`clip-pixel relative flex flex-col overflow-hidden transition-transform hover:-translate-y-0.5 ${
                isActive ? 'border-turf-500/60 shadow-glow' : ''
              }`}
            >
              <div className="relative flex h-44 items-end justify-center overflow-hidden bg-gradient-to-b from-ink-700/80 to-ink-900">
                <div className="absolute inset-0 dotgrid opacity-20" />
                <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-ink-950 to-transparent" />
                <div className="relative h-40 w-28 translate-y-1">
                  <PixelPlayer player={player} />
                </div>
                <div className="absolute left-2 top-2 flex flex-col gap-1">
                  <Chip color={player.roster === 'icon' ? 'gold' : player.roster === 'legend' ? 'flare' : 'muted'}>
                    {ROSTER_LABELS[player.roster]}
                  </Chip>
                  {isActive && <Chip color="turf">Selected</Chip>}
                  {isOwned && !isActive && <Chip color="muted">Owned</Chip>}
                </div>
                <span className="absolute right-2 top-2 rounded border border-ink-600 bg-ink-950/80 px-1.5 py-0.5 text-[10px] font-bold text-zinc-400">
                  #{player.number}
                </span>
              </div>

              <div className="flex flex-1 flex-col gap-2 p-3">
                <div>
                  <h3 className="truncate text-sm font-bold text-white">{player.name}</h3>
                  <p className="truncate text-[11px] uppercase tracking-wider text-zinc-500">{player.team}</p>
                </div>

                <div className="mt-auto flex items-center justify-between gap-2">
                  {player.price === 0 ? (
                    <span className="text-sm font-bold text-turf-300">Free</span>
                  ) : (
                    <Points amount={player.price} className="text-sm text-gold-400" />
                  )}
                  {!user ? (
                    <Link to="/login" className="text-[10px] font-bold uppercase tracking-wider text-zinc-400 hover:text-white">
                      Log in
                    </Link>
                  ) : isActive ? (
                    <span className="rounded border border-turf-500/50 bg-turf-500/10 px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-turf-300">
                      Selected
                    </span>
                  ) : isOwned ? (
                    <Button size="sm" variant="secondary" disabled={isBusy} onClick={() => handleSelect(player.id, player.name)}>
                      {isBusy ? '…' : 'Select'}
                    </Button>
                  ) : (
                    <Button
                      size="sm"
                      variant={affordable ? 'gold' : 'secondary'}
                      disabled={!affordable || isBusy}
                      onClick={() => handleBuy(player.id, player.name)}
                      title={affordable ? `Buy for ${player.price.toLocaleString()} points` : 'Not enough points'}
                    >
                      {isBusy ? '…' : affordable ? 'Buy' : `Need ${(player.price - (user?.points ?? 0)).toLocaleString()}`}
                    </Button>
                  )}
                </div>
              </div>
            </Panel>
          );
        })}
      </div>

      {list.length === 0 && (
        <div className="mt-6">
          <EmptyState title="No players in this group yet">Try another filter.</EmptyState>
        </div>
      )}

      <div className="mt-10 grid gap-4 sm:grid-cols-2">
        <Panel className="p-5">
          <SectionHeading eyebrow="How to earn" title="Score points, buy players" />
          <p className="text-sm leading-relaxed text-zinc-400">
            One game gives between 700 and 7,000 points. The rarer your answers, the closer you get
            to a Bicycle Kick and its 1,000 points.
          </p>
          <LinkButton to="/play" size="sm" className="mt-4">Play a game</LinkButton>
        </Panel>
        <Panel className="p-5">
          <SectionHeading eyebrow="Artwork note" title="Replaceable sprites" />
          <p className="text-sm leading-relaxed text-zinc-400">
            Every player is drawn by the KICKION pixel-art sprite system. Names and kits are
            styled from a central catalogue, so the art can be swapped for licensed character art
            without touching the game code.
          </p>
        </Panel>
      </div>
    </div>
  );
}
