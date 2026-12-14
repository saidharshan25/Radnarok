import { MessageCircle, Wrench } from 'lucide-react';
import { PageTransition } from '../components/layout/PageTransition';
import { PageMeta } from '../components/seo/PageMeta';
import { Badge, Card, NeonButton, ParallaxBackground } from '../components/ui';
import { EVENT_CONFIG } from '../config/event';

export function MaintenancePage() {
  return (
    <PageTransition>
      <PageMeta
        title="Scheduled Maintenance"
        description="RAGNAROK – THE LAST STAND is undergoing brief scheduled maintenance and will be back online shortly."
        path="/maintenance"
        noIndex
      />

      <div className="relative flex min-h-[82vh] items-center justify-center overflow-hidden px-4 pb-24 pt-28">
        <ParallaxBackground
          src={EVENT_CONFIG.assets.fortressGate}
          alt="RAGNAROK Maintenance"
          overlayOpacity={0.9}
          parallaxY={30}
        />

        <Card glow="orange" className="relative z-20 max-w-lg p-7 text-center sm:p-10">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full border border-[#FFBA00]/35 bg-[#FFBA00]/15 text-[#E8A800]">
            <Wrench className="h-7 w-7" />
          </div>

          <div className="mt-4 flex justify-center">
            <Badge variant="orange">Maintenance</Badge>
          </div>

          <h1 className="font-heading mt-4 text-2xl font-semibold tracking-tight text-white sm:text-3xl">
            Arena under maintenance
          </h1>

          <p className="mt-3 text-sm leading-relaxed text-zinc-400">
            We&apos;re updating the tournament hub and will be back online shortly. Already
            confirmed squads and slots remain completely safe.
          </p>

          <div className="mt-7 flex flex-wrap justify-center gap-3">
            <NeonButton
              href={EVENT_CONFIG.contact.whatsappSupportUrl}
              target="_blank"
              rel="noopener noreferrer"
              variant="primary"
              size="md"
            >
              <MessageCircle className="h-4 w-4" />
              WhatsApp support
            </NeonButton>
            <NeonButton to="/contact" variant="secondary" size="md">
              Contact desk
            </NeonButton>
          </div>
        </Card>
      </div>
    </PageTransition>
  );
}
