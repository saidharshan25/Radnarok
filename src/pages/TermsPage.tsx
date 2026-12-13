import { Clock, FileWarning, Scale } from 'lucide-react';
import { Link } from 'react-router-dom';
import { PageHero } from '../components/layout/PageHero';
import { PageTransition } from '../components/layout/PageTransition';
import { PageMeta } from '../components/seo/PageMeta';
import { Badge, Card, SectionHeading } from '../components/ui';
import { EVENT_CONFIG } from '../config/event';

const SECTIONS = [
  {
    title: '1. Tournament Eligibility',
    items: [
      'Participation in RAGNAROK – THE LAST STAND is open to real players competing on the Free Fire India Server using their real name, reachable 10-digit Indian mobile number, and email address.',
      '[TODO: Confirm minimum player age requirement (e.g. 16+ or verified parental/guardian consent for minors) and minimum in-game account level.]',
      'All matches must be played on mobile smartphones only. Emulators, external physical triggers, hacks, configs, or third-party scripts are strictly prohibited.',
    ],
  },
  {
    title: '2. One Squad Per Captain & Roster Rules',
    items: [
      'Each squad consists of 4 mandatory starting players and up to 1 optional substitute.',
      'Only one squad registration is permitted per captain phone number, captain email address, squad name, and individual player mobile number.',
      'Once registration closes or payment is verified, rosters are locked unless an organizer approves an emergency pre-match correction.',
    ],
  },
  {
    title: '3. Tournament Rules Apply',
    items: [
      'By registering, every captain and player agrees to follow all Fair Play, Match Room Conduct, Anti-Cheat, and Dispute rules published on the official Rules page.',
      'Captains are responsible for ensuring all teammates check into custom rooms on time and cooperate with referee POV/device verification requests.',
    ],
  },
  {
    title: '4. Entry Fee & Prizes',
    items: [
      `The squad entry fee is ${EVENT_CONFIG.tournament.entryFeeDisplay} per squad, paid directly via UPI QR to Velom Visuals. A tournament slot is confirmed only after organizers manually verify your submitted 12-digit UTR.`,
      `The total prize pool is ${EVENT_CONFIG.tournament.prizePoolDisplay} (1st Place: ₹5,000, 2nd Place: ₹2,000, 3rd Place: ₹1,000), awarded after final match and anti-cheat verification.`,
      '[TODO: Confirm exact prize payout timeline (e.g. within X business days) and required KYC/UPI verification details from winning captains.]',
    ],
  },
  {
    title: '5. Organizer Rights (Disqualification & Schedule Changes)',
    items: [
      'Velom Visuals reserves the right to disqualify any player or squad found violating fair-play rules, submitting false or unreachable player contact details, sharing custom room credentials, or failing to check in on time.',
      'Organizers may adjust match timings, bracket format, map pool, or server schedules in case of technical outages, Free Fire server maintenance, or unforeseen operational issues.',
    ],
  },
  {
    title: '6. Limitation of Liability',
    items: [
      'Velom Visuals is not affiliated with or endorsed by Garena or Free Fire. Free Fire is a trademark of Garena.',
      'To the maximum extent permitted by applicable law, Velom Visuals is not liable for player internet disconnections, device malfunctions, game server downtime, or indirect/consequential losses arising from tournament participation.',
    ],
  },
  {
    title: '7. Governing Law & Disputes',
    items: [
      '[TODO: Insert governing law and exclusive court jurisdiction — e.g., governed by the laws of India, with courts in <City, State> having exclusive jurisdiction.]',
      `For official questions or disputes, contact ${EVENT_CONFIG.contact.primaryEmail} or ${EVENT_CONFIG.contact.phoneDisplay}.`,
    ],
  },
];

export function TermsPage() {
  return (
    <PageTransition>
      <PageMeta
        title="Terms & Conditions"
        description="Draft Terms & Conditions for RAGNAROK – THE LAST STAND Free Fire Clash Squad tournament presented by Velom Visuals."
        path="/terms"
      />

      <PageHero
        image={EVENT_CONFIG.assets.runeArena}
        imageAlt="RAGNAROK Terms & Conditions"
        overlayOpacity={0.86}
        badges={
          <>
            <Badge variant="yellow">Legal · Draft</Badge>
            <Badge variant="neutral">DRAFT – to be reviewed by Velom Visuals</Badge>
          </>
        }
        title="Terms &"
        highlight="conditions"
        description="Participation terms, eligibility standards, organizer rights, and prize rules for RAGNAROK – THE LAST STAND."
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
              <strong>DRAFT – to be reviewed by Velom Visuals.</strong> Placeholders marked with{' '}
              <code className="rounded bg-black/30 px-1 py-0.5 text-[#FFE600]">[TODO]</code> must
              be finalized before opening public registration. Last updated:{' '}
              <strong>{EVENT_CONFIG.legalLastUpdated}</strong>.
            </div>
          </div>

          <SectionHeading
            eyebrow="Participation agreement"
            title="Tournament"
            highlight="terms"
            icon={<Scale className="h-3.5 w-3.5" />}
          />

          <div className="space-y-4">
            {SECTIONS.map((sec) => (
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
            <span>Related policies:</span>
            <div className="flex flex-wrap gap-4 font-medium text-zinc-200">
              <Link to="/rules" className="underline underline-offset-2 hover:text-white">
                Tournament Rules
              </Link>
              <Link to="/privacy" className="underline underline-offset-2 hover:text-white">
                Privacy Policy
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
