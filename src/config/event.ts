/**
 * RAGNAROK – THE LAST STAND
 * Central Event Configuration (single place to edit all facts & placeholders).
 */

import { isValidUpiId } from '../lib/upi';

export const REGISTRATION_DEADLINE = '2026-12-18T23:59:00+05:30';
export const UPI_ID = 'saidharshan0800@okaxis';
export const UPI_PAYEE_NAME = 'Velom Visuals';
export const ENTRY_FEE = 149;

export { isValidUpiId };

export function buildUpiLink(squadCode: string): string {
  const params = new URLSearchParams({
    pa: UPI_ID,
    pn: UPI_PAYEE_NAME,
    am: `${ENTRY_FEE}.00`,
    cu: 'INR',
    tn: squadCode,
  });
  return `upi://pay?${params.toString().replace(/\+/g, '%20')}`;
}

export interface PrizeTier {
  rank: string;
  title: string;
  amount: number;
  formatted: string;
  badge: string;
  accent: 'yellow' | 'orange' | 'frost';
}

export interface RuleCategory {
  id: string;
  title: string;
  rune: string;
  draftStatus: string;
  summary: string;
  items: string[];
}

export interface ScheduleItem {
  phase: string;
  dateLabel: string;
  timeLabel: string;
  details: string;
  status: 'open' | 'tba';
}

export interface ServiceItem {
  title: string;
  tag: string;
  description: string;
}

