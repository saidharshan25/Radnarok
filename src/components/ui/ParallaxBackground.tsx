import { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { useReducedMotion } from 'framer-motion';

gsap.registerPlugin(ScrollTrigger);

const RESPONSIVE_WIDTHS = [480, 768, 1200, 1600];

function buildSrcSet(src: string, ext: 'webp' | 'avif'): string | null {
  if (!/^\/?images\/[\w-]+\.(png|jpe?g|webp)$/i.test(src)) return null;
  const base = src.replace(/\.(png|jpe?g|webp)$/i, '').replace(/^images\//, '/images/');
  return RESPONSIVE_WIDTHS.map((w) => `${base}-${w}.${ext} ${w}w`).join(', ');
}

interface ParallaxBackgroundProps {
  src: string;
  alt: string;
  priority?: boolean;
  overlayOpacity?: number;
  parallaxY?: number;
  accent?: 'orange' | 'yellow' | 'both';
}

export function ParallaxBackground({
  src,
  alt,
  priority = false,
  overlayOpacity = 0.68,
  parallaxY = 64,
  accent = 'both',
}: ParallaxBackgroundProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [hasError, setHasError] = useState(false);
  const prefersReducedMotion = useReducedMotion();

  useEffect(() => {
    if (prefersReducedMotion || !containerRef.current || !imgRef.current) return;
    // Skip continuous parallax on coarse-pointer/mobile devices to reduce scroll jank.
    if (window.matchMedia('(pointer: coarse), (max-width: 767px)').matches) return;

    const ctx = gsap.context(() => {
      gsap.fromTo(
        imgRef.current,
        { y: -parallaxY / 2, scale: 1.08 },
        {
          y: parallaxY / 2,
          scale: 1.08,
          ease: 'none',
          scrollTrigger: {
            trigger: containerRef.current,
            start: 'top bottom',
            end: 'bottom top',
            scrub: true,
          },
        }
      );
    }, containerRef);

    return () => ctx.revert();
  }, [parallaxY, prefersReducedMotion]);

  const webpSrcSet = buildSrcSet(src, 'webp');
  // Skip AVIF on the above-the-fold hero so the manual <link rel=preload>
  // (WebP) is not downloaded twice on browsers that support AVIF.
  const avifSrcSet = priority ? null : buildSrcSet(src, 'avif');

  const accentGradient =
    accent === 'orange'
      ? 'radial-gradient(circle at 60% 35%, rgba(255, 186, 0, 0.16), transparent 55%)'
      : accent === 'yellow'
        ? 'radial-gradient(circle at 50% 45%, rgba(255, 211, 77, 0.1), transparent 55%)'
        : 'radial-gradient(circle at 70% 25%, rgba(255, 186, 0, 0.14), transparent 50%), radial-gradient(circle at 25% 75%, rgba(255, 255, 255, 0.08), transparent 52%)';

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden"
    >
      {/* Atmospheric base gradient */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at 50% 30%, rgba(18, 37, 46, 0.5), rgba(10, 10, 10, 0.98) 74%)',
        }}
      />

      {!hasError && (
        <picture className="block h-full w-full">
          {avifSrcSet && (
            <source srcSet={avifSrcSet} sizes="100vw" type="image/avif" />
          )}
          {webpSrcSet && (
            <source srcSet={webpSrcSet} sizes="100vw" type="image/webp" />
          )}
          <img
            ref={imgRef}
            src={src}
            alt={alt}
            loading={priority ? 'eager' : 'lazy'}
            fetchPriority={priority ? 'high' : 'auto'}
            decoding="async"
            onError={() => setHasError(true)}
            className="h-full w-full object-cover object-center opacity-70 will-change-transform"
          />
        </picture>
      )}

      {/* Dark gradient + scrim overlay so orange/yellow text stays readable */}
      <div
        className="absolute inset-0 bg-gradient-to-b from-[#0A0A0A]/70 via-[#0A0A0A]/40 to-[#0A0A0A]/90"
        style={{ backgroundColor: `rgba(10, 10, 10, ${Math.max(0.25, overlayOpacity - 0.25)})` }}
      />

      {/* Dominant orange/yellow energy glow */}
      <div className="absolute inset-0" style={{ background: accentGradient }} />

      {/* Top/bottom edge blend */}
      <div className="absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-[#0A0A0A] to-transparent" />
      <div className="absolute inset-x-0 bottom-0 h-32 bg-gradient-to-t from-[#0A0A0A] to-transparent" />
    </div>
  );
}
