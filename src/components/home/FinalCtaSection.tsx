import { ArrowRight } from 'lucide-react';
import { EVENT_CONFIG } from '../../config/event';
import { formatDeadlineShort, useEventSettings } from '../../lib/eventSettings';
import { Badge, NeonButton, ParallaxBackground, ScrollReveal } from '../ui';

export function FinalCtaSection() {
  const eventSettings = useEventSettings();
  return (
    <section
      aria-label="Final registration call to action"
      className="relative overflow-hidden py-24 sm:py-32"
    >
      <ParallaxBackground
        src={EVENT_CONFIG.assets.runeArena}
        alt="RAGNAROK Rune Arena"
        overlayOpacity={0.8}
        parallaxY={50}
        accent="both"
      />

      <div className="relative z-20 mx-auto max-w-3xl px-4 text-center sm:px-6">
        <ScrollReveal>
          <div className="flex justify-center">
            <Badge variant="neutral">
              <span className="h-1.5 w-1.5 rounded-full bg-[#FFBA00]" />
              Final call · closes {formatDeadlineShort(eventSettings.deadline)}
            </Badge>
          </div>

          <h2 className="font-display mt-6 text-5xl leading-[0.92] tracking-[0.02em] text-white sm:text-7xl">
            READY FOR THE <span className="text-[#FFBA00]">LAST STAND?</span>
          </h2>

          <p className="mx-auto mt-5 max-w-xl text-sm leading-relaxed text-zinc-300 sm:text-base">
            Lock your four-player Clash Squad for{' '}
            <span className="font-semibold text-white">
              {EVENT_CONFIG.tournament.entryFeeDisplay}
            </span>{' '}
            and battle for the{' '}
            <span className="font-semibold text-[#FFD34D]">
              {EVENT_CONFIG.tournament.prizePoolDisplay}
            </span>{' '}
            prize pool.
          </p>

          <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <NeonButton to="/register" variant="primary" size="lg" className="w-full sm:w-auto">
              Register your squad
              <ArrowRight className="h-4 w-4" />
            </NeonButton>

            <NeonButton to="/rules" variant="secondary" size="lg" className="w-full sm:w-auto">
              Read the rules
            </NeonButton>
          </div>

          <p className="mt-6 text-xs text-muted">
            Pay by UPI to Velom Visuals · Manual UTR verification · {EVENT_CONFIG.tournament.region}
          </p>
        </ScrollReveal>
      </div>
    </section>
  );
}
