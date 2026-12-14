import { ArrowUpRight, Globe, Mail, MessageCircle, Phone } from 'lucide-react';
import { PageHero } from '../components/layout/PageHero';
import { PageTransition } from '../components/layout/PageTransition';
import { PageMeta } from '../components/seo/PageMeta';
import { Badge, Card, NeonButton, SectionHeading } from '../components/ui';
import { EVENT_CONFIG } from '../config/event';

export function ContactPage() {
  return (
    <PageTransition>
      <PageMeta
        title="Contact Us"
        description="Official support phone, WhatsApp, email addresses, and website for RAGNAROK – THE LAST STAND by Velom Visuals."
        path="/contact"
      />

      <PageHero
        image={EVENT_CONFIG.assets.runeArena}
        imageAlt="Contact Velom Visuals"
        overlayOpacity={0.86}
        badges={<Badge variant="neutral">Organizer desk</Badge>}
        title="Contact"
        highlight="support"
        description="Reach the Velom Visuals tournament desk for squad verification, payment checks, rule clarifications, or sponsor inquiries."
      />

      <section className="relative z-20 py-16 sm:py-24">
        <div className="mx-auto max-w-5xl space-y-8 px-4 sm:px-6 lg:px-8">
          <SectionHeading
            eyebrow="Direct channels"
            title="Get in"
            highlight="touch"
            subtitle="Fastest response for tournament support is via WhatsApp or primary email."
          />

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Card className="space-y-3 p-6">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#FFBA00]/15 text-[#FFBA00]">
                <Phone className="h-5 w-5" />
              </div>
              <div className="text-[11px] font-semibold tracking-[0.12em] text-muted uppercase">
                Phone Support
              </div>
              <a
                href={EVENT_CONFIG.contact.phoneHref}
                className="block font-heading text-lg font-semibold text-white transition-colors hover:text-[#FFD34D]"
              >
                {EVENT_CONFIG.contact.phoneDisplay}
              </a>
              <p className="text-xs text-muted">Direct organizer support line (IST).</p>
            </Card>

            <Card glow="orange" className="space-y-3 p-6">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-300">
                <MessageCircle className="h-5 w-5" />
              </div>
              <div className="text-[11px] font-semibold tracking-[0.12em] text-muted uppercase">
                WhatsApp Support
              </div>
              <div className="font-heading text-lg font-semibold text-white">
                {EVENT_CONFIG.contact.phoneDisplay}
              </div>
              <NeonButton
                href={EVENT_CONFIG.contact.whatsappSupportUrl}
                target="_blank"
                rel="noopener noreferrer"
                variant="primary"
                size="sm"
              >
                Chat on WhatsApp
                <ArrowUpRight className="h-3.5 w-3.5" />
              </NeonButton>
            </Card>

            <Card className="space-y-3 p-6">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-white/[0.06] text-zinc-200">
                <Mail className="h-5 w-5" />
              </div>
              <div className="text-[11px] font-semibold tracking-[0.12em] text-muted uppercase">
                Primary Email
              </div>
              <a
                href={EVENT_CONFIG.contact.primaryEmailHref}
                className="block break-all font-heading text-base font-semibold text-white transition-colors hover:text-[#FFD34D]"
              >
                {EVENT_CONFIG.contact.primaryEmail}
              </a>
              <p className="text-xs text-muted">Registration, refunds, privacy &amp; disputes.</p>
            </Card>

            <Card className="space-y-3 p-6">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-white/[0.06] text-zinc-200">
                <Mail className="h-5 w-5" />
              </div>
              <div className="text-[11px] font-semibold tracking-[0.12em] text-muted uppercase">
                Secondary Email
              </div>
              <a
                href={EVENT_CONFIG.contact.secondaryEmailHref}
                className="block break-all font-heading text-base font-semibold text-white transition-colors hover:text-[#FFD34D]"
              >
                {EVENT_CONFIG.contact.secondaryEmail}
              </a>
              <p className="text-xs text-muted">Alternate support inbox.</p>
            </Card>

            <Card className="space-y-3 p-6 sm:col-span-2">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#FFFFFF]/15 text-[#FFFFFF]">
                <Globe className="h-5 w-5" />
              </div>
              <div className="text-[11px] font-semibold tracking-[0.12em] text-muted uppercase">
                Official Studio Website
              </div>
              <a
                href={EVENT_CONFIG.contact.websiteUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 font-heading text-lg font-semibold text-white transition-colors hover:text-[#FFFFFF]"
              >
                {EVENT_CONFIG.contact.websiteDisplay}
                <ArrowUpRight className="h-4 w-4" />
              </a>
              <p className="text-xs text-muted">
                Presented by {EVENT_CONFIG.brand.presenter} · Tournament hub:{' '}
                {EVENT_CONFIG.brand.domain}
              </p>
            </Card>
          </div>
        </div>
      </section>
    </PageTransition>
  );
}
