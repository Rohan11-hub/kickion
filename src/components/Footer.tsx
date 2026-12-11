import { Link } from 'react-router-dom';
import Logo from './Logo';

export default function Footer() {
  return (
    <footer className="mt-16 border-t border-ink-700/70 bg-ink-950/60">
      <div className="shell flex flex-col gap-6 py-8 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <Logo size="sm" />
          <p className="mt-2 max-w-sm text-xs leading-relaxed text-zinc-500">
            Seven questions. Seven goals. Your score is your currency. KICKION is a sample
            football arcade build — question content and player artwork are placeholders that
            can be replaced.
          </p>
        </div>
        <nav className="flex flex-wrap gap-x-5 gap-y-2 text-xs font-semibold uppercase tracking-[0.16em] text-zinc-500" aria-label="Footer">
          <Link to="/play" className="hover:text-zinc-200">Play</Link>
          <Link to="/shop" className="hover:text-zinc-200">Shop</Link>
          <Link to="/leaderboard" className="hover:text-zinc-200">Leaderboard</Link>
          <Link to="/profile" className="hover:text-zinc-200">Profile</Link>
          <Link to="/settings" className="hover:text-zinc-200">Settings</Link>
        </nav>
      </div>
      <div className="shell border-t border-ink-800 py-4 text-[10px] uppercase tracking-[0.2em] text-zinc-600">
        © {new Date().getFullYear()} KICKION · Football rarity arcade
      </div>
    </footer>
  );
}
