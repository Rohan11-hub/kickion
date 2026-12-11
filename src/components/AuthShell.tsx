import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import StadiumScene from './StadiumScene';
import { activePlayerDef } from '../../shared/catalog';
import PixelPlayer from './PixelPlayer';

export default function AuthShell({
  eyebrow,
  title,
  subtitle,
  children,
  footer,
  playerId,
}: {
  eyebrow: string;
  title: string;
  subtitle: string;
  children: ReactNode;
  footer: ReactNode;
  playerId?: string;
}) {
  const player = activePlayerDef(playerId);
  return (
    <div className="relative overflow-hidden">
      <div className="absolute inset-0">
        <StadiumScene />
      </div>
      <div className="absolute inset-0 bg-gradient-to-b from-ink-950/85 via-ink-950/92 to-ink-950" />

      <div className="shell relative grid items-center gap-8 py-10 sm:py-14 lg:grid-cols-[0.95fr_1.05fr]">
        <div className="order-2 lg:order-1">
          <div className="hidden justify-center lg:flex">
            <div className="h-[300px] w-[220px]">
              <PixelPlayer player={player} animate />
            </div>
          </div>
        </div>

        <div className="order-1 lg:order-2">
          <div className="mx-auto w-full max-w-md">
            <p className="label">{eyebrow}</p>
            <h1 className="mt-1 text-3xl">{title}</h1>
            <p className="mt-2 text-sm leading-relaxed text-zinc-400">{subtitle}</p>

            <div className="clip-pixel mt-6 border-2 border-ink-600 bg-ink-850/90 p-5 shadow-[0_6px_0_0_rgba(0,0,0,0.5)] sm:p-6">
              {children}
            </div>

            <div className="mt-4 text-center text-xs text-zinc-400">{footer}</div>
            <p className="mt-6 text-center text-[10px] uppercase tracking-[0.18em] text-zinc-600">
              <Link to="/" className="hover:text-zinc-400">← Back to KICKION</Link>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
