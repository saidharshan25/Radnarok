import type { ReactNode } from 'react';

interface SectionHeadingProps {
  eyebrow?: string;
  title: string;
  highlight?: string;
  subtitle?: string;
  align?: 'left' | 'center';
  icon?: ReactNode;
  className?: string;
}

export function SectionHeading({
  eyebrow,
  title,
  highlight,
  subtitle,
  align = 'left',
  icon,
  className = '',
}: SectionHeadingProps) {
  const centered = align === 'center';

  return (
    <div className={`${centered ? 'mx-auto max-w-2xl text-center' : ''} ${className}`}>
      {eyebrow && (
        <div
          className={`inline-flex items-center gap-2 text-[11px] font-semibold tracking-[0.18em] text-[#FF5A1F] uppercase ${
            centered ? 'justify-center' : ''
          }`}
        >
          {icon}
          <span>{eyebrow}</span>
        </div>
      )}

      <h2 className="font-heading mt-3 text-3xl leading-[1.1] font-semibold tracking-[-0.025em] text-white sm:text-4xl lg:text-[2.75rem]">
        {title}{' '}
        {highlight && <span className="text-[#FF5A1F]">{highlight}</span>}
      </h2>

      {subtitle && (
        <p
          className={`mt-3 max-w-2xl text-sm leading-relaxed text-zinc-400 sm:text-base ${
            centered ? 'mx-auto' : ''
          }`}
        >
          {subtitle}
        </p>
      )}
    </div>
  );
}
