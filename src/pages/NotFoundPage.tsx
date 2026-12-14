import { ArrowLeft, Compass, Zap } from 'lucide-react';
import { PageTransition } from '../components/layout/PageTransition';
import { PageMeta } from '../components/seo/PageMeta';
import { Badge, Card, NeonButton, ParallaxBackground } from '../components/ui';
import { EVENT_CONFIG } from '../config/event';

export function NotFoundPage() {
  return (
    <PageTransition>
      <PageMeta
        title="404 Realm Not Found"
        description="The requested page could not be found in RAGNAROK – THE LAST STAND."
        path="/404"
      />
      <section className="relative flex min-h-[82vh] items-center justify-center overflow-hidden px-4 pb-24 pt-[calc(var(--safe-top)+6.5rem)]">
        <ParallaxBackground
          src={EVENT_CONFIG.assets.fortressGate}
          alt="Fortress Gate"
          overlayOpacity={0.9}
          parallaxY={35}
        />

        <div className="relative z-20 w-full max-w-lg">
          <Card className="p-7 text-center sm:p-10">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-white/10 bg-white/[0.03] text-zinc-400">
              <Compass className="h-6 w-6" />
            </div>

            <div className="mt-4 flex justify-center">
              <Badge variant="neutral">Error 404</Badge>
            </div>

            <h1 className="font-heading mt-4 text-3xl font-semibold tracking-tight text-white sm:text-4xl">
              Realm not found
            </h1>

            <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-zinc-400">
              This battlefield coordinate does not exist or has shifted. Return to the main arena
              or lock your squad slot directly.
            </p>

            <div className="mt-7 flex flex-col justify-center gap-3 sm:flex-row">
              <NeonButton to="/" variant="secondary" size="md">
                <ArrowLeft className="h-4 w-4" />
                Return home
              </NeonButton>
              <NeonButton to="/register" variant="primary" size="md">
                <Zap className="h-4 w-4 fill-[#0A0A0A]" />
                Register squad
              </NeonButton>
            </div>
          </Card>
        </div>
      </section>
    </PageTransition>
  );
}
