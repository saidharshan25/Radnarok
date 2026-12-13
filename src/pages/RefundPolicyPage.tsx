import { Clock, FileWarning, ReceiptIndianRupee } from 'lucide-react';
import { Link } from 'react-router-dom';
import { PageHero } from '../components/layout/PageHero';
import { PageTransition } from '../components/layout/PageTransition';
import { PageMeta } from '../components/seo/PageMeta';
import { Badge, Card, SectionHeading } from '../components/ui';
import { EVENT_CONFIG } from '../config/event';

const REFUND_SECTIONS = [
  {
    title: '1. Standard Non-Refundable Entry Policy',
    items: [
      `The ${EVENT_CONFIG.tournament.entryFeeDisplay} squad entry fee confirms your tournament slot and is generally non-refundable once payment is verified and a Squad Code is issued.`,
      'Disqualified squads, teams that miss custom room check-in deadlines, or voluntary withdrawals after [TODO: set withdrawal cutoff date/hours] are not eligible for a refund.',
    ],
  },
  {
    title: '2. When Refunds Apply',
    items: [
      'Tournament Cancelled: [TODO: Confirm full 100% refund if RAGNAROK – THE LAST STAND is cancelled entirely by Velom Visuals.]',
      'Duplicate Payment: [TODO: Confirm full refund of duplicate ₹149 charge(s) if the same squad was accidentally billed more than once.]',
      'Payment Taken but Squad Not Confirmed (Slots Full / Amount Mismatch): [TODO: Confirm policy when ₹149 is transferred via UPI but capacity filled before UTR verification or wrong amount was sent—e.g. manual UPI refund to original sender UPI ID within X business days.]',
    ],
  },
  {
    title: '3. How to Request a Refund',
    items: [
      `Email ${EVENT_CONFIG.contact.primaryEmail} or message WhatsApp ${EVENT_CONFIG.contact.phoneDisplay} within [TODO: X days / hours of the payment issue].`,
      'Include your Squad Name, Squad Code (e.g. RGN-XXXXX), registered captain phone number, your 12-digit UPI Transaction ID (UTR), and a screenshot of the UPI payment receipt.',
    ],
  },
  {
    title: '4. Processing Time & Method',
    items: [
      '[TODO: Specify manual verification SLA (e.g. reviewed within X hours) and manual UPI refund processing timeline (e.g. 3–7 business days after organizer approval).]',
      'Approved refunds are sent manually back to the original sender UPI ID / bank account used for the transfer—cash or unrelated third-party transfers are not supported.',
    ],
  },
];

export function RefundPolicyPage() {
  return (
    <PageTransition>
      <PageMeta
        title="Refund & Cancellation Policy"
        description="Draft Refund & Cancellation Policy for RAGNAROK – THE LAST STAND ₹149 squad entry fees."
        path="/refund-policy"
      />

      <PageHero
        image={EVENT_CONFIG.assets.runeArena}
        imageAlt="RAGNAROK Refund Policy"
        overlayOpacity={0.86}
        badges={
          <>
            <Badge variant="yellow">Legal · Draft</Badge>
            <Badge variant="neutral">DRAFT – to be reviewed by Velom Visuals</Badge>
          </>
        }
        title="Refund &"
        highlight="cancellation"
        description="Eligibility, request instructions, and refund timelines for RAGNAROK – THE LAST STAND."
        meta={
          <div className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-white/[0.03] px-3.5 py-2 text-xs font-medium text-zinc-400">
            <Clock className="h-3.5 w-3.5 text-muted" />
            <span>Last updated: {EVENT_CONFIG.legalLastUpdated}</span>
          </div>
        }
      />

      <section className="relative z-20 py-16 sm:py-24">
        <div className="mx-auto max-w-4xl space-y-6 px-4 sm:px-6 lg:px-8">
          <div className="flex items-start gap-3 rounded-xl border border-[#FFE600]/25 bg-[#FFE600]/[0.06] p-4 text-xs leading-relaxed text-amber-100 sm:text-sm">
            <FileWarning className="mt-0.5 h-4 w-4 shrink-0 text-[#FFE600]" />
            <div>
              <strong>DRAFT – to be reviewed by Velom Visuals.</strong> Replace every{' '}
              <code className="rounded bg-black/30 px-1 py-0.5 text-[#FFE600]">[TODO]</code>{' '}
              number and promise with your approved UPI payment &amp; organizer refund policy before
              going live. Last updated: <strong>{EVENT_CONFIG.legalLastUpdated}</strong>.
            </div>
          </div>

          <SectionHeading
            eyebrow="Payment & cancellation terms"
            title="Refund"
            highlight="policy"
            icon={<ReceiptIndianRupee className="h-3.5 w-3.5" />}
          />

          <div className="space-y-4">
            {REFUND_SECTIONS.map((sec) => (
              <Card key={sec.title} className="space-y-3 p-6">
                <h2 className="font-heading text-lg font-semibold text-white">{sec.title}</h2>
                <ul className="space-y-2 text-sm leading-relaxed text-zinc-300">
                  {sec.items.map((item, idx) => (
                    <li key={idx} className="flex items-start gap-2.5">
                      <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#FF5A1F]" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </Card>
            ))}
          </div>

          <Card className="flex flex-wrap items-center justify-between gap-3 p-5 text-xs text-zinc-400">
            <span>Need help with a payment?</span>
            <div className="flex flex-wrap gap-4 font-medium text-zinc-200">
              <Link to="/status" className="underline underline-offset-2 hover:text-white">
                Check Squad Status
              </Link>
              <Link to="/contact" className="underline underline-offset-2 hover:text-white">
                Contact Support
              </Link>
              <Link to="/terms" className="underline underline-offset-2 hover:text-white">
                Terms &amp; Conditions
              </Link>
            </div>
          </Card>
        </div>
      </section>
    </PageTransition>
  );
}
