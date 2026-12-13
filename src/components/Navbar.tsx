import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import Logo from './Logo';
import { useAuth } from '../state/AuthContext';
import { PlayerAvatar } from './KickUps';
import { activePlayerDef } from '../../shared/catalog';
import { isSoundOn, onSoundChange, playSound, setSound } from '../lib/sound';
import { Points } from './ui';

function SpeakerIcon({ on }: { on: boolean }) {
  return (
    <svg viewBox="0 0 16 16" className="pixelated h-3.5 w-3.5" aria-hidden="true" fill="currentColor">
      <rect x="2" y="6" width="3" height="4" />
      <rect x="5" y="4" width="2" height="8" />
      <rect x="7" y="3" width="1" height="10" />
      {on ? (
        <>
          <rect x="10" y="5" width="1" height="6" />
          <rect x="12" y="3" width="1" height="10" />
        </>
      ) : (
        <>
          <rect x="10" y="6" width="1" height="1" />
          <rect x="11" y="7" width="1" height="2" />
          <rect x="12" y="8" width="1" height="1" />
          <rect x="12" y="6" width="1" height="1" />
          <rect x="10" y="9" width="1" height="1" />
        </>
      )}
    </svg>
  );
}

const LINKS = [
  { to: '/', label: 'Home', end: true },
  { to: '/play', label: 'Play' },
  { to: '/321', label: '3-2-1' },
  { to: '/career', label: 'Career' },
  { to: '/shop', label: 'Shop' },
  { to: '/leaderboard', label: 'Leaderboard' },
  { to: '/profile', label: 'Profile' },
];

function SoundToggle({ compact = false }: { compact?: boolean }) {
  const [on, setOn] = useState(isSoundOn());
  useEffect(() => onSoundChange(setOn), []);
  return (
    <button
      type="button"
      onClick={() => setSound(!on)}
      aria-pressed={on}
      aria-label={on ? 'Turn sound off' : 'Turn sound on'}
      title={on ? 'Sound on' : 'Sound off'}
      className={`inline-flex items-center gap-2 rounded border border-ink-600 bg-ink-850 px-2.5 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-400 transition-colors hover:text-white ${
        compact ? 'w-full justify-center' : ''
      }`}
    >
      <SpeakerIcon on={on} />
      {compact ? (on ? 'Sound on' : 'Sound off') : null}
    </button>
  );
}

