import { ArrowUpRight } from 'lucide-react';
import { EVENT_CONFIG } from '../../config/event';
import { Card, NeonButton, ScrollReveal, SectionHeading } from '../ui';

export function AboutTeaserSection() {
  return (
    <section id="about-teaser" className="relative z-20 py-10 sm:py-14">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <ScrollReveal>
          <Card className="bg-gradient-to-br from-[#0F1116] via-[#0C0E13] to-[#140D09] p-6 sm:p-10">
            <div className="grid items-center gap-8 lg:grid-cols-12">
              <div className="lg:col-span-8">
                <SectionHeading
                  eyebrow={EVENT_CONFIG.aboutTeaser.eyebrow}
                  title="Built by"
                  highlight="Velom Visuals"
                  subtitle={EVENT_CONFIG.aboutTeaser.description}
                />
              </div>

              <div className="flex lg:col-span-4 lg:justify-end">
                <NeonButton to="/about" variant="secondary" size="md" className="w-full sm:w-auto">
                  About the studio
                  <ArrowUpRight className="h-4 w-4" />
                </NeonButton>
              </div>
            </div>
          </Card>
        </ScrollReveal>
      </div>
    </section>
  );
}
