import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { playSound } from '../lib/sound';

type Variant = 'primary' | 'secondary' | 'ghost' | 'gold' | 'danger';
type Size = 'sm' | 'md' | 'lg';

const VARIANTS: Record<Variant, string> = {
  primary:
    'bg-turf-500 text-ink-950 hover:bg-turf-400 border-turf-300/60 shadow-[0_4px_0_0_#12602f] active:shadow-[0_1px_0_0_#12602f] active:translate-y-[3px]',
  secondary:
    'bg-ink-800 text-zinc-100 hover:bg-ink-700 border-ink-500 shadow-[0_4px_0_0_#050807] active:shadow-[0_1px_0_0_#050807] active:translate-y-[3px]',
  ghost: 'bg-transparent text-zinc-300 hover:text-white hover:bg-ink-800 border-transparent',
  gold: 'bg-gold-400 text-ink-950 hover:bg-gold-500 border-gold-400/70 shadow-[0_4px_0_0_#7a5606] active:shadow-[0_1px_0_0_#7a5606] active:translate-y-[3px]',
  danger: 'bg-flare-500 text-white hover:bg-flare-400 border-flare-400/60 shadow-[0_4px_0_0_#7a2415]',
};

const SIZES: Record<Size, string> = {
  sm: 'px-3 py-1.5 text-xs',
  md: 'px-4 py-2.5 text-sm',
  lg: 'px-6 py-3.5 text-base',
};

export function buttonClass(variant: Variant = 'primary', size: Size = 'md', extra = '') {
  return [
    'inline-flex items-center justify-center gap-2 border-2 font-bold uppercase tracking-wider transition-all duration-100',
    'disabled:cursor-not-allowed disabled:opacity-50 disabled:shadow-none disabled:translate-y-0',
    'clip-pixel',
    VARIANTS[variant],
    SIZES[size],
    extra,
  ].join(' ');
}

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  silent?: boolean;
}

export function Button({ variant = 'primary', size = 'md', className = '', silent, onClick, ...rest }: ButtonProps) {
  return (
    <button
      className={buttonClass(variant, size, className)}
      onClick={(event) => {
        if (!silent) playSound('click');
        onClick?.(event);
      }}
      {...rest}
    />
  );
}

export function LinkButton({
  to,
  variant = 'primary',
  size = 'md',
  className = '',
  children,
}: {
  to: string;
  variant?: Variant;
  size?: Size;
  className?: string;
  children: ReactNode;
}) {
  return (
    <Link
      to={to}
      className={buttonClass(variant, size, className)}
      onClick={() => playSound('click')}
    >
      {children}
    </Link>
  );
}

export function Panel({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`panel ${className}`}>{children}</div>;
}

export function Chip({
  children,
  color = 'turf',
  className = '',
}: {
  children: ReactNode;
  color?: 'turf' | 'gold' | 'muted' | 'flare';
  className?: string;
}) {
  const tones = {
    turf: 'border-turf-500/40 bg-turf-500/10 text-turf-300',
    gold: 'border-gold-400/40 bg-gold-400/10 text-gold-400',
    muted: 'border-ink-500 bg-ink-800 text-zinc-400',
    flare: 'border-flare-400/40 bg-flare-500/10 text-flare-400',
  } as const;
  return (
    <span
      className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.16em] ${tones[color]} ${className}`}
    >
      {children}
    </span>
  );
}

export function SectionHeading({
  eyebrow,
  title,
  action,
}: {
  eyebrow?: string;
  title: string;
  action?: ReactNode;
}) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        {eyebrow && <p className="label mb-1">{eyebrow}</p>}
        <h2 className="text-xl sm:text-2xl">{title}</h2>
      </div>
      {action}
    </div>
  );
}

export function Spinner({ label = 'Loading' }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-3 py-10 text-sm text-zinc-400" role="status">
      <span className="h-4 w-4 animate-spin border-2 border-turf-500 border-t-transparent" />
      {label}
    </div>
  );
}

export function ErrorNote({ children }: { children: ReactNode }) {
  if (!children) return null;
  return (
    <p
      role="alert"
      className="clip-pixel border-2 border-flare-500/50 bg-flare-500/10 px-3 py-2 text-sm text-flare-400"
    >
      {children}
    </p>
  );
}

export function EmptyState({
  icon,
  title,
  children,
  action,
}: {
  icon?: ReactNode;
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-ink-600 bg-ink-900/60 px-6 py-14 text-center">
      {icon && <div className="text-3xl">{icon}</div>}
      <h3 className="text-base text-white">{title}</h3>
      {children && <p className="max-w-sm text-sm text-zinc-400">{children}</p>}
      {action}
    </div>
  );
}

export function Points({ amount, className = '' }: { amount: number; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-1.5 font-bold tabular-nums ${className}`}>
      <span className="h-3 w-3 shrink-0 rounded-full border-2 border-turf-300 bg-turf-500" aria-hidden="true" />
      {amount.toLocaleString()}
    </span>
  );
}
