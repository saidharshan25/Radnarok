import { useEffect, useState } from 'react';
import { ArrowRight, CalendarDays, Users, Zap } from 'lucide-react';
import { EVENT_CONFIG } from '../../config/event';
import { apiFetch } from '../../lib/api';
import { Badge, NeonButton, ScrollReveal } from '../ui';

export function EntryStripSection() {
  const [filled, setFilled] = useState<number>(0);
  const [max, setMax] = useState<number>(EVENT_CONFIG.tournament.squadCapacity);
  const [isLiveCount, setIsLiveCount] = useState(false);

  useEffect(() => {
    let active = true;
    apiFetch<{ confirmedCount?: number; maxSquads?: number }>('/api/registration/availability')
      .then((data) => {
        if (!active) return;
        if (typeof data.confirmedCount === 'number') {
          setFilled(data.confirmedCount);
          setIsLiveCount(true);
        }
        if (typeof data.maxSquads === 'number') {
          setMax(data.maxSquads);
        }
      })
      .catch(() => {
        // Keep placeholder values if the API is unreachable.
      });

    return () => {
      active = false;
    };
  }, []);

  const pct = Math.min(100, Math.round((filled / Math.max(1, max)) * 100));

  return (
    <section
      aria-label="Entry details"
      className="relative z-20 border-y border-white/[0.07] bg-[#0B0D12]/70 py-7"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <ScrollReveal y={12}>
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-12 lg:items-center">
            <div className="flex items-center gap-3 lg:col-span-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#FF5A1F]/10 text-[#FF5A1F]">
                <Zap className="h-5 w-5" />
              </span>
              <div>
                <div className="text-sm font-semibold text-white">
                  {EVENT_CONFIG.tournament.entryFeeDisplay}{' '}
                  <span className="font-normal text-muted">/ squad</span>
                </div>
                <div className="text-xs text-muted">4 starters + 1 optional sub</div>
              </div>
            </div>

            <div className="flex items-center gap-3 lg:col-span-4">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white/[0.04] text-zinc-400">
                <CalendarDays className="h-5 w-5" />
              </span>
              <div>
                <div className="text-sm font-semibold text-white">18 December 2026</div>
                <div className="text-xs text-muted">
                  Registration closes at 23:59 IST
                </div>
              </div>
            </div>

            <div className="lg:col-span-3">
              <div className="flex items-center justify-between gap-3 text-xs">
                <span className="inline-flex items-center gap-1.5 font-medium text-zinc-300">
                  <Users className="h-3.5 w-3.5 text-muted" />
                  {filled} / {max} slots filled
                </span>
                <Badge variant={isLiveCount ? 'live' : 'neutral'}>
                  {isLiveCount ? 'Live' : 'Syncing'}
                </Badge>
              </div>
              <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-white/[0.07]">
                <div
                  className="h-full rounded-full bg-[#FF5A1F] transition-all duration-500"
                  style={{ width: `${pct}%` }}
                />
              </div>
            </div>

            <div className="flex lg:col-span-2 lg:justify-end">
              <NeonButton to="/register" variant="secondary" size="md" className="w-full lg:w-auto">
                Claim a slot
                <ArrowRight className="h-3.5 w-3.5" />
              </NeonButton>
            </div>
          </div>
        </ScrollReveal>
      </div>
    </section>
  );
}
