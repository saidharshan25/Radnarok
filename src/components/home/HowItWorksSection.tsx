import { ArrowRight } from 'lucide-react';
import { EVENT_CONFIG } from '../../config/event';
import { Card, ScrollReveal, SectionHeading } from '../ui';

export function HowItWorksSection() {
  return (
    <section id="how-it-works" className="relative z-20 py-20 sm:py-24">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <ScrollReveal>
          <div className="max-w-2xl">
            <SectionHeading
              eyebrow="How it works"
              title="From roster to lobby in"
              highlight="four steps"
              subtitle="A simple, transparent path from squad registration to your first Clash Squad match."
            />
          </div>
        </ScrollReveal>

        <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {EVENT_CONFIG.howItWorks.map((item, idx) => (
            <ScrollReveal key={item.step} delay={idx * 0.06}>
              <Card className="flex h-full flex-col">
                <div className="flex items-center justify-between">
                  <span className="flex h-9 w-9 items-center justify-center rounded-full border border-white/10 bg-white/[0.03] font-heading text-sm font-semibold text-[#FF5A1F]">
                    {item.step}
                  </span>
                  {idx < EVENT_CONFIG.howItWorks.length - 1 && (
                    <ArrowRight className="hidden h-4 w-4 text-zinc-700 lg:block" />
                  )}
                </div>

                <h3 className="font-heading mt-5 text-lg font-semibold tracking-[-0.01em] text-white">
                  {item.title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-zinc-400">{item.description}</p>
              </Card>
            </ScrollReveal>
          ))}
        </div>
      </div>
    </section>
  );
}
