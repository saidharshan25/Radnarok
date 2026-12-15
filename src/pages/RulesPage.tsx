import { Clock, Crosshair, Mail, Phone, ScrollText, ShieldCheck, Zap } from 'lucide-react';
import { PageHero } from '../components/layout/PageHero';
import { PageTransition } from '../components/layout/PageTransition';
import { PageMeta } from '../components/seo/PageMeta';
import {
  Badge,
  Card,
  NeonButton,
  ScrollReveal,
  SectionHeading,
} from '../components/ui';
import { EVENT_CONFIG } from '../config/event';

export function RulesPage() {
  const { matchFormat } = EVENT_CONFIG.tournament;

  return (
    <PageTransition>
      <PageMeta
        title="Official Rules & Match Format"
        description="Official tournament rules and Normal Clash Squad 4 vs 4 match format (15 rounds, first to 8 wins) for RAGNAROK – THE LAST STAND."
        path="/rules"
      />

      <PageHero
        image={EVENT_CONFIG.assets.runeArena}
        imageAlt="RAGNAROK Rune Arena"
        overlayOpacity={0.84}
        badges={
          <>
            <Badge variant="yellow">Official rules</Badge>
            <Badge variant="neutral">
              {matchFormat.mode} · {matchFormat.teamSize}
            </Badge>
          </>
        }
        title="Rules &"
        highlight="regulations"
        description={
          <>
            Every squad competing in{' '}
            <span className="font-medium text-zinc-200">{EVENT_CONFIG.tournament.fullTitle}</span>{' '}
            must follow the match format and fair-play rules below.
          </>
        }
        meta={
          <div className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-white/[0.03] px-3.5 py-2 text-xs font-medium text-zinc-400">
            <Clock className="h-3.5 w-3.5 text-muted" />
            <span>Last updated: {EVENT_CONFIG.rulesLastUpdated}</span>
          </div>
        }
      />

      {/* Match Format & Important Rules */}
      <section className="relative z-20 py-16 sm:py-24">
        <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
          {/* Match Format Block */}
          <ScrollReveal>
            <Card glow="yellow" className="mb-12 p-5 sm:p-7">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.07] pb-4">
                <div className="flex items-center gap-2.5">
                  <Crosshair className="h-4 w-4 text-[#FFD34D]" />
                  <h2 className="font-heading text-xl font-semibold tracking-tight text-white sm:text-2xl">
                    Match format
                  </h2>
                </div>
                <Badge variant="yellow">Official format</Badge>
              </div>

              <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-lg border border-white/[0.07] bg-white/[0.02] px-4 py-3">
                  <div className="text-[11px] font-semibold tracking-[0.12em] text-zinc-400 uppercase">
                    Mode
                  </div>
                  <div className="mt-1 text-sm font-semibold text-white">{matchFormat.mode}</div>
                </div>
                <div className="rounded-lg border border-white/[0.07] bg-white/[0.02] px-4 py-3">
                  <div className="text-[11px] font-semibold tracking-[0.12em] text-zinc-400 uppercase">
                    Team
                  </div>
                  <div className="mt-1 text-sm font-semibold text-white">
                    {matchFormat.teamSize}
                  </div>
                </div>
                <div className="rounded-lg border border-white/[0.07] bg-white/[0.02] px-4 py-3">
                  <div className="text-[11px] font-semibold tracking-[0.12em] text-zinc-400 uppercase">
                    Total rounds
                  </div>
                  <div className="mt-1 text-sm font-semibold text-white">
                    {matchFormat.totalRounds}
                  </div>
                </div>
                <div className="rounded-lg border border-white/[0.07] bg-white/[0.02] px-4 py-3">
                  <div className="text-[11px] font-semibold tracking-[0.12em] text-zinc-400 uppercase">
                    Winning target
                  </div>
                  <div className="mt-1 text-sm font-semibold text-[#FFD34D]">
                    {matchFormat.winningTarget} rounds
                  </div>
                  <div className="mt-0.5 text-xs text-zinc-400">
                    First team to win {matchFormat.winningTarget} rounds wins the match.
                  </div>
                </div>
              </div>
            </Card>
          </ScrollReveal>

          <ScrollReveal>
            <SectionHeading
              eyebrow="12 rules"
              title="Important"
              highlight="rules"
              subtitle="Read every rule carefully before registering or joining a custom room."
              icon={<ScrollText className="h-3.5 w-3.5" />}
            />
          </ScrollReveal>

          <ScrollReveal delay={0.05}>
            <Card className="mt-8 p-5 sm:p-8">
              <ol className="divide-y divide-white/[0.07]">
                {EVENT_CONFIG.rules.map((rule, idx) => (
                  <li key={idx} className="flex items-start gap-4 py-3.5 first:pt-0 last:pb-0">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/[0.03] font-mono text-xs font-semibold text-[#FFBA00]">
                      {idx + 1}.
                    </span>
                    <span className="pt-0.5 text-sm leading-relaxed text-zinc-200 sm:text-base">
                      {rule}
                    </span>
                  </li>
                ))}
              </ol>

              <div className="mt-6 flex flex-col justify-between gap-3 border-t border-white/[0.08] pt-5 sm:flex-row sm:items-center">
                <div className="flex items-center gap-2.5 text-sm text-zinc-300">
                  <ShieldCheck className="h-4 w-4 shrink-0 text-[#FFD34D]" />
                  <span>{EVENT_CONFIG.rulesMeta.closingNote}</span>
                </div>
                <span className="font-heading text-sm font-semibold tracking-wide text-[#FFD34D]">
                  {EVENT_CONFIG.rulesMeta.signOff}
                </span>
              </div>
            </Card>
          </ScrollReveal>

          <ScrollReveal delay={0.1}>
            <Card className="mt-10 flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
              <div>
                <div className="text-[11px] font-semibold tracking-[0.16em] text-muted uppercase">
                  Ready to compete?
                </div>
                <p className="mt-1 text-sm text-zinc-300">
                  Proceed to squad registration and lock your slot for{' '}
                  {EVENT_CONFIG.tournament.entryFeeDisplay}.
                </p>
              </div>
              <NeonButton to="/register" variant="primary" size="md" className="w-full sm:w-auto">
                <Zap className="h-4 w-4 fill-[#0A0A0A]" />
                Register squad
              </NeonButton>
            </Card>
          </ScrollReveal>

          <ScrollReveal delay={0.14}>
            <Card className="mt-4 flex flex-col justify-between gap-5 sm:flex-row sm:items-center">
              <div>
                <div className="text-[11px] font-semibold tracking-[0.16em] text-muted uppercase">
                  Referee &amp; support desk
                </div>
                <h3 className="font-heading mt-1.5 text-xl font-semibold text-white">
                  Questions or disputes?
                </h3>
                <p className="mt-1 text-sm text-zinc-400">
                  Reach the Velom Visuals tournament team for rule clarifications or match
                  disputes.
                </p>
              </div>

              <div className="flex flex-col gap-2.5 text-sm sm:items-end">
                <a
                  href={EVENT_CONFIG.contact.phoneHref}
                  className="inline-flex min-h-[44px] items-center gap-2 font-medium text-white transition-colors hover:text-[#FFD34D]"
                >
                  <Phone className="h-4 w-4 text-muted" />
                  {EVENT_CONFIG.contact.phoneDisplay}
                </a>
                <a
                  href={EVENT_CONFIG.contact.primaryEmailHref}
                  className="inline-flex min-h-[44px] items-center gap-2 font-medium text-zinc-300 transition-colors hover:text-white"
                >
                  <Mail className="h-4 w-4 text-muted" />
                  {EVENT_CONFIG.contact.primaryEmail}
                </a>
              </div>
            </Card>
          </ScrollReveal>
        </div>
      </section>
    </PageTransition>
  );
}
