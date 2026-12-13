import { useState } from 'react';
import { ChevronDown, Clock, FileWarning, Mail, Phone, ScrollText, Zap } from 'lucide-react';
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
  const [openIds, setOpenIds] = useState<string[]>([EVENT_CONFIG.rules[0].id]);

  const toggleSection = (id: string) => {
    setOpenIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const expandAll = () => setOpenIds(EVENT_CONFIG.rules.map((r) => r.id));
  const collapseAll = () => setOpenIds([]);

  return (
    <PageTransition>
      <PageMeta
        title="Official Rules & Refund Policy"
        description="Fair play, anti-cheat, custom room conduct, dispute resolution, refund policy, and payment terms for RAGNAROK – THE LAST STAND."
        path="/rules"
      />

      <PageHero
        image={EVENT_CONFIG.assets.runeArena}
        imageAlt="RAGNAROK Rune Arena"
        overlayOpacity={0.84}
        badges={
          <>
            <Badge variant="yellow">Official codex</Badge>
            <Badge variant="neutral">Draft · to be confirmed</Badge>
          </>
        }
        title="Rules &"
        highlight="regulations"
        description={
          <>
            Every squad competing in{' '}
            <span className="font-medium text-zinc-200">{EVENT_CONFIG.tournament.fullTitle}</span>{' '}
            must follow the fair-play, custom room and payment standards below.
          </>
        }
        meta={
          <div className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-white/[0.03] px-3.5 py-2 text-xs font-medium text-zinc-400">
            <Clock className="h-3.5 w-3.5 text-muted" />
            <span>Last updated: {EVENT_CONFIG.rulesLastUpdated}</span>
          </div>
        }
      />

      {/* Accordion Rulebook */}
      <section className="relative z-20 py-16 sm:py-24">
        <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
          <ScrollReveal>
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
              <SectionHeading
                eyebrow="Eight sections"
                title="Tournament"
                highlight="rulebook"
                subtitle="Review each section carefully. Draft clauses are finalised before kickoff."
                icon={<ScrollText className="h-3.5 w-3.5" />}
              />

              <div className="flex shrink-0 gap-2">
                <button
                  type="button"
                  onClick={expandAll}
                  className="inline-flex min-h-[44px] items-center rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2 text-[11px] font-medium tracking-[0.08em] text-zinc-300 uppercase transition-colors hover:border-white/20 hover:text-white"
                >
                  Expand all
                </button>
                <button
                  type="button"
                  onClick={collapseAll}
                  className="inline-flex min-h-[44px] items-center rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2 text-[11px] font-medium tracking-[0.08em] text-zinc-400 uppercase transition-colors hover:border-white/20 hover:text-white"
                >
                  Collapse all
                </button>
              </div>
            </div>
          </ScrollReveal>

          <div className="mt-8 flex items-start gap-3 rounded-xl border border-[#FFE600]/20 bg-[#FFE600]/[0.06] p-4 text-xs leading-relaxed text-amber-100/90 sm:text-sm">
            <FileWarning className="mt-0.5 h-4 w-4 shrink-0 text-[#FFE600]" />
            <span>
              All rules below are currently marked <strong>Draft – to be confirmed</strong>. Final
              Clash Squad presets, age limits and payout SLAs are confirmed before registration
              locks on{' '}
              <strong>{EVENT_CONFIG.tournament.registrationCloseDisplay}</strong>.
            </span>
          </div>

          <div className="mt-8 space-y-3">
            {EVENT_CONFIG.rules.map((category, idx) => {
              const isOpen = openIds.includes(category.id);
              return (
                <ScrollReveal key={category.id} delay={idx * 0.04}>
                  <div
                    className={`overflow-hidden rounded-xl border bg-[#0F1116] transition-colors ${
                      isOpen ? 'border-white/20' : 'border-white/[0.07] hover:border-white/15'
                    }`}
                  >
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      aria-controls={`rule-panel-${category.id}`}
                      onClick={() => toggleSection(category.id)}
                      className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left sm:px-6 sm:py-5"
                    >
                      <div className="flex items-center gap-3.5">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/[0.03] font-heading text-sm font-semibold text-[#FF5A1F]">
                          {category.rune}
                        </span>
                        <div>
                          <div className="flex flex-wrap items-center gap-2.5">
                            <span className="font-heading text-base font-semibold text-white sm:text-lg">
                              {category.title}
                            </span>
                            <Badge variant="neutral">{category.draftStatus}</Badge>
                          </div>
                          <p className="mt-0.5 text-xs text-muted">{category.summary}</p>
                        </div>
                      </div>

                      <ChevronDown
                        className={`h-4 w-4 shrink-0 text-muted transition-transform duration-200 ${
                          isOpen ? 'rotate-180' : ''
                        }`}
                      />
                    </button>

                    {isOpen && (
                      <div
                        id={`rule-panel-${category.id}`}
                        role="region"
                        aria-label={category.title}
                        className="border-t border-white/[0.07] px-5 pb-6 pt-4 sm:px-6"
                      >
                        <ul className="space-y-3 text-sm leading-relaxed text-zinc-300">
                          {category.items.map((rule, rIdx) => (
                            <li key={rIdx} className="flex items-start gap-2.5">
                              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#FF5A1F]" />
                              <span>{rule}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                </ScrollReveal>
              );
            })}
          </div>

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
                <Zap className="h-4 w-4 fill-[#08090C]" />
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
                  className="inline-flex min-h-[44px] items-center gap-2 font-medium text-white transition-colors hover:text-[#FFE600]"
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
