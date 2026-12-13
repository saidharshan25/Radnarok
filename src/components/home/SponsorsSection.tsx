import { ArrowUpRight, Shield } from 'lucide-react';
import { EVENT_CONFIG } from '../../config/event';
import { ScrollReveal } from '../ui';

export function SponsorsSection() {
  return (
    <section aria-label="Sponsors and partners" className="relative z-20 py-12 sm:py-16">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <ScrollReveal>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <div className="text-[11px] font-semibold tracking-[0.16em] text-muted uppercase">
                Official partners
              </div>
              <p className="mt-1.5 text-sm text-zinc-400">
                Partner slots are available for brands that want to reach India&apos;s competitive
                mobile gaming audience.
              </p>
            </div>
            <a
              href={EVENT_CONFIG.contact.primaryEmailHref}
              className="inline-flex min-h-[44px] items-center gap-1.5 text-xs font-medium text-zinc-400 transition-colors hover:text-white"
            >
              Become a partner
              <ArrowUpRight className="h-3.5 w-3.5" />
            </a>
          </div>

          <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {EVENT_CONFIG.sponsors.map((sponsor) => (
              <div
                key={sponsor.name}
                className="flex min-w-0 items-center gap-3 overflow-hidden rounded-xl border border-white/[0.07] bg-white/[0.02] px-4 py-4 transition-colors hover:border-white/15"
              >
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/[0.08] bg-white/[0.03] text-muted">
                  <Shield className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <div className="truncate text-sm font-medium text-zinc-300">{sponsor.name}</div>
                  <div className="truncate text-[10px] font-medium tracking-[0.12em] text-muted-dim uppercase">
                    {sponsor.tag}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </ScrollReveal>
      </div>
    </section>
  );
}