export default function Navbar() {
  const { user, logout, loading } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMobileOpen(false);
    setMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) setMenuOpen(false);
    };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, []);

  useEffect(() => {
    document.body.style.overflow = mobileOpen ? 'hidden' : '';
    return () => {
      document.body.style.overflow = '';
    };
  }, [mobileOpen]);

  const player = activePlayerDef(user?.activePlayer);

  const handleLogout = async () => {
    await logout();
    setMenuOpen(false);
    navigate('/');
  };

  return (
    <header className="sticky top-0 z-40 border-b border-ink-700/80 bg-ink-950/85 backdrop-blur-md">
      <div className="shell flex h-16 items-center justify-between gap-4">
        <div className="flex items-center gap-6">
          <Logo size="sm" />
          <nav className="hidden items-center gap-1 lg:flex" aria-label="Main">
            {LINKS.map((link) => (
              <NavLink
                key={link.to}
                to={link.to}
                end={link.end}
                className={({ isActive }) =>
                  `rounded px-3 py-2 text-[11px] font-semibold uppercase tracking-[0.18em] transition-colors ${
                    isActive ? 'bg-ink-800 text-turf-300' : 'text-zinc-400 hover:bg-ink-850 hover:text-white'
                  }`
                }
              >
                {link.label}
              </NavLink>
            ))}
          </nav>
        </div>

        <div className="flex items-center gap-2 sm:gap-3">
          {user && (
            <Link
              to="/profile"
              className="hidden items-center gap-2 rounded border border-ink-600 bg-ink-850 px-2.5 py-1.5 text-sm hover:border-turf-600 sm:inline-flex"
              title="Your point balance"
            >
              <Points amount={user.points} className="text-turf-300" />
            </Link>
          )}
          <div className="hidden sm:block">
            <SoundToggle />
          </div>

          {loading ? (
            <span className="h-8 w-8 animate-pulse rounded bg-ink-700" aria-hidden="true" />
          ) : user ? (
            <div className="relative" ref={menuRef}>
              <button
                type="button"
                onClick={() => setMenuOpen((open) => !open)}
                className="flex items-center gap-2 rounded border border-ink-600 bg-ink-850 px-2 py-1.5 text-sm text-zinc-200 hover:border-turf-600"
                aria-haspopup="menu"
                aria-expanded={menuOpen}
              >
                <PlayerAvatar playerId={player.id} className="h-7 w-7" />
                <span className="hidden max-w-[8rem] truncate font-semibold md:inline">{user.username}</span>
                <span aria-hidden="true" className="text-[9px] text-zinc-500">
                  ▼
                </span>
              </button>
              {menuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 mt-2 w-56 animate-pop-in overflow-hidden rounded-lg border border-ink-600 bg-ink-850 shadow-xl"
                >
                  <div className="border-b border-ink-700 px-4 py-3">
                    <p className="truncate text-sm font-bold text-white">{user.username}</p>
                    <p className="mt-1 text-[11px] text-zinc-400">Active: {player.name}</p>
                    <p className="mt-1 text-xs">
                      <Points amount={user.points} className="text-turf-300" />
                    </p>
                  </div>
                  <Link to="/profile" className="block px-4 py-2.5 text-sm text-zinc-300 hover:bg-ink-800 hover:text-white" role="menuitem">
                    Profile
                  </Link>
                  <Link to="/settings" className="block px-4 py-2.5 text-sm text-zinc-300 hover:bg-ink-800 hover:text-white" role="menuitem">
                    Settings
                  </Link>
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="block w-full px-4 py-2.5 text-left text-sm text-flare-400 hover:bg-ink-800"
                    role="menuitem"
                  >
                    Log out
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="hidden items-center gap-2 sm:flex">
              <Link
                to="/login"
                className="rounded px-3 py-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-zinc-300 hover:text-white"
              >
                Log in
              </Link>
              <Link
                to="/signup"
                onClick={() => playSound('click')}
                className="clip-pixel border-2 border-turf-300/60 bg-turf-500 px-4 py-2 text-[11px] font-bold uppercase tracking-[0.18em] text-ink-950 transition-colors hover:bg-turf-400"
              >
                Sign up
              </Link>
            </div>
          )}

          <button
            type="button"
            className="inline-flex h-9 w-9 items-center justify-center rounded border border-ink-600 bg-ink-850 text-zinc-300 lg:hidden"
            aria-label={mobileOpen ? 'Close menu' : 'Open menu'}
            aria-expanded={mobileOpen}
            onClick={() => setMobileOpen((open) => !open)}
          >
            <span aria-hidden="true">{mobileOpen ? '✕' : '☰'}</span>
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="fixed inset-x-0 top-16 z-40 max-h-[calc(100vh-4rem)] overflow-y-auto border-t border-ink-700 bg-ink-950 px-4 pb-8 pt-4 shadow-[0_24px_48px_rgba(0,0,0,0.6)] lg:hidden">
          <nav className="flex flex-col gap-1" aria-label="Mobile">
            {LINKS.map((link) => (
              <NavLink
                key={link.to}
                to={link.to}
                end={link.end}
                className={({ isActive }) =>
                  `rounded px-3 py-3 text-sm font-semibold uppercase tracking-[0.16em] ${
                    isActive ? 'bg-ink-800 text-turf-300' : 'text-zinc-300'
                  }`
                }
              >
                {link.label}
              </NavLink>
            ))}
          </nav>
          <div className="mt-4 flex flex-col gap-2 border-t border-ink-700 pt-4">
            <SoundToggle compact />
            {user ? (
              <>
                <div className="flex items-center justify-between rounded border border-ink-700 bg-ink-850 px-3 py-2.5 text-sm">
                  <span className="text-zinc-400">Balance</span>
                  <Points amount={user.points} className="text-turf-300" />
                </div>
                <Link to="/settings" className="rounded border border-ink-700 bg-ink-850 px-3 py-2.5 text-sm text-zinc-300">
                  Settings
                </Link>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="rounded border border-flare-500/40 bg-flare-500/10 px-3 py-2.5 text-left text-sm text-flare-400"
                >
                  Log out
                </button>
              </>
            ) : (
              <>
                <Link to="/login" className="rounded border border-ink-700 bg-ink-850 px-3 py-2.5 text-center text-sm text-zinc-200">
                  Log in
                </Link>
                <Link
                  to="/signup"
                  className="clip-pixel border-2 border-turf-300/60 bg-turf-500 px-3 py-2.5 text-center text-sm font-bold uppercase tracking-widest text-ink-950"
                >
                  Sign up free
                </Link>
              </>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
