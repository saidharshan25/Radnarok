import { useState } from 'react';
import { Award, Crown, Trophy } from 'lucide-react';
import { EVENT_CONFIG } from '../../config/event';
import { AnimatedCounter, Card, ScrollReveal, SectionHeading } from '../ui';

const RANK_ICONS = [Crown, Award, Trophy];

export function PrizePoolSection() {
  const [chaliceError, setChaliceError] = useState(false);

  return (
    <section id="prizes" className="relative overflow-hidden py-20 sm:py-24">
      <div className="relative z-20 mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <ScrollReveal>
          <div className="grid items-center gap-8 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <SectionHeading
                eyebrow="Prize pool"
                title="A payout worth"
                highlight="fighting for"
                subtitle="The top three Clash Squad rosters take home verified cash payouts after the Grand Finals."
                icon={<Trophy className="h-3.5 w-3.5" />}
              />

              <div className="mt-7 flex flex-wrap items-end gap-x-5 gap-y-2">
                <AnimatedCounter
                  target={EVENT_CONFIG.tournament.prizePoolInr}
                  prefix="₹"
                  className="font-display text-5xl leading-none tracking-wide text-[#FFD34D] sm:text-6xl"
                />
                <div className="pb-1 text-sm text-zinc-400">
                  <div className="font-semibold text-zinc-200">Guaranteed prize pool</div>
                  <div>Top 3 squads · paid after finals</div>
                </div>
              </div>
            </div>

            <div className="lg:col-span-5">
              <div className="overflow-hidden rounded-2xl border border-white/10 bg-[#111111]">
                <div className="aspect-[16/10] w-full bg-gradient-to-br from-[#14120A] via-[#111111] to-[#1A1408]">
                  {!chaliceError && (
                    <picture className="block h-full w-full">
                      <source
                        srcSet="/images/rune-chalice-480.avif 480w, /images/rune-chalice-768.avif 768w, /images/rune-chalice-1200.avif 1200w, /images/rune-chalice-1600.avif 1600w"
                        sizes="(min-width: 1024px) 40vw, 100vw"
                        type="image/avif"
                      />
                      <source
                        srcSet="/images/rune-chalice-480.webp 480w, /images/rune-chalice-768.webp 768w, /images/rune-chalice-1200.webp 1200w, /images/rune-chalice-1600.webp 1600w"
                        sizes="(min-width: 1024px) 40vw, 100vw"
                        type="image/webp"
                      />
                      <img
                        src={EVENT_CONFIG.assets.runeChalice}
                        alt="RAGNAROK rune chalice"
                        width={1600}
                        height={1600}
                        loading="lazy"
                        decoding="async"
                        onError={() => setChaliceError(true)}
                        className="h-full w-full object-cover object-center"
                      />
                    </picture>
                  )}
                </div>
                <div className="flex items-center justify-between border-t border-white/[0.07] px-4 py-3 text-[11px] font-medium tracking-[0.12em] text-muted uppercase">
                  <span>Rune chalice</span>
                  <span>Top 3 payouts</span>
                </div>
              </div>
            </div>
          </div>
        </ScrollReveal>

        <div className="mt-12 grid items-stretch gap-4 md:grid-cols-3">
          {EVENT_CONFIG.prizes.map((tier, index) => {
            const Icon = RANK_ICONS[index] ?? Award;
            const isFirst = index === 0;

            return (
              <ScrollReveal key={tier.rank} delay={index * 0.06}>
                <Card
                  glow={isFirst ? 'yellow' : 'none'}
                  className={`flex h-full flex-col justify-between ${
                    isFirst ? 'bg-[#FFD34D]/[0.035]' : ''
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-[11px] font-semibold tracking-[0.14em] text-muted uppercase">
                        {tier.rank}
                      </span>
                      <Icon
                        className={`h-4 w-4 ${
                          isFirst
                            ? 'text-[#FFD34D]'
                            : index === 1
                              ? 'text-[#E8A800]'
                              : 'text-muted'
                        }`}
                      />
                    </div>

                    <div
                      className={`font-stat mt-5 text-5xl leading-none tracking-wide ${
                        isFirst ? 'text-[#FFD34D]' : 'text-white'
                      }`}
                    >
                      {tier.formatted}
                    </div>

                    <div className="mt-3 text-sm font-medium text-zinc-300">{tier.title}</div>
                    <div className="mt-1 text-[11px] font-medium tracking-[0.12em] text-muted-dim uppercase">
                      {tier.badge}
                    </div>
                  </div>

                  <div className="mt-6 border-t border-white/[0.07] pt-4 text-xs leading-relaxed text-muted">
                    {isFirst
                      ? 'Champion crown plus direct UPI or bank payout.'
                      : 'Verified UPI or bank payout after the finals.'}
                  </div>
                </Card>
              </ScrollReveal>
            );
          })}
        </div>
      </div>
    </section>
  );
}
