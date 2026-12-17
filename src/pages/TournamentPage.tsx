import {
  CalendarClock,
  CheckCircle2,
  Crosshair,
  GitBranch,
  ShieldCheck,
  Users,
  Zap,
} from 'lucide-react';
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
import {
  formatDeadlineDisplay,
  formatDeadlineShort,
  formatDeadlineTime,
  formatMatchDay,
  formatMatchDayShort,
  formatMatchTimings,
  useEventSettings,
} from '../lib/eventSettings';

export function TournamentPage() {
  const { tournament, schedule } = EVENT_CONFIG;
  const eventSettings = useEventSettings();

  const registrationCloseDisplay = formatDeadlineDisplay(eventSettings.deadline);
  const matchDayDisplay = formatMatchDay(eventSettings.tournamentStartAt);
  const matchTimingsDisplay = formatMatchTimings(eventSettings.matchTimings);

  return (
    <PageTransition>
      <PageMeta
        title="Tournament Format & Schedule"
        description={`Normal Clash Squad (4 vs 4; ${tournament.matchFormat.summary}) match format, schedule, eligibility criteria, and 4+1 roster checklist for RAGNAROK – THE LAST STAND.`}
        path="/tournament"
      />
      <PageHero
        image={EVENT_CONFIG.assets.relicAltar}
        imageAlt="RAGNAROK Relic Altar"
        overlayOpacity={0.82}
        badges={
          <>
            <Badge variant="neutral">
              {tournament.game} · {tournament.mode}
            </Badge>
            <Badge variant="live">Registration open</Badge>
          </>
        }
        title="Tournament"
        highlight="format"
        description={
          <>
            {tournament.tagline} Everything your squad needs to prepare before registration closes
            on{' '}
            <span className="font-semibold text-zinc-200">
              {registrationCloseDisplay}
            </span>
            .
          </>
        }
        actions={
          <>
            <NeonButton to="/register" variant="primary" size="md">
              <Zap className="h-4 w-4 fill-[#0A0A0A]" />
              Register squad · {tournament.entryFeeDisplay}
            </NeonButton>
            <NeonButton to="/rules" variant="secondary" size="md">
              View official rules
            </NeonButton>
          </>
        }
      />

      {/* Game Mode & Bracket Format */}
      <section className="relative z-20 py-16 sm:py-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="grid gap-6 lg:grid-cols-2">
            {/* Clash Squad 4v4 Explanation */}
            <ScrollReveal>
              <Card glow="orange" className="h-full space-y-5">
                <div className="flex items-center justify-between">
                  <Badge variant="orange">GAME MODE</Badge>
                  <Crosshair className="h-5 w-5 text-[#FFBA00]" />
                </div>

                <h2 className="font-heading text-2xl font-semibold tracking-tight text-white sm:text-3xl">
                  {tournament.gameModeDetails.title}
                </h2>

                <p className="text-sm leading-relaxed text-zinc-400">
                  {tournament.gameModeDetails.overview}
                </p>

                <ul className="space-y-2.5 border-t border-white/[0.07] pt-4 text-sm text-zinc-300">
                  {tournament.gameModeDetails.highlights.map((item, idx) => (
                    <li key={idx} className="flex items-start gap-2.5">
                      <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#FFBA00]" />
                      <span className={item.includes('[PLACEHOLDER') ? 'text-amber-200/80' : ''}>
                        {item}
                      </span>
                    </li>
                  ))}
                </ul>
              </Card>
            </ScrollReveal>

            {/* Match Format Card */}
            <ScrollReveal delay={0.08}>
              <Card glow="yellow" className="h-full space-y-5">
                <div className="flex items-center justify-between">
                  <Badge variant="yellow">{tournament.formatDetails.badge}</Badge>
                  <GitBranch className="h-5 w-5 text-[#FFD34D]" />
                </div>

                <h2 className="font-heading text-2xl font-semibold tracking-tight text-white sm:text-3xl">
                  {tournament.formatDetails.title}
                </h2>

                <p className="text-sm leading-relaxed text-zinc-300">
                  {tournament.formatDetails.overview}
                </p>

                <div className="grid gap-2.5 border-t border-white/[0.07] pt-4 sm:grid-cols-2">
                  {tournament.formatDetails.specs.map((sp) => (
                    <div
                      key={sp.label}
                      className="rounded-lg border border-white/[0.07] bg-white/[0.02] px-3.5 py-2.5"
                    >
                      <div className="text-[11px] font-semibold tracking-[0.12em] text-zinc-400">
                        {sp.label}
                      </div>
                      <div className="mt-0.5 text-xs font-medium text-zinc-100">{sp.value}</div>
                    </div>
                  ))}
                </div>
              </Card>
            </ScrollReveal>
          </div>
        </div>
      </section>

      {/* Schedule Timeline */}
      <section className="relative z-20 border-y border-white/[0.07] bg-[#0A0A0A]/70 py-16 sm:py-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <ScrollReveal>
            <SectionHeading
              eyebrow="Tournament timeline"
              title="Match"
              highlight="schedule"
              subtitle={`Match date: ${matchDayDisplay} · Timings: ${matchTimingsDisplay}`}
              icon={<CalendarClock className="h-3.5 w-3.5" />}
            />
          </ScrollReveal>

          <div className="mt-10 grid gap-4 md:grid-cols-2">
            {schedule.map((slot, idx) => {
              const slotDateLabel =
                slot.status === 'open'
                  ? formatDeadlineShort(eventSettings.deadline).toUpperCase()
                  : slot.followMatchDay && eventSettings.tournamentStartAt
                    ? formatMatchDayShort(eventSettings.tournamentStartAt)
                    : slot.dateLabel;
              const slotTimeLabel =
                slot.status === 'open'
                  ? `Closes ${formatDeadlineTime(eventSettings.deadline)}`
                  : slot.followMatchTimings && eventSettings.matchTimings
                    ? eventSettings.matchTimings
                    : slot.timeLabel;
              const dateIsSet =
                slot.status === 'open' ||
                Boolean(eventSettings.tournamentStartAt) ||
                !/placeholder|to be announced/i.test(slotDateLabel);

              return (
                <ScrollReveal key={slot.phase} delay={idx * 0.06}>
                  <Card glow={slot.status === 'open' ? 'orange' : 'none'} className="h-full">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-heading text-lg font-semibold tracking-tight text-white">
                        {slot.phase}
                      </span>
                      <Badge variant={slot.status === 'open' ? 'live' : 'neutral'}>
                        {slot.status === 'open' ? 'Open now' : dateIsSet ? 'Scheduled' : 'TBA'}
                      </Badge>
                    </div>

                    <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs font-medium">
                      <span className="text-zinc-300">{slotDateLabel}</span>
                      <span className="text-muted">{slotTimeLabel}</span>
                    </div>

                    <p className="mt-2.5 text-sm leading-relaxed text-zinc-400">{slot.details}</p>
                  </Card>
                </ScrollReveal>
              );
            })}
          </div>
        </div>
      </section>

      {/* Eligibility & What Each Squad Needs */}
      <section className="relative z-20 py-16 sm:py-24">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="grid gap-10 lg:grid-cols-12">
            {/* Eligibility */}
            <div className="lg:col-span-6">
              <ScrollReveal>
                <SectionHeading
                  eyebrow="Requirements"
                  title="Player"
                  highlight="eligibility"
                  icon={<ShieldCheck className="h-3.5 w-3.5" />}
                />
              </ScrollReveal>

              <div className="mt-6 space-y-3.5">
                {tournament.eligibility.map((item, idx) => (
                  <ScrollReveal key={item.label} delay={idx * 0.05}>
                    <Card className="p-4 sm:p-5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold tracking-[0.12em] text-muted uppercase">
                          {item.label}
                        </span>
                        {item.isPlaceholder && <Badge variant="neutral">Placeholder</Badge>}
                      </div>
                      <p className="mt-1.5 text-sm text-zinc-300">{item.value}</p>
                    </Card>
                  </ScrollReveal>
                ))}
              </div>
            </div>

            {/* What Each Squad Needs */}
            <div className="lg:col-span-6">
              <ScrollReveal>
                <SectionHeading
                  eyebrow="Roster checklist"
                  title="What each"
                  highlight="squad needs"
                  subtitle={`Squad roster: ${tournament.squadSize.starters} starters + ${tournament.squadSize.substitutesMax} optional substitute.`}
                  icon={<Users className="h-3.5 w-3.5" />}
                />
              </ScrollReveal>

              <div className="mt-6 space-y-3.5">
                {tournament.squadChecklist.map((check, idx) => (
                  <ScrollReveal key={check.title} delay={idx * 0.05}>
                    <Card className="flex items-start gap-3.5 p-4 sm:p-5">
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#FFBA00]" />
                      <div>
                        <div className="font-heading text-sm font-semibold text-white">
                          {check.title}
                        </div>
                        <p className="mt-1 text-sm leading-relaxed text-zinc-400">
                          {check.detail.replace('{deadline}', registrationCloseDisplay)}
                        </p>
                      </div>
                    </Card>
                  </ScrollReveal>
                ))}
              </div>
            </div>
          </div>

          <ScrollReveal delay={0.15}>
            <Card glow="orange" className="mt-12 flex flex-col items-start justify-between gap-5 sm:flex-row sm:items-center sm:p-8">
              <div>
                <div className="text-[11px] font-semibold tracking-[0.16em] text-muted uppercase">
                  Squad ready?
                </div>
                <div className="font-heading mt-1.5 text-xl font-semibold tracking-tight text-white sm:text-2xl">
                  Lock your {tournament.entryFeeDisplay} slot before{' '}
                  {registrationCloseDisplay}
                </div>
              </div>
              <NeonButton to="/register" variant="primary" size="lg" className="w-full sm:w-auto">
                <Zap className="h-4 w-4 fill-[#0A0A0A]" />
                Register now
              </NeonButton>
            </Card>
          </ScrollReveal>
        </div>
      </section>
    </PageTransition>
  );
}
