import { Clock, FileWarning, Shield } from 'lucide-react';
import { Link } from 'react-router-dom';
import { PageHero } from '../components/layout/PageHero';
import { PageTransition } from '../components/layout/PageTransition';
import { PageMeta } from '../components/seo/PageMeta';
import { Badge, Card, SectionHeading } from '../components/ui';
import { EVENT_CONFIG } from '../config/event';

const PRIVACY_SECTIONS = [
  {
    title: '1. Information We Collect',
    items: [
      'Captain details: full name, mobile phone number, WhatsApp number, and email address.',
      'Player details: full name, 10-digit Indian mobile number, and email address for each of the 4 starting players and the optional substitute.',
      'Permission consent: confirmation from the squad captain that each registered player has given permission to share their name, mobile number, and email with Velom Visuals for this tournament.',
      'Payment records: 12-digit UPI Transaction ID (UTR), optional payer name or UPI note, expected/received entry amount (₹149), submission/review timestamps, and verification status.',
      'Browser storage: temporary registration draft progress stored in tab-scoped sessionStorage (cleared automatically upon confirmation), plus authentication session tokens for signed-in organizers and verified captains.',
    ],
  },
  {
    title: '2. Why We Collect This Information',
    items: [
      'To register your squad, verify that no duplicate squad names, captain contacts, or player mobile numbers enter active tournament slots, and issue your official Squad Code.',
      'To contact registered players or captains if tournament verification, scheduling updates, or dispute checks are required.',
      'To send one-time Captain Vault Magic Links so confirmed captains can view private match room IDs and passwords.',
      'To coordinate match timings on WhatsApp/Discord and disburse tournament prizes to winning captains.',
    ],
  },
  {
    title: '3. Who Can See Your Information & Payment Handling',
    items: [
      'Only authorized Velom Visuals tournament organizers and referees can access captain and player contact numbers, email addresses, and payment records inside the protected admin console.',
      'Public tournament pages (Leaderboard and Live Arena) display only squad names, Squad Codes, match fixtures, and scores—never player or captain phone numbers or email addresses.',
      'Confirmation and status lookup views mask player mobile numbers (e.g. 98XXXXXX10) and never display player email addresses; the downloadable Digital Entry Pass displays only player names.',
      'Online entry payments are sent directly via UPI QR to Velom Visuals using your own UPI app. Velom Visuals does not collect, process, or store your UPI PIN, bank passwords, card numbers, or CVV.',
    ],
  },
  {
    title: '4. Data Retention',
    items: [
      '[TODO: Specify exact retention period — e.g., player and captain contact details will be deleted within X days after tournament completion and prize settlement, except basic payment records required for accounting/tax compliance.]',
    ],
  },
  {
    title: '5. Requesting Data Deletion & Grievance Contact',
    items: [
      `You can request correction or deletion of your squad's registration data (after tournament completion or cancellation) by emailing ${EVENT_CONFIG.contact.primaryEmail} with your Squad Code and registered captain email/phone.`,
      `Grievance & Privacy Contact: ${EVENT_CONFIG.brand.presenter} · Email: ${EVENT_CONFIG.contact.primaryEmail} (alt: ${EVENT_CONFIG.contact.secondaryEmail}) · Phone/WhatsApp: ${EVENT_CONFIG.contact.phoneDisplay}.`,
      '[TODO: Designate named Grievance Officer / response SLA (e.g. respond within X working days) if required before launch.]',
    ],
  },
];

export function PrivacyPage() {
  return (
    <PageTransition>
      <PageMeta
        title="Privacy Policy"
        description="Plain-language Privacy Policy explaining what player and UPI payment details RAGNAROK – THE LAST STAND collects, who sees them, and how to request deletion."
        path="/privacy"
      />

      <PageHero
        image={EVENT_CONFIG.assets.runeArena}
        imageAlt="RAGNAROK Privacy Policy"
        overlayOpacity={0.86}
        badges={
          <>
            <Badge variant="yellow">Legal · Draft</Badge>
            <Badge variant="neutral">DRAFT – to be reviewed by Velom Visuals</Badge>
          </>
        }
        title="Privacy"
        highlight="policy"
        description="Plain-language summary of what information we collect, why we need it, and how it is protected."
        meta={
          <div className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-white/[0.03] px-3.5 py-2 text-xs font-medium text-zinc-400">
            <Clock className="h-3.5 w-3.5 text-muted" />
            <span>Last updated: {EVENT_CONFIG.legalLastUpdated}</span>
          </div>
        }
      />

      <section className="relative z-20 py-16 sm:py-24">
        <div className="mx-auto max-w-4xl space-y-6 px-4 sm:px-6 lg:px-8">
          <div className="flex items-start gap-3 rounded-xl border border-[#FFD34D]/25 bg-[#FFD34D]/[0.06] p-4 text-xs leading-relaxed text-amber-100 sm:text-sm">
            <FileWarning className="mt-0.5 h-4 w-4 shrink-0 text-[#FFD34D]" />
            <div>
              <strong>DRAFT – to be reviewed by Velom Visuals.</strong> Review retention timelines
              and grievance officer placeholders marked{' '}
              <code className="rounded bg-black/30 px-1 py-0.5 text-[#FFD34D]">[TODO]</code> before
              launch. Last updated: <strong>{EVENT_CONFIG.legalLastUpdated}</strong>.
            </div>
          </div>

          <SectionHeading
            eyebrow="Data protection"
            title="Your data &"
            highlight="privacy"
            icon={<Shield className="h-3.5 w-3.5" />}
          />

          <div className="space-y-4">
            {PRIVACY_SECTIONS.map((sec) => (
              <Card key={sec.title} className="space-y-3 p-6">
                <h2 className="font-heading text-lg font-semibold text-white">{sec.title}</h2>
                <ul className="space-y-2 text-sm leading-relaxed text-zinc-300">
                  {sec.items.map((item, idx) => (
                    <li key={idx} className="flex items-start gap-2.5">
                      <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#FFBA00]" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </Card>
            ))}
          </div>

          <Card className="flex flex-wrap items-center justify-between gap-3 p-5 text-xs text-zinc-400">
            <span>Related policies:</span>
            <div className="flex flex-wrap gap-4 font-medium text-zinc-200">
              <Link to="/terms" className="underline underline-offset-2 hover:text-white">
                Terms &amp; Conditions
              </Link>
              <Link to="/refund-policy" className="underline underline-offset-2 hover:text-white">
                Refund Policy
              </Link>
              <Link to="/contact" className="underline underline-offset-2 hover:text-white">
                Contact Us
              </Link>
            </div>
          </Card>
        </div>
      </section>
    </PageTransition>
  );
}
