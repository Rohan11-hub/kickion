import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, Chip, ErrorNote, LinkButton, Panel, Points, Spinner } from '../components/ui';
import { useAuth } from '../state/AuthContext';
import { activePlayerDef } from '../../shared/catalog';
import { PlayerAvatar } from '../components/KickUps';
import { ApiError, api } from '../lib/api';
import { isSoundOn, onSoundChange, setSound } from '../lib/sound';

export default function Settings() {
  const { user, loading, logout } = useAuth();
  const navigate = useNavigate();
  const [sound, setSoundState] = useState(isSoundOn());
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => onSoundChange(setSoundState), []);

  useEffect(() => {
    if (!loading && !user) navigate('/login?next=/settings', { replace: true });
  }, [user, loading, navigate]);

  if (loading) return <Spinner label="Loading settings" />;
  if (!user) return null;

  const player = activePlayerDef(user.activePlayer);

  const changePassword = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    setMessage('');
    if (next.length < 8) {
      setError('New password must be at least 8 characters.');
      return;
    }
    setBusy(true);
    try {
      await api.post('/account/password', { currentPassword: current, newPassword: next });
      setMessage('Password updated.');
      setCurrent('');
      setNext('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not update your password.');
    } finally {
      setBusy(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    navigate('/');
  };

  return (
    <div className="shell py-8 sm:py-10">
      <p className="label">Account</p>
      <h1 className="mt-1 text-3xl">Settings</h1>

      <div className="mt-6 grid gap-5 lg:grid-cols-[1.1fr_0.9fr]">
        <div className="space-y-5">
          <Panel className="p-5">
            <h2 className="text-base">Profile</h2>
            <div className="mt-4 flex items-center gap-3">
              <PlayerAvatar playerId={player.id} className="h-12 w-12" />
              <div>
                <p className="text-sm font-bold text-white">{user.username}</p>
                <p className="text-[11px] text-zinc-500">{user.email}</p>
              </div>
              <div className="ml-auto text-right">
                <p className="label text-[9px]">Balance</p>
                <Points amount={user.points} className="text-turf-300" />
              </div>
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <Chip color="turf">Active: {player.name}</Chip>
              <Chip color="muted">{user.gamesPlayed} games</Chip>
              <Chip color="gold">Best {user.bestScore.toLocaleString()}</Chip>
            </div>
            <div className="mt-4 flex gap-2">
              <LinkButton to="/profile" variant="secondary" size="sm">View profile</LinkButton>
              <LinkButton to="/shop" size="sm">Change player</LinkButton>
            </div>
          </Panel>

          <Panel className="p-5">
            <h2 className="text-base">Change password</h2>
            <p className="mt-1 text-xs text-zinc-500">Use at least 8 characters.</p>
            <form onSubmit={changePassword} className="mt-4 space-y-3">
              <div>
                <label htmlFor="current" className="label mb-1.5 block">Current password</label>
                <input
                  id="current"
                  type="password"
                  value={current}
                  onChange={(event) => setCurrent(event.target.value)}
                  autoComplete="current-password"
                  className="w-full rounded border-2 border-ink-500 bg-ink-950/70 px-3 py-2.5 text-sm text-white focus:border-turf-500 focus:outline-none"
                  required
                />
              </div>
              <div>
                <label htmlFor="next" className="label mb-1.5 block">New password</label>
                <input
                  id="next"
                  type="password"
                  value={next}
                  onChange={(event) => setNext(event.target.value)}
                  autoComplete="new-password"
                  className="w-full rounded border-2 border-ink-500 bg-ink-950/70 px-3 py-2.5 text-sm text-white focus:border-turf-500 focus:outline-none"
                  required
                />
              </div>
              {error && <ErrorNote>{error}</ErrorNote>}
              {message && (
                <p className="clip-pixel border-2 border-turf-500/40 bg-turf-500/10 px-3 py-2 text-sm text-turf-300">{message}</p>
              )}
              <Button type="submit" size="md" disabled={busy}>
                {busy ? 'Saving…' : 'Update password'}
              </Button>
            </form>
          </Panel>
        </div>

        <div className="space-y-5">
          <Panel className="p-5">
            <h2 className="text-base">Sound</h2>
            <p className="mt-1 text-xs leading-relaxed text-zinc-500">
              Ball touches, button clicks and the goal sound. Sound starts off.
            </p>
            <div className="mt-4 flex items-center justify-between rounded border border-ink-700 bg-ink-900 px-3 py-2.5">
              <span className="text-sm text-zinc-300">{sound ? 'Sound on' : 'Sound off'}</span>
              <button
                type="button"
                role="switch"
                aria-checked={sound}
                aria-label="Sound effects"
                onClick={() => setSound(!sound)}
                className={`relative h-7 w-12 rounded-full border transition-colors ${
                  sound ? 'border-turf-500/60 bg-turf-500/30' : 'border-ink-600 bg-ink-800'
                }`}
              >
                <span
                  className={`absolute top-0.5 h-5 w-5 rounded-sm transition-all ${
                    sound ? 'left-6 bg-turf-400' : 'left-0.5 bg-zinc-500'
                  }`}
                />
              </button>
            </div>
          </Panel>

          <Panel className="p-5">
            <h2 className="text-base">Session</h2>
            <p className="mt-1 text-xs leading-relaxed text-zinc-500">
              Logging out keeps your points, players and history on your account.
            </p>
            <Button variant="secondary" size="md" className="mt-4 w-full" onClick={handleLogout}>
              Log out
            </Button>
          </Panel>

          <Panel className="p-5">
            <h2 className="text-base">About KICKION</h2>
            <p className="mt-1 text-xs leading-relaxed text-zinc-500">
              Seven questions per game, seven goal types, one currency: your score. Points are
              checked on the server, so a finished game credits your account once.
            </p>
          </Panel>
        </div>
      </div>
    </div>
  );
}
