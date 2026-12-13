import { ArrowUpRight, MessageCircle } from 'lucide-react';
import { EVENT_CONFIG } from '../../config/event';
import { Card, NeonButton, ScrollReveal, SectionHeading } from '../ui';

export function CommunitySection() {
  return (
    <section id="community" className="relative z-20 py-10 sm:py-14">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <ScrollReveal>
          <Card className="p-6 sm:p-10">
            <div className="grid items-center gap-8 lg:grid-cols-12">
              <div className="lg:col-span-7">
                <SectionHeading
                  eyebrow="Community"
                  title="Join the"
                  highlight="captain lobbies"
                  subtitle="Room IDs, passwords, bracket drops, and live match calls are shared inside the official WhatsApp and Discord communities."
                />
              </div>

              <div className="flex flex-col gap-3 sm:flex-row lg:col-span-5 lg:justify-end">
                <NeonButton
                  href={EVENT_CONFIG.links.whatsappUrl}
                  target="_blank"
                  rel="noreferrer"
                  variant="primary"
                  size="md"
                  className="w-full sm:w-auto"
                >
                  <MessageCircle className="h-4 w-4" />
                  WhatsApp
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </NeonButton>

                <NeonButton
                  href={EVENT_CONFIG.links.discordUrl}
                  target="_blank"
                  rel="noreferrer"
                  variant="secondary"
                  size="md"
                  className="w-full sm:w-auto"
                >
                  Discord
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </NeonButton>
              </div>
            </div>
          </Card>
        </ScrollReveal>
      </div>
    </section>
  );
}
