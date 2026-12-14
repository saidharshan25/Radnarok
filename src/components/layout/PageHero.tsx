import type { ReactNode } from 'react';
import { ParallaxBackground } from '../ui/ParallaxBackground';

interface PageHeroProps {
  badges?: ReactNode;
  title: string;
  highlight?: string;
  description?: ReactNode;
  actions?: ReactNode;
  meta?: ReactNode;
  image: string;
  imageAlt: string;
  overlayOpacity?: number;
  accent?: 'orange' | 'yellow' | 'both';
  align?: 'left' | 'center';
}

/** Consistent, editorial page header used across the site. */
export function PageHero({
  badges,
  title,
  highlight,
  description,
  actions,
  meta,
  image,
  imageAlt,
  overlayOpacity = 0.8,
  accent = 'both',
  align = 'left',
}: PageHeroProps) {
  const centered = align === 'center';

  return (
    <section className="page-hero relative overflow-hidden pb-16 pt-[calc(var(--safe-top)+6.5rem)] sm:pb-20 sm:pt-32">
      <ParallaxBackground
        src={image}
        alt={imageAlt}
        overlayOpacity={overlayOpacity}
        parallaxY={45}
        accent={accent}
      />

      <div className="relative z-20 mx-auto w-full max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className={centered ? 'mx-auto max-w-3xl text-center' : 'max-w-3xl'}>
          {badges && (
            <div
              className={`flex flex-wrap items-center gap-2 ${centered ? 'justify-center' : ''}`}
            >
              {badges}
            </div>
          )}

          <h1 className="font-display mt-5 text-4xl leading-[0.95] tracking-[0.02em] text-white sm:text-6xl lg:text-7xl">
            {title}
            {highlight && (
              <>
                {' '}
                <span className="text-[#FFBA00]">{highlight}</span>
              </>
            )}
          </h1>

          {description && (
            <div
              className={`page-hero-desc mt-5 text-sm leading-relaxed text-zinc-400 sm:text-base ${
                centered ? 'mx-auto max-w-2xl' : 'max-w-2xl'
              }`}
            >
              {description}
            </div>
          )}

          {actions && (
            <div
              className={`page-hero-actions mt-7 flex flex-col gap-3 sm:flex-row ${
                centered ? 'justify-center' : ''
              }`}
            >
              {actions}
            </div>
          )}

          {meta && (
            <div className={`page-hero-meta mt-7 ${centered ? 'flex justify-center' : ''}`}>
              {meta}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
