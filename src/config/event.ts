/**
 * RAGNAROK – THE LAST STAND
 * Central Event Configuration (single place to edit all facts & placeholders).
 */

import { buildUpiLink as buildMinimalUpiLink, isValidUpiId } from '../lib/upi';

export const REGISTRATION_DEADLINE = '2026-12-23T23:59:00+05:30';
/**
 * Match day (first match), IST. This is the built-in fallback used whenever the
 * admin has not saved `settings.tournament_start_at`. Saving a date in
 * Admin → Settings always overrides it everywhere on the site.
 */
export const TOURNAMENT_START_AT = '2026-12-25T18:00:00+05:30';
export const TOURNAMENT_DATE_DISPLAY = '25 December 2026';
export const TOURNAMENT_DATE_SHORT = '25 Dec 2026';
export const TOURNAMENT_DATE_LABEL = '25 DEC 2026';
export const UPI_ID = 'saidharshan0800@okaxis';
export const UPI_PAYEE_NAME = 'Sai Dharshan';
export const ENTRY_FEE = 149;

export { isValidUpiId };

export function buildUpiLink(squadCode: string): string {
  return buildMinimalUpiLink(squadCode, {
    pa: UPI_ID,
    pn: UPI_PAYEE_NAME,
    am: ENTRY_FEE,
  });
}

export interface PrizeTier {
  rank: string;
  title: string;
  amount: number;
  formatted: string;
  badge: string;
  accent: 'yellow' | 'orange' | 'frost';
}

export interface ScheduleItem {
  phase: string;
  dateLabel: string;
  timeLabel: string;
  details: string;
  status: 'open' | 'tba';
  /** When true the date label follows the admin-configured match day. */
  followMatchDay?: boolean;
  /** When true the time label follows the admin-configured match timings. */
  followMatchTimings?: boolean;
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
    mode: 'Normal Clash Squad (4 vs 4)',
    tagline: 'ICE & EMBER COLLIDE. ONLY ONE SQUAD SURVIVES THE FINAL STAND.',
    region: 'India Server (IST)',

    // Confirmed facts
    registrationDeadline: REGISTRATION_DEADLINE,
    registrationCloseDisplay: '23 December 2026, 23:59 IST',
    entryFeeInr: ENTRY_FEE,
    entryFeeDisplay: `₹${ENTRY_FEE}`,
    upiId: UPI_ID,
    upiPayeeName: UPI_PAYEE_NAME,
    prizePoolInr: 8000,
    prizePoolDisplay: '₹8,000',

    // Confirmed match day (overridable from Admin → Settings)
    tournamentStartAt: TOURNAMENT_START_AT,
    tournamentDateDisplay: TOURNAMENT_DATE_DISPLAY,
    tournamentDateShort: TOURNAMENT_DATE_SHORT,
    matchTimingsDisplay: '25 Dec: 40 matches · 26 Dec: 40 matches · 27 Dec: 20 matches + Finals',

    // Placeholders — update before launch
    squadCapacity: 200, // Built-in fallback; live value comes from settings.max_squads
    slotsFilledPlaceholder: 12, // [PLACEHOLDER: Replace with live Supabase count in backend phase]
    squadCapacityDisplay: '200 Teams (200 Squads)',
    squadSize: {
      starters: 4,
      substitutesMax: 1,
    },

    matchFormat: {
      mode: 'Normal Clash Squad',
      teamSize: '4 vs 4',
      normal: {
        totalRounds: 11,
        winningTarget: 6,
        detail: '11 rounds (first team to win 6 rounds wins the match)',
      },
      finals: {
        totalRounds: 15,
        winningTarget: 8,
        detail: '15 rounds (first team to win 8 rounds wins the match)',
      },
      summary: 'Normal: 11 rounds, first to 6 wins · Finals: 15 rounds, first to 8 wins',
    },

    // Tournament page details
    gameModeDetails: {
      title: 'NORMAL CLASH SQUAD',
      overview:
        '4 vs 4 Normal Clash Squad combat inside Free Fire Custom Rooms. Normal matches are 11 rounds (first to 6 wins). Quarter Final, Semi Final, and Final are 15 rounds (first to 8 wins). Total 200 teams across the tournament.',
      highlights: [
        'Mode: Normal Clash Squad',
        'Team: 4 vs 4',
        'Normal matches: 11 rounds · Winning target: 6 rounds',
        'Quarter Final / Semi Final / Final: 15 rounds · Winning target: 8 rounds',
        'Schedule: 25 Dec – 40 matches · 26 Dec – 40 matches · 27 Dec – 20 matches + Finals',
      ],
    },

