import { useCallback, useEffect, useMemo, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { Crown, Flame, GitBranch, Radio, RefreshCw, Trophy } from 'lucide-react';
import { PageHero } from '../components/layout/PageHero';
import { PageTransition } from '../components/layout/PageTransition';
import { PageMeta } from '../components/seo/PageMeta';
import { Badge, Card, ScrollReveal, SectionHeading } from '../components/ui';
import { EVENT_CONFIG } from '../config/event';
import { supabase } from '../lib/supabase';

interface PublicMatch {
  id: string;
  round: string;
  match_order: number;
  status: 'scheduled' | 'live' | 'completed';
  squad_a: string | null;
  squad_a_name: string | null;
  squad_a_code: string | null;
  squad_b: string | null;
  squad_b_name: string | null;
  squad_b_code: string | null;
  winner: string | null;
  winner_name: string | null;
  squad_a_kills: number;
  squad_b_kills: number;
  scheduled_at: string | null;
}

interface StandingsRow {
  squad_id: string;
  squad_code: string;
  squad_name: string;
  matches_played: number;
  wins: number;
  losses: number;
  kills: number;
  points: number;
}

const SAMPLE_BRACKET: PublicMatch[] = [
  {
    id: 'qf-1',
    round: 'QUARTERFINALS',
    match_order: 1,
    status: 'completed',
    squad_a: 's1',
    squad_a_name: 'FROSTBITE [PLACEHOLDER]',
    squad_a_code: 'RGN-DEMO1',
    squad_b: 's2',
    squad_b_name: 'VALKYRIE X [PLACEHOLDER]',
    squad_b_code: 'RGN-DEMO2',
    winner: 's1',
    winner_name: 'FROSTBITE [PLACEHOLDER]',
    squad_a_kills: 14,
    squad_b_kills: 9,
    scheduled_at: null,
  },
  {
    id: 'qf-2',
    round: 'QUARTERFINALS',
    match_order: 2,
    status: 'completed',
    squad_a: 's3',
    squad_a_name: 'FENRIR CLAN [PLACEHOLDER]',
    squad_a_code: 'RGN-DEMO3',
    squad_b: 's4',
    squad_b_name: 'EMBER VANGUARD [PLACEHOLDER]',
    squad_b_code: 'RGN-DEMO4',
    winner: 's4',
    winner_name: 'EMBER VANGUARD [PLACEHOLDER]',
    squad_a_kills: 8,
    squad_b_kills: 15,
    scheduled_at: null,
  },
  {
    id: 'sf-1',
    round: 'SEMIFINALS',
    match_order: 1,
    status: 'live',
    squad_a: 's1',
    squad_a_name: 'FROSTBITE [PLACEHOLDER]',
    squad_a_code: 'RGN-DEMO1',
    squad_b: 's4',
    squad_b_name: 'EMBER VANGUARD [PLACEHOLDER]',
    squad_b_code: 'RGN-DEMO4',
    winner: null,
    winner_name: null,
    squad_a_kills: 0,
    squad_b_kills: 0,
    scheduled_at: null,
  },
  {
    id: 'gf-1',
    round: 'GRAND FINAL',
    match_order: 1,
    status: 'scheduled',
    squad_a: null,
    squad_a_name: 'TBD — SEMIFINAL 1 WINNER',
    squad_a_code: null,
    squad_b: null,
    squad_b_name: 'TBD — SEMIFINAL 2 WINNER',
    squad_b_code: null,
    winner: null,
    winner_name: null,
    squad_a_kills: 0,
    squad_b_kills: 0,
    scheduled_at: null,
  },
];

const SAMPLE_STANDINGS: StandingsRow[] = [
  {
    squad_id: 's4',
    squad_code: 'RGN-DEMO4',
    squad_name: 'EMBER VANGUARD [PLACEHOLDER]',
    matches_played: 1,
    wins: 1,
    losses: 0,
    kills: 15,
    points: 18,
  },
  {
    squad_id: 's1',
    squad_code: 'RGN-DEMO1',
    squad_name: 'FROSTBITE [PLACEHOLDER]',
    matches_played: 1,
    wins: 1,
    losses: 0,
    kills: 14,
    points: 17,
  },
  {
    squad_id: 's2',
    squad_code: 'RGN-DEMO2',
    squad_name: 'VALKYRIE X [PLACEHOLDER]',
    matches_played: 1,
    wins: 0,
    losses: 1,
    kills: 9,
    points: 9,
  },
  {
    squad_id: 's3',
    squad_code: 'RGN-DEMO3',
    squad_name: 'FENRIR CLAN [PLACEHOLDER]',
    matches_played: 1,
    wins: 0,
    losses: 1,
    kills: 8,
    points: 8,
  },
];

export function LeaderboardPage() {
  const prefersReducedMotion = useReducedMotion();
  const [matches, setMatches] = useState<PublicMatch[]>([]);
  const [standings, setStandings] = useState<StandingsRow[]>([]);
  const [usingPreview, setUsingPreview] = useState(true);
  const [realtimeLive, setRealtimeLive] = useState(false);
  const [dataState, setDataState] = useState<'loading' | 'ready' | 'error'>('loading');

  const loadData = useCallback(async () => {
    if (!supabase) {
      setMatches(SAMPLE_BRACKET);
      setStandings(SAMPLE_STANDINGS);
      setUsingPreview(true);
      setDataState('ready');
      return;
    }

    try {
      const [matchRes, leaderRes] = await Promise.all([
        supabase.from('public_match_schedule').select('*'),
        supabase.from('leaderboard').select('*'),
      ]);

      if (matchRes.error && leaderRes.error) {
        setMatches(SAMPLE_BRACKET);
        setStandings(SAMPLE_STANDINGS);
        setUsingPreview(true);
        setDataState('error');
        return;
      }

      const liveMatches = (matchRes.data as PublicMatch[] | null) ?? [];
      const liveStandings = (leaderRes.data as StandingsRow[] | null) ?? [];

      setMatches(liveMatches);
      setStandings(liveStandings);
      setUsingPreview(false);
      setDataState('ready');
    } catch {
      setMatches(SAMPLE_BRACKET);
      setStandings(SAMPLE_STANDINGS);
      setUsingPreview(true);
      setDataState('error');
    }
  }, []);

  useEffect(() => {
    const initial = window.setTimeout(() => {
      void loadData();
    }, 0);

    const client = supabase;
    if (!client) {
      return () => window.clearTimeout(initial);
    }

    const channel = client
      .channel('leaderboard-realtime')
      .on('broadcast', { event: 'bracket_updated' }, () => {
        void loadData();
      })
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'matches' },
        () => {
          void loadData();
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'squads' },
        () => {
          void loadData();
        }
      )
      .subscribe((status) => {
        setRealtimeLive(status === 'SUBSCRIBED');
      });

    return () => {
      window.clearTimeout(initial);
      client.removeChannel(channel);
    };
  }, [loadData]);

  // Group bracket matches by round in canonical knockout order
  const rounds = useMemo(() => {
    const ROUND_ORDER = [
      'ROUND OF 32',
      'ROUND OF 16',
      'QUARTERFINALS',
      'QUARTER-FINALS',
      'SEMIFINALS',
      'SEMI-FINALS',
      'GRAND FINAL',
      'FINAL',
    ];
    const map = new Map<string, PublicMatch[]>();
    for (const m of matches) {
      const key = m.round.toUpperCase();
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(m);
    }
    for (const list of map.values()) {
      list.sort((a, b) => a.match_order - b.match_order);
    }
    return Array.from(map.entries()).sort(([a], [b]) => {
      const idxA = ROUND_ORDER.indexOf(a);
      const idxB = ROUND_ORDER.indexOf(b);
      if (idxA === -1 && idxB === -1) return a.localeCompare(b);
      if (idxA === -1) return 1;
      if (idxB === -1) return -1;
      return idxA - idxB;
    });
  }, [matches]);

  // Derive Hall of Legends podium after Grand Final if completed
  const podiumNames = useMemo(() => {
    if (usingPreview) {
      return {
        first: 'TO BE CROWNED',
        second: 'TO BE CROWNED',
        third: 'TO BE CROWNED',
      };
    }

    const finalMatch = matches.find(
      (m) =>
        m.round.toLowerCase().includes('final') &&
        !m.round.toLowerCase().includes('semi') &&
        !m.round.toLowerCase().includes('quarter') &&
        m.winner
    );

    if (!finalMatch) {
      return {
        first: 'TO BE CROWNED',
        second: 'TO BE CROWNED',
        third: 'TO BE CROWNED',
      };
    }

    const first = finalMatch.winner_name ?? 'CHAMPION';
    const second =
      finalMatch.winner === finalMatch.squad_a
        ? finalMatch.squad_b_name ?? 'RUNNER-UP'
        : finalMatch.squad_a_name ?? 'RUNNER-UP';
    const thirdRow = standings.find(
      (s) => s.squad_name !== first && s.squad_name !== second
    );

    return {
      first,
      second,
      third: thirdRow?.squad_name ?? 'TO BE CROWNED',
    };
  }, [matches, standings, usingPreview]);

  return (
    <PageTransition>
      <PageMeta
        title="Leaderboard & Bracket"
        description="Live knockout bracket, squad standings, and Hall of Legends podium for RAGNAROK – THE LAST STAND."
        path="/leaderboard"
      />
      <PageHero
        image={EVENT_CONFIG.assets.runeArena}
        imageAlt="RAGNAROK Leaderboard Arena"
        overlayOpacity={0.84}
        badges={
          <>
            <Badge variant={realtimeLive ? 'live' : 'neutral'}>
              <Radio className="h-3 w-3" />
              {realtimeLive ? 'Live updates' : 'Syncing'}
            </Badge>
            {usingPreview && <Badge variant="neutral">Preview data</Badge>}
          </>
        }
        title="Leaderboard"
        description="Live knockout bracket, squad standings and the Hall of Legends podium, updated as results are verified."
      />

      {dataState === 'error' && (
        <div className="relative z-20 border-b border-amber-500/20 bg-amber-500/[0.06]">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-3 px-4 py-3 text-xs leading-relaxed text-amber-100 sm:px-6 lg:px-8">
            <p className="min-w-0 flex-1">
              Live standings are temporarily unavailable. The bracket below is preview data, not
              official results.
            </p>
            <button
              type="button"
              onClick={() => {
                setDataState('loading');
                void loadData();
              }}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-amber-300/30 bg-amber-300/10 px-3 text-[11px] font-semibold tracking-[0.06em] text-amber-100 uppercase transition-colors hover:bg-amber-300/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/70"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Retry
            </button>
          </div>
        </div>
      )}

      {/* 1. Animated Bracket View */}
      <section className="relative z-20 py-14 sm:py-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <ScrollReveal>
            <SectionHeading
              eyebrow="Knockout progression"
              title="Tournament"
              highlight="bracket"
              subtitle="Winners advance automatically as each round is completed."
              icon={<GitBranch className="h-3.5 w-3.5" />}
            />
          </ScrollReveal>

          <p className="mt-3 text-[11px] text-muted md:hidden" aria-hidden="true">
            Swipe horizontally to see every round →
          </p>

          <div className="no-scrollbar mt-4 -mx-4 overflow-x-auto px-4 pb-4 sm:mx-0 sm:mt-10 sm:px-0">
            {dataState !== 'loading' && rounds.length === 0 ? (
              <Card className="p-8 text-center">
                <p className="text-sm font-medium text-white">Nothing here yet</p>
                <p className="mt-1 text-xs text-zinc-400">
                  Tournament fixtures will appear here once the bracket is seeded.
                </p>
              </Card>
            ) : (
            <div
              className="grid min-w-[680px] gap-5"
              style={{
                gridTemplateColumns: `repeat(${Math.max(1, rounds.length)}, minmax(240px, 1fr))`,
              }}
            >
              {rounds.map(([roundName, roundMatches], colIdx) => (
                <div key={roundName} className="space-y-3">
                  <div className="border-b border-white/[0.08] pb-2 text-[11px] font-semibold tracking-[0.14em] text-muted uppercase">
                    {roundName}
                  </div>

                  <div className="flex flex-col justify-around gap-5">
                    {roundMatches.map((m, matchIdx) => {
                      const squadAWon = Boolean(m.winner && m.winner === m.squad_a);
                      const squadBWon = Boolean(m.winner && m.winner === m.squad_b);

                      return (
                        <motion.div
                          key={m.id}
                          initial={prefersReducedMotion ? undefined : { opacity: 0, x: -16 }}
                          whileInView={prefersReducedMotion ? undefined : { opacity: 1, x: 0 }}
                          viewport={{ once: true, amount: 0.2 }}
                          transition={{
                            duration: 0.4,
                            delay: colIdx * 0.1 + matchIdx * 0.06,
                          }}
                          className={`rounded-xl border bg-[#0F1116] p-4 ${
                            m.status === 'live'
                              ? 'border-[#FF5A1F]/50 shadow-[0_0_0_1px_rgba(255,90,31,0.15)]'
                              : m.winner
                                ? 'border-white/15'
                                : 'border-white/[0.07]'
                          }`}
                        >
                          <div className="mb-3 flex items-center justify-between text-[10px] font-medium tracking-[0.12em] text-muted uppercase">
                            <span>Match #{m.match_order}</span>
                            {m.status === 'live' ? (
                              <Badge variant="live">Live</Badge>
                            ) : m.status === 'completed' ? (
                              <Badge variant="yellow">Final</Badge>
                            ) : (
                              <Badge variant="neutral">Scheduled</Badge>
                            )}
                          </div>

                          {/* Squad A */}
                          <div
                            className={`flex items-center justify-between rounded-lg border px-3 py-2 text-xs font-medium ${
                              squadAWon
                                ? 'border-[#FFE600]/30 bg-[#FFE600]/10 text-[#FFE600]'
                                : 'border-white/[0.07] bg-white/[0.02] text-zinc-300'
                            }`}
                          >
                            <span className="truncate">{m.squad_a_name || 'TBD'}</span>
                            {squadAWon && (
                              <Crown className="ml-2 h-3.5 w-3.5 shrink-0 text-[#FFE600]" />
                            )}
                          </div>

                          {/* Squad B */}
                          <div
                            className={`mt-2 flex items-center justify-between rounded-lg border px-3 py-2 text-xs font-medium ${
                              squadBWon
                                ? 'border-[#FFE600]/30 bg-[#FFE600]/10 text-[#FFE600]'
                                : 'border-white/[0.07] bg-white/[0.02] text-zinc-300'
                            }`}
                          >
                            <span className="truncate">{m.squad_b_name || 'TBD'}</span>
                            {squadBWon && (
                              <Crown className="ml-2 h-3.5 w-3.5 shrink-0 text-[#FFE600]" />
                            )}
                          </div>
                        </motion.div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
            )}
          </div>
        </div>
      </section>

      {/* 2. Standings Table */}
      <section className="relative z-20 border-y border-white/[0.07] bg-[#0B0D12]/70 py-16 sm:py-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <ScrollReveal>
            <SectionHeading
              eyebrow="Overall rankings · 3 pts per win + kills"
              title="Squad"
              highlight="standings"
              icon={<Flame className="h-3.5 w-3.5" />}
            />
          </ScrollReveal>

          <p className="mt-3 text-[11px] text-muted md:hidden" aria-hidden="true">
            Swipe horizontally to see all columns →
          </p>

          <div className="no-scrollbar mt-4 -mx-4 overflow-x-auto border-y border-white/[0.08] bg-[#0F1116] sm:mx-0 sm:mt-8 sm:rounded-xl sm:border">
            <table className="w-full min-w-[600px] text-left text-sm">
              <thead className="border-b border-white/[0.08] text-[11px] font-semibold tracking-[0.12em] text-muted uppercase">
                <tr>
                  <th className="px-5 py-3.5">Rank</th>
                  <th className="px-5 py-3.5">Squad name</th>
                  <th className="px-5 py-3.5 text-center">Played</th>
                  <th className="px-5 py-3.5 text-center">Wins</th>
                  <th className="px-5 py-3.5 text-center">Kills</th>
                  <th className="px-5 py-3.5 text-right">Points</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {dataState === 'loading'
                  ? Array.from({ length: 6 }).map((_, rowIdx) => (
                      <tr key={`skeleton-${rowIdx}`} className="animate-pulse" aria-hidden="true">
                        <td className="px-5 py-4">
                          <div className="h-4 w-6 rounded bg-white/10" />
                        </td>
                        <td className="px-5 py-4">
                          <div className="h-4 w-36 rounded bg-white/10" />
                          <div className="mt-1.5 h-3 w-20 rounded bg-white/[0.07]" />
                        </td>
                        <td className="px-5 py-4">
                          <div className="mx-auto h-4 w-6 rounded bg-white/[0.07]" />
                        </td>
                        <td className="px-5 py-4">
                          <div className="mx-auto h-4 w-6 rounded bg-white/[0.07]" />
                        </td>
                        <td className="px-5 py-4">
                          <div className="mx-auto h-4 w-6 rounded bg-white/[0.07]" />
                        </td>
                        <td className="px-5 py-4">
                          <div className="ml-auto h-4 w-8 rounded bg-white/10" />
                        </td>
                      </tr>
                    ))
                  : standings.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-5 py-10 text-center text-sm text-muted">
                        Nothing here yet — confirmed squads and standings will appear once
                        registrations are verified.
                      </td>
                    </tr>
                  ) : standings.map((row, idx) => (
                  <tr key={row.squad_id} className="transition hover:bg-white/[0.03]">
                    <td className="px-5 py-4 font-stat text-lg text-muted">
                      {String(idx + 1).padStart(2, '0')}
                    </td>
                    <td className="px-5 py-4">
                      <div className="font-medium text-white">{row.squad_name}</div>
                      <div className="mt-0.5 font-mono text-[11px] text-muted-dim">
                        {row.squad_code}
                      </div>
                    </td>
                    <td className="px-5 py-4 text-center text-zinc-400">{row.matches_played}</td>
                    <td className="px-5 py-4 text-center font-medium text-white">{row.wins}</td>
                    <td className="px-5 py-4 text-center text-zinc-400">{row.kills}</td>
                    <td className="px-5 py-4 text-right font-stat text-xl text-[#FFE600]">
                      {row.points}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* 3. Winners Podium (Hall of Legends) */}
      <section className="relative z-20 py-16 sm:py-24">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <ScrollReveal>
            <SectionHeading
              align="center"
              eyebrow="Hall of legends"
              title="Winners"
              highlight="podium"
              subtitle="Finalists claim the ₹8,000 RAGNAROK prize pool after Grand Finals verification."
              icon={<Trophy className="h-3.5 w-3.5" />}
            />
          </ScrollReveal>

          <div className="mt-12 grid items-end gap-5 md:grid-cols-3">
            {/* 2nd Place (Left) */}
            <ScrollReveal delay={0.08} className="order-2 md:order-1">
              <Card glow="orange" className="text-center md:min-h-[260px]">
                <Badge variant="orange">{EVENT_CONFIG.prizes[1].rank}</Badge>
                <div className="font-stat mt-4 text-4xl text-[#FF8A5C]">
                  {EVENT_CONFIG.prizes[1].formatted}
                </div>
                <div className="font-heading mt-4 text-lg font-semibold text-white">
                  {podiumNames.second}
                </div>
                <div className="mt-1 text-xs text-muted">
                  {EVENT_CONFIG.prizes[1].title}
                </div>
              </Card>
            </ScrollReveal>

            {/* 1st Place (Center Elevated) */}
            <ScrollReveal className="order-1 md:order-2">
              <Card
                glow="yellow"
                className="border-[#FFE600]/40 bg-[#FFE600]/[0.04] py-10 text-center md:min-h-[320px]"
              >
                <Crown className="mx-auto h-9 w-9 text-[#FFE600]" />
                <div className="mt-3 flex justify-center">
                  <Badge variant="yellow">{EVENT_CONFIG.prizes[0].rank}</Badge>
                </div>
                <div className="font-stat mt-4 text-5xl text-[#FFE600] sm:text-6xl">
                  {EVENT_CONFIG.prizes[0].formatted}
                </div>
                <div className="font-heading mt-4 text-xl font-semibold text-white">
                  {podiumNames.first}
                </div>
                <div className="mt-1 text-xs text-zinc-400">
                  {EVENT_CONFIG.prizes[0].title}
                </div>
              </Card>
            </ScrollReveal>

            {/* 3rd Place (Right) */}
            <ScrollReveal delay={0.14} className="order-3">
              <Card className="text-center md:min-h-[230px]">
                <Badge variant="frost">{EVENT_CONFIG.prizes[2].rank}</Badge>
                <div className="font-stat mt-4 text-4xl text-white">
                  {EVENT_CONFIG.prizes[2].formatted}
                </div>
                <div className="font-heading mt-4 text-lg font-semibold text-white">
                  {podiumNames.third}
                </div>
                <div className="mt-1 text-xs text-muted">
                  {EVENT_CONFIG.prizes[2].title}
                </div>
              </Card>
            </ScrollReveal>
          </div>
        </div>
      </section>
    </PageTransition>
  );
}