export const EVENT_CONFIG = {
  brand: {
    presenter: 'Velom Visuals',
    presenterShort: 'VELOM VISUALS',
    domain: 'tournament.velomvisuals.com',
  },

  tournament: {
    title: 'RAGNAROK',
    subtitle: 'THE LAST STAND',
    fullTitle: 'RAGNAROK – THE LAST STAND',
    game: 'Free Fire',
    mode: 'Clash Squad (4v4)',
    tagline: 'ICE & EMBER COLLIDE. ONLY ONE SQUAD SURVIVES THE FINAL STAND.',
    region: 'India Server (IST)',

    // Confirmed facts
    registrationDeadline: REGISTRATION_DEADLINE,
    registrationCloseDisplay: '18 December 2026, 23:59 IST',
    entryFeeInr: ENTRY_FEE,
    entryFeeDisplay: `₹${ENTRY_FEE}`,
    upiId: UPI_ID,
    upiPayeeName: UPI_PAYEE_NAME,
    prizePoolInr: 8000,
    prizePoolDisplay: '₹8,000',

    // Placeholders — update before launch
    tournamentDateDisplay: '[PLACEHOLDER: Tournament Date TBA — Dec 2026]',
    matchTimingsDisplay: '[PLACEHOLDER: Match Timings TBA — e.g. 6:00 PM IST onwards]',
    squadCapacity: 32, // [PLACEHOLDER: Confirm max squad capacity]
    slotsFilledPlaceholder: 12, // [PLACEHOLDER: Replace with live Supabase count in backend phase]
    squadCapacityDisplay: '[PLACEHOLDER: 32 Squads]',
    squadSize: {
      starters: 4,
      substitutesMax: 1,
    },

    // Tournament page details
    gameModeDetails: {
      title: 'CLASH SQUAD 4V4',
      overview:
        'Fast-paced, round-based 4v4 tactical combat inside Free Fire Custom Rooms. Squads battle across tight economy rounds where utility timing, cover discipline, and close-quarters aim decide who survives.',
      highlights: [
        '4v4 Custom Room Clash Squad preset',
        'High-tempo economy rounds with zero third-party interference',
        '[PLACEHOLDER: Map rotation — Bermuda / Purgatory / Kalahari / Nexterra TBA]',
      ],
    },

    formatDetails: {
      title: 'KNOCKOUT & BRACKET FORMAT',
      badge: 'PLACEHOLDER',
      overview:
        '[PLACEHOLDER: Single-elimination knockout bracket leading into Semifinals and Grand Finals. Exact Best-of-1 (BO1) / Best-of-3 (BO3) / Best-of-5 (BO5) round lengths will be locked after final squad count is confirmed.]',
      stages: [
        {
          stage: 'QUALIFIERS / ROUND OF 32 & 16',
          spec: '[PLACEHOLDER: Best of 1 (BO1) Knockout]',
        },
        {
          stage: 'QUARTERFINALS & SEMIFINALS',
          spec: '[PLACEHOLDER: Best of 3 (BO3) Series]',
        },
        {
          stage: 'GRAND FINALS — THE LAST STAND',
          spec: '[PLACEHOLDER: Best of 3 / Best of 5 (BO5) Live Broadcast]',
        },
      ],
    },

    eligibility: [
      {
        label: 'REACHABLE PLAYERS',
        value:
          'Every registered player must be a real person reachable on the 10-digit Indian mobile number and email address submitted.',
        isPlaceholder: false,
      },
      {
        label: 'ACCOUNT LEVEL',
        value: '[PLACEHOLDER: Minimum Level 30+ / Rank requirement to be confirmed by admins]',
        isPlaceholder: true,
      },
      {
        label: 'SERVER REGION',
        value: 'India Server (IST) accounts only.',
        isPlaceholder: false,
      },
      {
        label: 'DEVICE POLICY',
        value: 'Mobile phones only — emulators & external triggers are banned.',
        isPlaceholder: false,
      },
    ],

    squadChecklist: [
      {
        title: '4 STARTING PLAYERS (MANDATORY)',
        detail:
          'Full name, 10-digit Indian mobile number, and email address for all 4 starters (with their permission to share).',
      },
      {
        title: '1 OPTIONAL SUBSTITUTE',
        detail: 'One registered bench player allowed in case of emergency disconnect.',
      },
      {
        title: 'SQUAD CAPTAIN INTEL',
        detail: 'Active WhatsApp number & email for Room ID, Password, and payment receipt.',
      },
      {
        title: '₹149 ENTRY CONFIRMATION',
        detail:
          'Pay ₹149 by UPI QR to Velom Visuals and submit your 12-digit UTR before 18 December 2026, 23:59 IST.',
      },
    ],
  },

  schedule: [
    {
      phase: 'SQUAD REGISTRATION WINDOW',
      dateLabel: 'OPEN NOW – 18 DEC 2026',
      timeLabel: 'Closes 23:59 IST',
      details: 'Register roster + pay ₹149 via UPI QR and submit your 12-digit UTR to lock your slot.',
      status: 'open',
    },
    {
      phase: 'BRACKET SEEDING & LOBBY CHECK-IN',
      dateLabel: '[PLACEHOLDER: Date TBA]',
      timeLabel: '[PLACEHOLDER: 30 mins prior to Round 1]',
      details: 'Bracket drops in WhatsApp & Discord captain lobbies.',
      status: 'tba',
    },
    {
      phase: 'KNOCKOUT ROUNDS',
      dateLabel: '[PLACEHOLDER: Tournament Date TBA]',
      timeLabel: '[PLACEHOLDER: Match Timings TBA]',
      details: 'Custom Room IDs & Passwords shared 10–15 minutes before match start.',
      status: 'tba',
    },
    {
      phase: 'SEMIFINALS & GRAND FINALS',
      dateLabel: '[PLACEHOLDER: Finals Date TBA]',
      timeLabel: '[PLACEHOLDER: Finals Time TBA]',
      details: 'Featured clash streamed live on the Velom Visuals YouTube channel.',
      status: 'tba',
    },
  ] satisfies ScheduleItem[],

  prizes: [
    {
      rank: '1ST PLACE',
      title: 'CHAMPIONS OF ASGARD',
      amount: 5000,
      formatted: '₹5,000',
      badge: 'VALHALLA CROWN',
      accent: 'yellow',
    },
    {
      rank: '2ND PLACE',
      title: 'VANGUARD RUNNERS-UP',
      amount: 2000,
      formatted: '₹2,000',
      badge: 'EMBER SHIELD',
      accent: 'orange',
    },
    {
      rank: '3RD PLACE',
      title: 'FROSTBOUND SURVIVORS',
      amount: 1000,
      formatted: '₹1,000',
      badge: 'RUNE MEDAL',
      accent: 'frost',
    },
  ] satisfies PrizeTier[],

  howItWorks: [
    {
      step: '01',
      title: 'REGISTER',
      description:
        'Enter your squad name, captain contact, and name, mobile & email for all 4 starters.',
    },
    {
      step: '02',
      title: 'PAY ₹149',
      description: 'Scan the dynamic UPI QR to pay ₹149 to Velom Visuals and enter your 12-digit UTR.',
    },
    {
      step: '03',
      title: 'GET VERIFIED PASS',
      description: 'Confirmation can take a few hours; unlock your entry pass on the status page once confirmed.',
    },
    {
      step: '04',
      title: 'JOIN COMMUNITY',
      description: 'Enter the WhatsApp & Discord captain lobbies for room codes & timings.',
    },
  ],

  rulesLastUpdated: '11 December 2026 (DRAFT)',
  legalLastUpdated: '13 December 2026 (DRAFT)',
  maintenanceMode: import.meta.env.VITE_MAINTENANCE_MODE === 'true',

  rules: [
    {
      id: 'fair-play',
      title: 'FAIR PLAY',
      rune: 'ᚠ',
      draftStatus: 'DRAFT – TO BE CONFIRMED',
      summary: 'Sportsmanship, integrity, and clean competitive standards across every lobby.',
      items: [
        'DRAFT – TO BE CONFIRMED: Every player must compete honestly using their own registered Free Fire India server account.',
        'DRAFT – TO BE CONFIRMED: Toxic voice/text chat, hate speech, harassment, or unsportsmanlike delay tactics will result in round penalties or removal.',
        'DRAFT – TO BE CONFIRMED: Players may be asked by Velom Visuals referees to provide full-match screen recordings (POV) immediately after a match.',
      ],
    },
    {
      id: 'prohibited-actions',
      title: 'PROHIBITED ACTIONS (HACKS, EMULATORS, TEAMING)',
      rune: 'ᚦ',
      draftStatus: 'DRAFT – TO BE CONFIRMED',
      summary: 'Strict ban on cheats, unauthorized hardware, collusion, and fake player details.',
      items: [
        'DRAFT – TO BE CONFIRMED: Hacks, aimbots, wallhacks, panel/config file edits, GFX tools, or macro scripts are strictly prohibited.',
        'DRAFT – TO BE CONFIRMED: PC emulators, iPad/tablet advantages (if mobile-only is enforced), and external physical triggers are not permitted.',
        'DRAFT – TO BE CONFIRMED: Cross-squad teaming, intentional feeding, stream sniping, or exploiting map/character bugs will incur an immediate ban.',
        'DRAFT – TO BE CONFIRMED: Submitting false or unreachable phone numbers, impersonating another player, or registering players without their permission is prohibited.',
      ],
    },
    {
      id: 'disqualification',
      title: 'DISQUALIFICATION',
      rune: 'ᚱ',
      draftStatus: 'DRAFT – TO BE CONFIRMED',
      summary: 'Violations leading to immediate bracket forfeiture.',
      items: [
        'DRAFT – TO BE CONFIRMED: All registered players must be real people reachable on the mobile numbers and emails given; providing false, fake, or duplicate player details, account sharing, or ringing for another squad leads to instant disqualification.',
        'DRAFT – TO BE CONFIRMED: Failing to enter the custom room within 10 minutes of Room ID/Password release results in a walkover loss.',
        'DRAFT – TO BE CONFIRMED: Refusing an admin POV/device verification check or contact check triggers permanent tournament removal.',
      ],
    },
    {
      id: 'match-room-conduct',
      title: 'MATCH ROOM CONDUCT',
      rune: 'ᚲ',
      draftStatus: 'DRAFT – TO BE CONFIRMED',
      summary: 'Check-in, slot discipline, and custom room protocols.',
      items: [
        'DRAFT – TO BE CONFIRMED: Room ID and Password will be shared exclusively in the verified WhatsApp / Discord captain lobby.',
        'DRAFT – TO BE CONFIRMED: Do not share Room IDs or Passwords with outsiders; unauthorized spectators will be kicked and penalized.',
        'DRAFT – TO BE CONFIRMED: Squads must occupy their assigned room side/slots promptly and wait for the referee’s start signal.',
      ],
    },
    {
      id: 'disputes',
      title: 'DISPUTES',
      rune: 'ᚷ',
      draftStatus: 'DRAFT – TO BE CONFIRMED',
      summary: 'Evidence-backed reporting and final referee rulings.',
      items: [
        'DRAFT – TO BE CONFIRMED: Any match dispute must be raised by the squad captain within 15 minutes of match completion with clear video/screenshot proof.',
        'DRAFT – TO BE CONFIRMED: Disputes submitted without timestamped video evidence or after the next round begins may not be reviewed.',
        'DRAFT – TO BE CONFIRMED: All rulings issued by the Velom Visuals tournament committee are final and binding.',
      ],
    },
    {
      id: 'eligibility-age',
      title: 'ELIGIBILITY & AGE',
      rune: 'ᛟ',
      draftStatus: 'DRAFT – TO BE CONFIRMED',
      summary: 'Age guidelines, server residency, reachable contacts, and roster lock rules.',
      items: [
        'DRAFT – TO BE CONFIRMED: Players must be real individuals reachable on the Indian mobile numbers and emails provided, competing on the Free Fire India server and meeting the confirmed minimum level threshold.',
        'DRAFT – TO BE CONFIRMED: Minimum age requirement (e.g., 16+ or parental/guardian consent for minors) to be finalized prior to tournament kickoff.',
        'DRAFT – TO BE CONFIRMED: Once registration closes on 18 December 2026 (23:59 IST), squad rosters are locked and cannot be swapped.',
      ],
    },
    {
      id: 'refund-policy',
      title: 'REFUND POLICY',
      rune: 'ᚹ',
      draftStatus: 'DRAFT – TO BE CONFIRMED',
      summary: 'Non-refundable entry terms and cancellation exceptions.',
      items: [
        'DRAFT – TO BE CONFIRMED: The ₹149 squad entry fee is strictly non-refundable once payment is verified and a tournament slot is allocated.',
        'DRAFT – TO BE CONFIRMED: Disqualified squads, no-shows, or incomplete rosters are not eligible for entry fee refunds.',
        'DRAFT – TO BE CONFIRMED: Full refunds will only be issued if RAGNAROK – THE LAST STAND is cancelled entirely by Velom Visuals.',
      ],
    },
    {
      id: 'payment-terms',
      title: 'PAYMENT TERMS',
      rune: 'ᚺ',
      draftStatus: 'DRAFT – TO BE CONFIRMED',
      summary: 'Entry fee processing and prize payout timelines.',
      items: [
        'DRAFT – TO BE CONFIRMED: Entry fee (₹149 per squad) must be paid directly to Velom Visuals via UPI QR and your 12-digit UTR submitted before 18 December 2026, 23:59 IST.',
        'DRAFT – TO BE CONFIRMED: A tournament slot is considered confirmed only after manual organizer verification of your 12-digit UTR against our bank statement succeeds.',
        'DRAFT – TO BE CONFIRMED: Prize payouts (1st ₹5,000, 2nd ₹2,000, 3rd ₹1,000) will be disbursed to the winning captain’s verified UPI/Bank account within X business days after final anti-cheat clearance.',
      ],
    },
  ] satisfies RuleCategory[],

  aboutTeaser: {
    eyebrow: 'THE CREATORS',
    title: 'BUILT BY VELOM VISUALS',
    description:
      '[PLACEHOLDER: Velom Visuals is a creative & esports production collective crafting high-impact competitive experiences, live broadcasts, and unforgettable visual storytelling for India’s rising gaming talent.]',
  },

  aboutPage: {
    ragnarokStoryEyebrow: 'THE MYTHOS & MISSION',
    ragnarokStoryTitle: 'WHY RAGNAROK – THE LAST STAND',
    ragnarokStoryParagraphs: [
      '[PLACEHOLDER: Born from the collision of frost and ember, RAGNAROK – THE LAST STAND was created to give grassroots Free Fire Clash Squad teams a stage that feels like a major arena final — not just another casual custom room.]',
      '[PLACEHOLDER: Every detail — from verified squad IDs and transparent bracket seeding to broadcast-grade production — is built so underdog squads can test their nerve under pressure and walk away with ₹8,000 in guaranteed prizes.]',
    ],
    velomEyebrow: 'PRODUCTION & STUDIO',
    velomTitle: 'VELOM VISUALS',
    velomSummary:
      '[PLACEHOLDER: Velom Visuals is a youth-first creative studio specializing in esports tournament operations, motion graphics, live stream production, and competitive gaming branding.]',
    services: [
      {
        title: 'ESPORTS TOURNAMENTS',
        tag: 'PLACEHOLDER',
        description:
          '[PLACEHOLDER: End-to-end bracket operations, custom room hosting, anti-cheat verification, and prize fulfillment.]',
      },
      {
        title: 'LIVE BROADCAST & OVERLAYS',
        tag: 'PLACEHOLDER',
        description:
          '[PLACEHOLDER: Custom HUD graphics, instant replay stingers, and YouTube Live production for gaming events.]',
      },
      {
        title: 'CREATIVE DIRECTION & VFX',
        tag: 'PLACEHOLDER',
        description:
          '[PLACEHOLDER: High-impact teasers, 3D/motion trailers, and visual identity systems for creators and teams.]',
      },
    ] satisfies ServiceItem[],
  },

  sponsors: [
    { name: 'PARTNER SLOT 01', tag: '[PLACEHOLDER]' },
    { name: 'PARTNER SLOT 02', tag: '[PLACEHOLDER]' },
    { name: 'PARTNER SLOT 03', tag: '[PLACEHOLDER]' },
    { name: 'PARTNER SLOT 04', tag: '[PLACEHOLDER]' },
  ],

  contact: {
    phoneDisplay: '+91 99529 95466',
    phoneHref: 'tel:+919952995466',
    whatsappDirectUrl: 'https://wa.me/919952995466',
    whatsappSupportUrl:
      'https://wa.me/919952995466?text=Hi%20Velom%20Visuals%2C%20I%20have%20a%20question%20about%20Ragnarok%20Tournament',
    primaryEmail: 'hello@velomvisuals.com',
    primaryEmailHref: 'mailto:hello@velomvisuals.com',
    secondaryEmail: 'velomvisuals@gmail.com',
    secondaryEmailHref: 'mailto:velomvisuals@gmail.com',
    websiteUrl: 'https://velomvisuals.com',
    websiteDisplay: 'velomvisuals.com',
  },

  // Social & tournament links
  links: {
    whatsappUrl: 'https://chat.whatsapp.com/PLACEHOLDER_INVITE',
    whatsappLabel: '[PLACEHOLDER: WhatsApp Community]',
    discordUrl: 'https://discord.gg/PLACEHOLDER_INVITE',
    discordLabel: '[PLACEHOLDER: Discord Server]',
    youtubeUrl: 'https://www.youtube.com/@PLACEHOLDER_VELOMVISUALS',
    youtubeLabel: '[PLACEHOLDER: Velom Visuals YouTube]',
    youtubeLiveEmbedId: '', // [PLACEHOLDER: Set YouTube Video/Live ID e.g. 'jfKfPfyJRdk' to activate embed]
    youtubeStreamStartISO: '2026-12-20T18:00:00+05:30', // [PLACEHOLDER: Stream start countdown target]
    instagramUrl: 'https://www.instagram.com/velomvisuals',
    contactEmail: 'hello@velomvisuals.com',
    contactPhone: '+91 99529 95466',
  },

  assets: {
    fortressGate: '/images/fortress-gate.png',
    runeChalice: '/images/rune-chalice.png',
    relicAltar: '/images/relic-altar.png',
    runeArena: '/images/rune-arena.png',
  },
} as const;
