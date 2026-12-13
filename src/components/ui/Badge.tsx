import type { ReactNode } from 'react';

type BadgeVariant = 'orange' | 'yellow' | 'frost' | 'neutral' | 'live';

interface BadgeProps {
  children: ReactNode;
  variant?: BadgeVariant;
  className?: string;
}

const BADGE_CLASSES: Record<BadgeVariant, string> = {
  orange: 'border-[#FF5A1F]/30 bg-[#FF5A1F]/10 text-[#FF8A5C]',
  yellow: 'border-[#FFE600]/25 bg-[#FFE600]/10 text-[#FFE600]',
  frost: 'border-[#1AD1FF]/25 bg-[#1AD1FF]/10 text-[#7DE3FF]',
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
