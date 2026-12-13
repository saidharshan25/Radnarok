import { Clock, MessageCircle, Search } from 'lucide-react';
import { PageTransition } from '../components/layout/PageTransition';
import { PageMeta } from '../components/seo/PageMeta';
import { Badge, Card, NeonButton, ParallaxBackground } from '../components/ui';
import { EVENT_CONFIG } from '../config/event';

export function PaymentPendingPage() {
  return (
    <PageTransition>
      <PageMeta
        title="Payment Pending"
        description="We are confirming your ₹149 squad entry payment. Do not pay again; check your squad status in a minute."
        path="/payment-pending"
        noIndex
      />

      <div className="relative flex min-h-[82vh] items-center justify-center overflow-hidden px-4 pb-24 pt-28">
        <ParallaxBackground
          src={EVENT_CONFIG.assets.runeArena}
          alt="RAGNAROK Payment Pending"
          overlayOpacity={0.9}
          parallaxY={30}
        />

        <Card glow="yellow" className="relative z-20 max-w-lg p-7 text-center sm:p-10">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full border border-[#FFE600]/30 bg-[#FFE600]/10 text-[#FFE600]">
            <Clock className="h-7 w-7" />
          </div>

          <div className="mt-4 flex justify-center">
            <Badge variant="yellow">Payment confirmation in progress</Badge>
          </div>

          <h1 className="font-heading mt-4 text-2xl font-semibold tracking-tight text-white sm:text-3xl">
            We&apos;re confirming your payment
          </h1>

          <p className="mt-3 text-sm leading-relaxed text-zinc-300">
            Don&apos;t pay again — if your UPI payment succeeded and you submitted your 12-digit
            UTR, confirmation can take a few hours. Check your squad status below to view your entry
            pass once confirmed.
          </p>

          <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:justify-center">
            <NeonButton to="/status" variant="primary" size="md">
              <Search className="h-4 w-4" />
              Check squad status
            </NeonButton>
            <NeonButton
              href={EVENT_CONFIG.contact.whatsappSupportUrl}
              target="_blank"
              rel="noopener noreferrer"
              variant="secondary"
              size="md"
            >
              <MessageCircle className="h-4 w-4" />
              WhatsApp support
            </NeonButton>
          </div>
        </Card>
      </div>
    </PageTransition>
  );
}
