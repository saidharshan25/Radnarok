import { ArrowRight, Flame, Trophy, Users } from 'lucide-react';
import { EVENT_CONFIG } from '../../config/event';
import { formatMatchDay, useEventSettings } from '../../lib/eventSettings';
import { Badge, Countdown, NeonButton, ParallaxBackground } from '../ui';

interface HeroFact {
  label: string;
  value: string;
  accent: boolean;
}

export function HeroSection() {
  const eventSettings = useEventSettings();
  const facts: HeroFact[] = [
    { label: 'Prize pool', value: EVENT_CONFIG.tournament.prizePoolDisplay, accent: true },
    { label: 'Entry fee', value: `${EVENT_CONFIG.tournament.entryFeeDisplay} / squad`, accent: false },
    { label: 'Format', value: EVENT_CONFIG.tournament.matchFormat.mode, accent: false },
    { label: 'Squad slots', value: `${eventSettings.maxSquads} squads`, accent: false },
    ...(eventSettings.tournamentStartAt
      ? [
          {
            label: 'Match day',
            value: formatMatchDay(eventSettings.tournamentStartAt),
            accent: false,
          },
        ]
      : []),
  ];

  return (
    <section
      id="hero"
      className="hero-shell relative flex min-h-[92svh] items-center overflow-hidden pb-14 pt-[calc(var(--safe-top)+5.5rem)] sm:min-h-[92vh] sm:pb-20 sm:pt-32"
    >
      <ParallaxBackground
        src={EVENT_CONFIG.assets.fortressGate}
        alt="RAGNAROK Fortress Gate"
        priority
        overlayOpacity={0.74}
        parallaxY={70}
        accent="both"
      />

      <div className="relative z-20 mx-auto w-full max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="hero-grid grid items-center gap-9 sm:gap-12 lg:grid-cols-12 lg:gap-10">
          <div className="hero-copy lg:col-span-7">
            <Badge variant="neutral">
              <span className="h-1.5 w-1.5 rounded-full bg-[#FF5A1F]" />
              {EVENT_CONFIG.brand.presenterShort} presents
            </Badge>

            <h1 className="hero-title font-display mt-4 text-[clamp(3rem,15vw,5.5rem)] leading-[0.9] tracking-[0.02em] text-white sm:mt-5 lg:text-8xl">
              RAGNAROK
            </h1>

            <div className="hero-subtitle mt-3 flex items-center gap-3">
              <span className="h-px w-8 shrink-0 bg-[#FF5A1F] sm:w-9" />
              <p className="font-heading text-[11px] font-semibold tracking-[0.22em] text-[#FFE600] uppercase sm:text-base sm:tracking-[0.3em]">
                {EVENT_CONFIG.tournament.subtitle}
              </p>
            </div>

            <p className="hero-tagline mt-4 max-w-xl text-[15px] leading-relaxed text-zinc-300 sm:mt-5 sm:text-lg">
              {EVENT_CONFIG.tournament.tagline}
            </p>

            <div className="hero-chips mt-5 flex flex-wrap gap-x-5 gap-y-2 text-[13px] text-zinc-400 sm:mt-6 sm:gap-x-6 sm:text-sm">
              <span className="inline-flex items-center gap-2">
                <Trophy className="h-4 w-4 shrink-0 text-[#FFE600]" />
                {EVENT_CONFIG.tournament.prizePoolDisplay} prize pool
              </span>
              <span className="inline-flex items-center gap-2">
                <Users className="h-4 w-4 shrink-0 text-[#FF5A1F]" />
                {EVENT_CONFIG.tournament.matchFormat.mode} ({EVENT_CONFIG.tournament.matchFormat.teamSize}) · 4 + 1 sub
              </span>
              <span className="inline-flex items-center gap-2">
                <Flame className="h-4 w-4 shrink-0 text-muted" />
                {EVENT_CONFIG.tournament.region}
              </span>
            </div>

            <div className="hero-ctas mt-7 flex flex-col gap-3 sm:mt-8 sm:flex-row">
              <NeonButton to="/register" variant="primary" size="lg" className="w-full sm:w-auto">
                Register your squad
                <ArrowRight className="h-4 w-4" />
              </NeonButton>
              <NeonButton
                to="/tournament"
                variant="secondary"
                size="lg"
                className="w-full sm:w-auto"
              >
                Explore tournament
              </NeonButton>
            </div>
          </div>

          <div className="hero-aside lg:col-span-5">
            <div className="hero-card rounded-2xl border border-white/10 bg-[#0B0D12]/90 p-4 shadow-[0_30px_80px_-40px_rgba(0,0,0,0.95)] sm:p-6">
              <div className="flex items-center justify-between gap-3">
                <span className="text-[10px] font-semibold tracking-[0.16em] text-zinc-400 uppercase sm:text-[11px]">
                  Registration closes
                </span>
                <Badge variant="live">Open</Badge>
              </div>

              <div className="hero-countdown mt-3 sm:mt-4">
                <Countdown />
              </div>

              <div className="hero-facts mt-4 space-y-2.5 border-t border-white/10 pt-4 sm:mt-5 sm:space-y-3 sm:pt-5">
                {facts.map((fact) => (
                  <div key={fact.label} className="flex items-baseline justify-between gap-4">
                    <span className="text-[13px] text-muted sm:text-sm">{fact.label}</span>
                    <span
                      className={`text-[13px] font-semibold sm:text-sm ${
                        fact.accent ? 'text-[#FFE600]' : 'text-white'
                      }`}
                    >
                      {fact.value}
                    </span>
                  </div>
                ))}
              </div>

              <p className="hero-note mt-4 border-t border-white/10 pt-3 text-[11px] leading-relaxed text-muted sm:mt-5 sm:pt-4 sm:text-xs">
                Pay ₹149 directly by UPI QR to Velom Visuals and submit your 12-digit UTR.
                Verification can take a few hours.
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
