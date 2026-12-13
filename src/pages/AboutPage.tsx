import {
  ExternalLink,
  Flame,
  Globe,
  Instagram,
  Layers,
  Mail,
  MessageCircle,
  Phone,
  Youtube,
} from 'lucide-react';
import { PageHero } from '../components/layout/PageHero';
import { PageTransition } from '../components/layout/PageTransition';
import { PageMeta } from '../components/seo/PageMeta';
import { Badge, Card, NeonButton, ScrollReveal, SectionHeading } from '../components/ui';
import { EVENT_CONFIG } from '../config/event';

export function AboutPage() {
  const { aboutPage, contact, links, brand, tournament } = EVENT_CONFIG;

  return (
    <PageTransition>
      <PageMeta
        title="About Velom Visuals"
        description="The story behind RAGNAROK – THE LAST STAND and esports production collective Velom Visuals."
        path="/about"
      />

      <PageHero
        image={EVENT_CONFIG.assets.fortressGate}
        imageAlt="Velom Visuals Presents RAGNAROK"
        overlayOpacity={0.84}
        accent="orange"
        badges={<Badge variant="orange">{brand.presenterShort}</Badge>}
        title="About"
        highlight="the studio"
        description={
          <>
            The creators behind{' '}
            <span className="font-medium text-zinc-200">{tournament.fullTitle}</span> — an esports
            production collective built for grassroots competitive gaming.
          </>
        }
      />

      {/* Ragnarok Story Section */}
      <section className="relative z-20 py-16 sm:py-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <ScrollReveal>
            <Card className="p-6 sm:p-10">
              <SectionHeading
                eyebrow={aboutPage.ragnarokStoryEyebrow}
                title="The"
                highlight="RAGNAROK story"
                icon={<Flame className="h-3.5 w-3.5" />}
              />

              <div className="mt-6 space-y-4 text-sm leading-relaxed text-zinc-400 sm:text-base">
                {aboutPage.ragnarokStoryParagraphs.map((para, idx) => (
                  <p key={idx}>{para}</p>
                ))}
              </div>
            </Card>
          </ScrollReveal>
        </div>
      </section>

      {/* Velom Visuals Branding & Services */}
      <section className="relative z-20 border-y border-white/[0.07] bg-[#0B0D12]/70 py-16 sm:py-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <ScrollReveal>
            <SectionHeading
              eyebrow={aboutPage.velomEyebrow}
              title="Velom"
              highlight="Visuals"
              subtitle={aboutPage.velomSummary}
              icon={<Layers className="h-3.5 w-3.5" />}
            />
          </ScrollReveal>

          <div className="mt-10 grid gap-4 md:grid-cols-3">
            {aboutPage.services.map((service, idx) => (
              <ScrollReveal key={service.title} delay={idx * 0.08}>
                <Card className="flex h-full flex-col justify-between">
                  <div>
                    <Badge variant="neutral">{service.tag}</Badge>
                    <h3 className="font-heading mt-4 text-lg font-semibold text-white">
                      {service.title}
                    </h3>
                    <p className="mt-2 text-sm leading-relaxed text-zinc-400">
                      {service.description}
                    </p>
                  </div>
                  <div className="mt-6 h-px w-12 bg-[#FF5A1F]" />
                </Card>
              </ScrollReveal>
            ))}
          </div>
        </div>
      </section>

      {/* Contact Card & Social Links */}
      <section className="relative z-20 py-16 sm:py-24">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="grid gap-4 lg:grid-cols-12">
            {/* Contact Card */}
            <div className="lg:col-span-6">
              <ScrollReveal>
                <Card className="h-full space-y-5 p-6 sm:p-8">
                  <Badge variant="orange">Direct support</Badge>
                  <h2 className="font-heading text-2xl font-semibold tracking-tight text-white sm:text-3xl">
                    Contact the tournament desk
                  </h2>
                  <p className="text-sm leading-relaxed text-zinc-400">
                    Questions about squad rosters, sponsorships or UPI payment verification? Reach
                    out to the Velom Visuals team.
                  </p>

                  <div className="space-y-3.5 border-t border-white/[0.07] pt-5 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <a
                        href={contact.phoneHref}
                        className="flex min-h-[44px] items-center gap-3 text-zinc-300 transition-colors hover:text-white"
                      >
                        <Phone className="h-4 w-4 shrink-0 text-muted" />
                        <span>{contact.phoneDisplay}</span>
                      </a>
                      <a
                        href={contact.whatsappDirectUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-emerald-400/25 bg-emerald-400/10 px-2.5 py-1.5 text-xs font-medium text-emerald-300 transition-colors hover:bg-emerald-400/15"
                      >
                        <MessageCircle className="h-3.5 w-3.5" />
                        WhatsApp
                      </a>
                    </div>

                    <a
                      href={contact.primaryEmailHref}
                      className="flex min-h-[44px] items-center gap-3 text-zinc-300 transition-colors hover:text-white"
                    >
                      <Mail className="h-4 w-4 shrink-0 text-muted" />
                      <span className="break-all">{contact.primaryEmail}</span>
                    </a>

                    <a
                      href={contact.secondaryEmailHref}
                      className="flex min-h-[44px] items-center gap-3 text-zinc-400 transition-colors hover:text-white"
                    >
                      <Mail className="h-4 w-4 shrink-0 text-muted" />
                      <span className="break-all">
                        {contact.secondaryEmail}{' '}
                        <span className="text-xs text-muted-dim">(Secondary)</span>
                      </span>
                    </a>

                    <a
                      href={contact.websiteUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex min-h-[44px] items-center gap-3 text-zinc-300 transition-colors hover:text-white"
                    >
                      <Globe className="h-4 w-4 shrink-0 text-muted" />
                      <span>{contact.websiteUrl}</span>
                      <ExternalLink className="h-3.5 w-3.5 text-muted-dim" />
                    </a>
                  </div>
                </Card>
              </ScrollReveal>
            </div>

            {/* Social Links */}
            <div className="lg:col-span-6">
              <ScrollReveal delay={0.08}>
                <Card className="flex h-full flex-col justify-between p-6 sm:p-8">
                  <div>
                    <Badge variant="yellow">Community &amp; channels</Badge>
                    <h2 className="font-heading mt-4 text-2xl font-semibold tracking-tight text-white sm:text-3xl">
                      Follow Velom Visuals
                    </h2>
                    <p className="mt-2 text-sm leading-relaxed text-zinc-400">
                      Follow announcements, live broadcasts and captain room codes across our
                      official channels.
                    </p>

                    <div className="mt-6 grid gap-2.5 sm:grid-cols-2">
                      <NeonButton
                        href={links.whatsappUrl}
                        target="_blank"
                        rel="noreferrer"
                        variant="primary"
                        size="md"
                      >
                        <MessageCircle className="h-4 w-4" />
                        WhatsApp
                        <ExternalLink className="h-3 w-3" />
                      </NeonButton>

                      <NeonButton
                        href={links.discordUrl}
                        target="_blank"
                        rel="noreferrer"
                        variant="secondary"
                        size="md"
                      >
                        Discord
                        <ExternalLink className="h-3 w-3" />
                      </NeonButton>

                      <NeonButton
                        href={links.youtubeUrl}
                        target="_blank"
                        rel="noreferrer"
                        variant="secondary"
                        size="md"
                      >
                        <Youtube className="h-4 w-4" />
                        YouTube
                        <ExternalLink className="h-3 w-3" />
                      </NeonButton>

                      <NeonButton
                        href={links.instagramUrl}
                        target="_blank"
                        rel="noreferrer"
                        variant="secondary"
                        size="md"
                      >
                        <Instagram className="h-4 w-4" />
                        Instagram
                        <ExternalLink className="h-3 w-3" />
                      </NeonButton>
                    </div>
                  </div>

                  <div className="mt-6 border-t border-white/[0.07] pt-4 text-xs text-muted-dim">
                    Update all social &amp; contact URLs in{' '}
                    <code className="text-zinc-400">src/config/event.ts</code>.
                  </div>
                </Card>
              </ScrollReveal>
            </div>
          </div>
        </div>
      </section>
    </PageTransition>
  );
}
