import type { ReactNode } from 'react';

interface CardProps {
  children: ReactNode;
  glow?: 'none' | 'orange' | 'yellow';
  chamfered?: boolean;
  className?: string;
}

const GLOW_CLASSES = {
  none: 'border-white/10',
  orange: 'border-[#FF5A1F]/35',
  yellow: 'border-[#FFE600]/30',
};

export function Card({
  children,
  glow = 'none',
  chamfered = true,
  className = '',
}: CardProps) {
  return (
    <div
      className={`${
        chamfered ? 'rounded-2xl' : ''
      } border bg-[#0F1116]/95 p-5 shadow-[0_1px_0_0_rgba(255,255,255,0.04)_inset,0_24px_60px_-32px_rgba(0,0,0,0.9)] sm:p-6 ${
        GLOW_CLASSES[glow]
      } ${className}`}
    >
      {children}
    </div>
  );
}
