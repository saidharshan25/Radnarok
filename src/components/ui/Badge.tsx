import type { ReactNode } from 'react';

type BadgeVariant = 'orange' | 'yellow' | 'frost' | 'neutral' | 'live';

interface BadgeProps {
  children: ReactNode;
  variant?: BadgeVariant;
  className?: string;
}

const BADGE_CLASSES: Record<BadgeVariant, string> = {
  orange: 'border-[#FFBA00]/35 bg-[#FFBA00]/10 text-[#FFBA00]',
  yellow: 'border-[#FFD34D]/35 bg-[#FFD34D]/10 text-[#FFD34D]',
  frost: 'border-white/20 bg-white/[0.06] text-zinc-100',
  neutral: 'border-white/10 bg-white/[0.04] text-zinc-300',
  live: 'border-emerald-400/25 bg-emerald-400/10 text-emerald-300',
};

export function Badge({ children, variant = 'neutral', className = '' }: BadgeProps) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-semibold tracking-[0.12em] uppercase ${BADGE_CLASSES[variant]} ${className}`}
    >
      {variant === 'live' && (
        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
      )}
      {children}
    </span>
  );
}