    formatDetails: {
      title: 'MATCH FORMAT',
      badge: 'OFFICIAL FORMAT',
      overview:
        'Normal matches: first team to win 6 rounds wins. Quarter Final, Semi Final, and Final: first team to win 8 rounds wins.',
      specs: [
        { label: 'MODE', value: 'Normal Clash Squad' },
        { label: 'TEAM', value: '4 vs 4' },
        {
          label: 'NORMAL MATCHES',
          value: '11 rounds · Target: 6 rounds',
        },
        {
          label: 'QUARTER / SEMI / FINAL',
          value: '15 rounds · Target: 8 rounds',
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
          'Pay ₹149 by UPI QR to Velom Visuals and submit your 12-digit UTR before {deadline}.',
      },
    ],
  },

  schedule: [
    {
      phase: 'SQUAD REGISTRATION WINDOW',
      dateLabel: 'OPEN NOW – 23 DEC 2026',
      timeLabel: 'Closes 23:59 IST',
      details:
        'Register roster + pay ₹149 via UPI QR and submit your 12-digit UTR to lock your slot. Total 200 teams.',
      status: 'open',
    },
    {
      phase: 'DAY 1 — MATCHES',
      dateLabel: '25 DEC 2026',
      timeLabel: '40 matches',
      details: '40 matches scheduled. Room IDs & passwords shared 10–15 minutes before match start.',
      status: 'tba',
      followMatchDay: false,
      followMatchTimings: false,
    },
    {
      phase: 'DAY 2 — MATCHES',
      dateLabel: '26 DEC 2026',
      timeLabel: '40 matches',
      details: '40 matches scheduled. Qualified teams advance as per bracket.',
      status: 'tba',
      followMatchDay: false,
      followMatchTimings: false,
    },
    {
      phase: 'DAY 3 — MATCHES & FINALS',
      dateLabel: '27 DEC 2026',
      timeLabel: '20 matches + Finals',
      details:
        '20 matches scheduled. Quarter Final, Semi Final, and Final will be played on 27th December.',
      status: 'tba',
      followMatchDay: false,
      followMatchTimings: false,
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
      description: 'Join the WhatsApp captain lobby for room codes & timings.',
    },
  ],

  rulesLastUpdated: '13 December 2026',
  legalLastUpdated: '13 December 2026 (DRAFT)',
  maintenanceMode: import.meta.env.VITE_MAINTENANCE_MODE === 'true',

  rules: [
    'Only registered players allowed.',
    'No hacks, cheats or scripts.',
    'No bug abuse.',
    'No team switching.',
    'No intentional disconnect.',
    'No abusive language.',
    'No outside assistance.',
    'Players must join on time.',
    'Only team captains can communicate with organizers regarding disputes.',
    'Screenshot proof must be provided for complaints.',
    'Any cheating will result in disqualification.',
    "Organizer's decision is final.",
  ] as readonly string[],

  rulesMeta: {
    closingNote: 'Follow all rules. Play fair and respect every team.',
    signOff: 'All the best teams!',
  },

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
    whatsappUrl: 'https://chat.whatsapp.com/GjrFesZ9MVa5QvKZyUii4n',
    whatsappLabel: 'RAGNAROK Captains WhatsApp Group',
    discordUrl: '',
    discordLabel: 'Discord (not used)',
    youtubeUrl: 'https://youtube.com/@velomvisuals?si=qSp4Ush1l0vchAZw',
    youtubeLabel: 'Velom Visuals YouTube',
    youtubeLiveEmbedId: '', // [PLACEHOLDER: Set YouTube Video/Live ID e.g. 'jfKfPfyJRdk' to activate embed]
    youtubeStreamStartISO: '2026-12-25T18:00:00+05:30', // Live broadcast starts on match day (IST)
    instagramUrl: 'https://www.instagram.com/velomvisuals?gwpx=dDN5bzAyYWs0YXB4',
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
