import { Flame, Shield, Sparkles, Trophy, Zap } from 'lucide-react';
import { PageTransition } from '../components/layout/PageTransition';
import { PageMeta } from '../components/seo/PageMeta';
import { Badge, Card, Countdown, NeonButton, SectionHeading } from '../components/ui';
import { EVENT_CONFIG, REGISTRATION_DEADLINE } from '../config/event';

const SWATCHES = [
  { name: 'Void base', hex: '#08090C', className: 'bg-[#08090C] border border-white/15' },
  { name: 'Obsidian card', hex: '#0F1116', className: 'bg-[#0F1116] border border-white/15' },
  { name: 'Ember', hex: '#FF5A1F', className: 'bg-[#FF5A1F]' },
  { name: 'Volt', hex: '#FFE600', className: 'bg-[#FFE600]' },
  { name: 'Frost', hex: '#1AD1FF', className: 'bg-[#1AD1FF]' },
];

export function StyleguidePage() {
  return (
    <PageTransition>
      <PageMeta
        title="Design System Styleguide"
        description="Internal design system tokens and component reference."
        path="/styleguide"
        noIndex
      />
      <div className="relative min-h-screen pb-28 pt-24 sm:pt-28">
        <div className="relative z-20 mx-auto max-w-6xl space-y-16 px-4 sm:px-6 lg:px-8">
          {/* Header */}
          <section className="space-y-5 border-b border-white/[0.07] pb-10">
            <Badge variant="neutral">Design system · reference</Badge>

            <div>
              <h1 className="font-display text-6xl leading-[0.9] tracking-[0.02em] text-white sm:text-8xl">
                RAGNAROK
              </h1>
              <div className="mt-2 text-sm font-medium tracking-[0.18em] text-muted uppercase sm:text-base">
                {EVENT_CONFIG.tournament.subtitle} · {EVENT_CONFIG.brand.presenterShort}
              </div>
            </div>

            <p className="max-w-2xl text-sm leading-relaxed text-zinc-400 sm:text-base">
              Reference for the current design tokens: dark editorial surfaces, ember and volt
              accents, Space Grotesk headings, Inter body copy, and restrained shadows.
            </p>
          </section>

          {/* 1. Colors & Surfaces */}
          <section className="space-y-6">
            <SectionHeading
              eyebrow="01 · Palette & surfaces"
              title="Colours &"
              highlight="surfaces"
              subtitle="A near-black void base with ember orange as the single primary accent and volt yellow reserved for rewards and key figures."
              icon={<Sparkles className="h-3.5 w-3.5" />}
            />

            <div className="grid grid-cols-2 gap-4 sm:grid-cols-5">
              {SWATCHES.map((swatch) => (
                <div key={swatch.name} className="rounded-xl border border-white/[0.07] bg-[#0F1116] p-3">
                  <div className={`h-16 w-full rounded-lg ${swatch.className}`} />
                  <div className="mt-3 text-[11px] font-medium tracking-[0.08em] text-white uppercase">
                    {swatch.name}
                  </div>
                  <div className="font-mono text-xs text-muted">{swatch.hex}</div>
                </div>
              ))}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="glow-orange rounded-2xl border border-[#FF5A1F]/30 bg-[#0F1116] p-6">
                <div className="text-[11px] font-medium tracking-[0.12em] text-[#FF8A5C] uppercase">
                  Featured surface
                </div>
                <p className="mt-1.5 text-sm leading-relaxed text-zinc-400">
                  Ember border plus a soft ambient shadow. Used for the primary CTA card or
                  featured bracket, never for every panel.
                </p>
              </div>
              <div className="glow-yellow rounded-2xl border border-[#FFE600]/25 bg-[#0F1116] p-6">
                <div className="text-[11px] font-medium tracking-[0.12em] text-[#FFE600] uppercase">
                  Champion surface
                </div>
                <p className="mt-1.5 text-sm leading-relaxed text-zinc-400">
                  Volt accent for the #1 prize tier, winner states and key figures. Kept sparse to
                  preserve impact.
                </p>
              </div>
            </div>
          </section>

          {/* 2. Typography */}
          <section className="space-y-6">
            <SectionHeading
              eyebrow="02 · Typography"
              title="Display &"
              highlight="body"
              icon={<Flame className="h-3.5 w-3.5" />}
            />

            <Card className="space-y-6">
              <div>
                <div className="text-[11px] font-medium tracking-[0.14em] text-muted uppercase">
                  Display · Anton
                </div>
                <div className="font-display mt-2 text-5xl tracking-[0.02em] text-white sm:text-6xl">
                  THE LAST STAND
                </div>
              </div>

              <div className="grid gap-6 border-t border-white/[0.07] pt-5 sm:grid-cols-2">
                <div>
                  <div className="text-[11px] font-medium tracking-[0.14em] text-muted uppercase">
                    Headings · Space Grotesk
                  </div>
                  <p className="font-heading mt-1.5 text-2xl font-semibold tracking-tight text-white">
                    Clash Squad 4v4 · ₹8,000 prize pool
                  </p>
                </div>
                <div>
                  <div className="text-[11px] font-medium tracking-[0.14em] text-muted uppercase">
                    Body · Inter
                  </div>
                  <p className="mt-1.5 text-base leading-relaxed text-zinc-400">
                    Mobile-first tactical readability for Instagram and WhatsApp squad captains.
                  </p>
                </div>
              </div>
            </Card>
          </section>

          {/* 3. Buttons */}
          <section className="space-y-6">
            <SectionHeading
              eyebrow="03 · Actions"
              title="Button"
              highlight="variants"
              icon={<Zap className="h-3.5 w-3.5" />}
            />

            <Card className="space-y-6">
              <div className="flex flex-wrap items-center gap-4">
                <NeonButton variant="primary" size="lg">
                  <Zap className="h-4 w-4 fill-[#08090C]" />
                  Primary large
                </NeonButton>
                <NeonButton variant="primary" size="md">
                  Primary medium
                </NeonButton>
                <NeonButton variant="primary" size="sm">
                  Primary small
                </NeonButton>
              </div>

              <div className="flex flex-wrap items-center gap-4 border-t border-white/[0.07] pt-5">
                <NeonButton variant="secondary" size="lg">
                  Secondary large
                </NeonButton>
                <NeonButton variant="secondary" size="md">
                  Secondary medium
                </NeonButton>
                <NeonButton variant="secondary" size="sm" disabled>
                  Disabled
                </NeonButton>
              </div>
            </Card>
          </section>

          {/* 4. Badges & Cards */}
          <section className="space-y-6">
            <SectionHeading
              eyebrow="04 · Containers & status"
              title="Cards &"
              highlight="badges"
              icon={<Trophy className="h-3.5 w-3.5" />}
            />

            <div className="flex flex-wrap gap-3">
              <Badge variant="live">Slots open</Badge>
              <Badge variant="orange">Entry ₹149</Badge>
              <Badge variant="yellow">1st · ₹5,000</Badge>
              <Badge variant="frost">3rd · ₹1,000</Badge>
              <Badge variant="neutral">Placeholder</Badge>
            </div>

            <div className="grid gap-4 md:grid-cols-3">
              <Card glow="yellow">
                <Badge variant="yellow">1st place</Badge>
                <div className="font-stat mt-4 text-4xl text-[#FFE600]">₹5,000</div>
                <p className="mt-2 text-xs text-muted">Card with glow=&quot;yellow&quot;</p>
              </Card>

              <Card glow="orange">
                <Badge variant="orange">2nd place</Badge>
                <div className="font-stat mt-4 text-4xl text-[#FF8A5C]">₹2,000</div>
                <p className="mt-2 text-xs text-muted">Card with glow=&quot;orange&quot;</p>
              </Card>

              <Card>
                <Badge variant="frost">3rd place</Badge>
                <div className="font-stat mt-4 text-4xl text-white">₹1,000</div>
                <p className="mt-2 text-xs text-muted">Default card</p>
              </Card>
            </div>
          </section>

          {/* 5. Countdown & StickyRegisterButton */}
          <section className="space-y-6">
            <SectionHeading
              eyebrow="05 · Deadline & mobile conversion"
              title="Countdown &"
              highlight="sticky CTA"
              icon={<Shield className="h-3.5 w-3.5" />}
            />

            <div className="grid gap-4 lg:grid-cols-2">
              <Card className="space-y-4">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-medium tracking-[0.12em] text-muted uppercase">
                    Countdown to deadline
                  </span>
                  <Badge variant="neutral">IST</Badge>
                </div>
                <p className="text-xs text-muted">
                  Target: <code className="text-zinc-300">{REGISTRATION_DEADLINE}</code> (
                  {EVENT_CONFIG.tournament.registrationCloseDisplay})
                </p>
                <Countdown />
              </Card>

              <Card className="flex flex-col justify-between space-y-4">
                <div>
                  <div className="text-[11px] font-medium tracking-[0.12em] text-muted uppercase">
                    Mobile sticky bar
                  </div>
                  <p className="mt-2 text-sm leading-relaxed text-zinc-400">
                    Fixed to the bottom edge below{' '}
                    <code className="text-zinc-300">640px</code> and automatically hidden once
                    registration closes. Resize to mobile to see the live version.
                  </p>
                </div>

                <div className="rounded-xl border border-white/10 bg-[#08090C] p-3">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <div className="text-[11px] font-medium text-white">
                        {EVENT_CONFIG.tournament.prizePoolDisplay} prize pool
                      </div>
                      <div className="text-xs text-muted">
                        Entry {EVENT_CONFIG.tournament.entryFeeDisplay}/squad · Closes 18 Dec
                      </div>
                    </div>
                    <NeonButton size="sm" variant="primary">
                      <Zap className="h-3.5 w-3.5 fill-[#08090C]" />
                      Register
                    </NeonButton>
                  </div>
                </div>
              </Card>
            </div>
          </section>
        </div>
      </div>
    </PageTransition>
  );
}
