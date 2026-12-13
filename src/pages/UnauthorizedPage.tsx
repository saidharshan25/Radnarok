import { Home, LogOut, ShieldAlert } from 'lucide-react';
import { PageTransition } from '../components/layout/PageTransition';
import { PageMeta } from '../components/seo/PageMeta';
import { Badge, Card, NeonButton, ParallaxBackground } from '../components/ui';
import { EVENT_CONFIG } from '../config/event';

interface UnauthorizedPageProps {
  onSignOut?: () => void | Promise<void>;
}

export function UnauthorizedPage({ onSignOut }: UnauthorizedPageProps) {
  return (
    <PageTransition>
      <PageMeta
        title="403 · Not Authorised"
        description="Organizer admin role required to access the RAGNAROK tournament management console."
        path="/403"
        noIndex
      />

      <div className="relative flex min-h-[82vh] items-center justify-center overflow-hidden px-4 pb-24 pt-28">
        <ParallaxBackground
          src={EVENT_CONFIG.assets.fortressGate}
          alt="403 Not Authorised"
          overlayOpacity={0.92}
          parallaxY={30}
        />

        <Card className="relative z-20 max-w-md p-7 text-center sm:p-10">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full border border-red-500/30 bg-red-500/10 text-red-400">
            <ShieldAlert className="h-7 w-7" />
          </div>

          <div className="mt-4 flex justify-center">
            <Badge variant="orange">403 · Not authorised</Badge>
          </div>

          <h1 className="font-heading mt-4 text-2xl font-semibold tracking-tight text-white sm:text-3xl">
            Admin access required
          </h1>

          <p className="mt-3 text-sm leading-relaxed text-zinc-400">
            You don&apos;t have permission to view the tournament admin console. Only designated{' '}
            {EVENT_CONFIG.brand.presenter} organizers can access this area.
          </p>

          <div className="mt-7 flex flex-wrap justify-center gap-3">
            <NeonButton to="/" variant="primary" size="md">
              <Home className="h-4 w-4" />
              Return home
            </NeonButton>
            {onSignOut && (
              <NeonButton onClick={onSignOut} variant="secondary" size="md">
                <LogOut className="h-4 w-4" />
                Sign out &amp; switch account
              </NeonButton>
            )}
          </div>
        </Card>
      </div>
    </PageTransition>
  );
}
