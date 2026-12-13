import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import {
  AlertCircle,
  Bell,
  CalendarClock,
  Check,
  Copy,
  ExternalLink,
  KeyRound,
  LogOut,
  Mail,
  Radio,
  ShieldCheck,
  Youtube,
} from 'lucide-react';
import { PageHero } from '../components/layout/PageHero';
import { PageTransition } from '../components/layout/PageTransition';
import { PageMeta } from '../components/seo/PageMeta';
import {
  Badge,
  Card,
  Countdown,
  NeonButton,
  ScrollReveal,
  SectionHeading,
} from '../components/ui';
import { EVENT_CONFIG } from '../config/event';
import { API_ERROR_MESSAGES, ApiError, apiFetch } from '../lib/api';
import { supabase } from '../lib/supabase';

interface AnnouncementRow {
  id: string;
  title: string;
  body: string;
  tag: 'INFO' | 'URGENT' | 'MATCH' | 'RESULT';
  pinned: boolean;
  created_at: string;
}

interface PublicScheduleMatch {
  id: string;
  round: string;
  match_order: number;
  status: 'scheduled' | 'live' | 'completed';
  squad_a_name: string | null;
  squad_b_name: string | null;
  scheduled_at: string | null;
  stream_url: string | null;
}

interface CaptainRoomCredential {
  match_id: string;
  round: string;
  scheduled_at: string | null;
  squad_a_name: string | null;
  squad_b_name: string | null;
  room_id: string | null;
  room_password: string | null;
}

const SAMPLE_ANNOUNCEMENTS: AnnouncementRow[] = [
  {
    id: 'sample-1',
    title: 'WELCOME TO RAGNAROK LIVE ARENA [PLACEHOLDER]',
    body: 'Live match calls, bracket updates, and urgent lobby notices appear here in real time once tournament day begins.',
    tag: 'INFO',
    pinned: true,
    created_at: new Date().toISOString(),
  },
  {
    id: 'sample-2',
    title: 'CAPTAIN CHECK-IN PROTOCOL [PLACEHOLDER]',
    body: 'Verify your squad below with Squad Code + Captain Email Magic Link 30 minutes before your match to unlock your Custom Room ID & Password.',
    tag: 'MATCH',
    pinned: false,
    created_at: new Date(Date.now() - 3600_000).toISOString(),
  },
];

function extractYoutubeId(raw: string | null | undefined): string {
  const val = (raw ?? '').trim();
  if (!val || val.includes('PLACEHOLDER')) return '';
  if (/^[a-zA-Z0-9_-]{11}$/.test(val)) return val;
  try {
    const u = new URL(val);
    if (u.hostname.includes('youtu.be')) {
      return u.pathname.replace('/', '').slice(0, 11);
    }
    const v = u.searchParams.get('v');
    if (v) return v;
    const parts = u.pathname.split('/').filter(Boolean);
    const liveIdx = parts.findIndex((p) => p === 'live' || p === 'embed');
    if (liveIdx >= 0 && parts[liveIdx + 1]) return parts[liveIdx + 1];
  } catch {
    return '';
  }
  return '';
}

export function LiveArenaPage() {
  const [announcements, setAnnouncements] = useState<AnnouncementRow[]>([]);
  const [matches, setMatches] = useState<PublicScheduleMatch[]>([]);
  const [adminStreamUrl, setAdminStreamUrl] = useState<string | null>(null);
  const [usingSampleFeed, setUsingSampleFeed] = useState(true);
  const [feedState, setFeedState] = useState<'loading' | 'ready' | 'error'>('loading');

  // Supabase Auth session for captain room credentials (email magic link only)
  const [session, setSession] = useState<Session | null>(null);
  const [squadCode, setSquadCode] = useState('');
  const [captainEmail, setCaptainEmail] = useState('');
  const [authLoading, setAuthLoading] = useState(false);
  const [cooldownSeconds, setCooldownSeconds] = useState(0);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [sessionExpired, setSessionExpired] = useState(false);
  const hadVaultSessionRef = useRef(false);
  const manualSignOutRef = useRef(false);

  const [roomCreds, setRoomCreds] = useState<CaptainRoomCredential[]>([]);
  const [credsLoading, setCredsLoading] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const resolvedYoutubeId =
    extractYoutubeId(adminStreamUrl) || extractYoutubeId(EVENT_CONFIG.links.youtubeLiveEmbedId);
  const hasLiveYoutubeId = Boolean(resolvedYoutubeId);

  const loadPublicArena = useCallback(async () => {
    if (!supabase) {
      setAnnouncements(SAMPLE_ANNOUNCEMENTS);
      setMatches([]);
      setUsingSampleFeed(true);
      setFeedState('ready');
      return;
    }

    try {
      const [annRes, matchRes, setRes] = await Promise.all([
        supabase
          .from('announcements')
          .select('*')
          .order('pinned', { ascending: false })
          .order('created_at', { ascending: false }),
        supabase.from('public_match_schedule').select('*'),
        supabase.from('public_settings').select('stream_url').maybeSingle(),
      ]);

      if (annRes.error && matchRes.error) {
        setAnnouncements(SAMPLE_ANNOUNCEMENTS);
        setMatches([]);
        setUsingSampleFeed(true);
        setFeedState('error');
        return;
      }

      const annData = (annRes.data as AnnouncementRow[] | null) ?? [];
      const matchData = (matchRes.data as PublicScheduleMatch[] | null) ?? [];
      const settingsData = setRes.data as { stream_url?: string | null } | null;

      if (settingsData?.stream_url !== undefined) {
        setAdminStreamUrl(settingsData.stream_url ?? null);
      }

      if (annData.length === 0) {
        setAnnouncements([]);
        setUsingSampleFeed(false);
      } else {
        setAnnouncements(annData);
        setUsingSampleFeed(false);
      }
      setMatches(matchData);
      setFeedState('ready');
    } catch {
      setAnnouncements(SAMPLE_ANNOUNCEMENTS);
      setMatches([]);
      setUsingSampleFeed(true);
      setFeedState('error');
    }
  }, []);

  const loadCaptainCredentials = useCallback(async (activeSession: Session | null) => {
    if (!supabase || !activeSession) {
      setRoomCreds([]);
      return;
    }
    setCredsLoading(true);
    try {
      const { data, error } = await supabase.rpc('get_my_match_room_credentials');
      if (!error && Array.isArray(data)) {
        setRoomCreds(data as CaptainRoomCredential[]);
      }
    } finally {
      setCredsLoading(false);
    }
  }, []);

  useEffect(() => {
    const initial = window.setTimeout(() => {
      void loadPublicArena();
    }, 0);

    const client = supabase;
    if (!client) {
      return () => window.clearTimeout(initial);
    }

    client.auth.getSession().then(({ data }) => {
      setSession(data.session);
      if (data.session) {
        hadVaultSessionRef.current = true;
        setSessionExpired(false);
      }
      loadCaptainCredentials(data.session);
    });

    const { data: authListener } = client.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      if (nextSession) {
        hadVaultSessionRef.current = true;
        setSessionExpired(false);
      } else {
        if (hadVaultSessionRef.current && !manualSignOutRef.current) {
          setSessionExpired(true);
        }
        hadVaultSessionRef.current = false;
        manualSignOutRef.current = false;
      }
      loadCaptainCredentials(nextSession);
    });

    const channel = client
      .channel('live-arena-realtime')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'announcements' },
        () => {
          void loadPublicArena();
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'matches' },
        () => {
          void loadPublicArena();
        }
      )
      .subscribe();

    return () => {
      window.clearTimeout(initial);
      authListener.subscription.unsubscribe();
      client.removeChannel(channel);
    };
  }, [loadPublicArena, loadCaptainCredentials]);

  useEffect(() => {
    if (cooldownSeconds <= 0) return;
    const timer = window.setInterval(() => {
      setCooldownSeconds((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldownSeconds]);

  const todaysMatches = useMemo(() => {
    const todayIst = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
    const filtered = matches.filter((m) => {
      if (!m.scheduled_at) return false;
      const matchDay = new Date(m.scheduled_at).toLocaleDateString('en-CA', {
        timeZone: 'Asia/Kolkata',
      });
      return matchDay === todayIst;
    });
    return filtered.length > 0 ? filtered : matches.slice(0, 6);
  }, [matches]);

  const NOT_LINKED_ERROR =
    "This email isn't linked to a confirmed squad. Use the captain email you registered with, or contact us on WhatsApp.";

  const handleSendMagicLink = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthNotice(null);
    setSessionExpired(false);

    if (!supabase) {
      setAuthError('Authentication is not configured.');
      return;
    }

    setAuthLoading(true);
    try {
      const verifyData = await apiFetch<{
        ok: boolean;
        method: string;
        target: string;
        squadName: string;
      }>('/api/live/captain-auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          squadCode: squadCode.trim().toUpperCase(),
          email: captainEmail.trim(),
        }),
      });

      const siteUrl = (
        (import.meta.env.VITE_SITE_URL as string | undefined) || window.location.origin
      ).replace(/\/+$/, '');

      const { error: linkErr } = await supabase.auth.signInWithOtp({
        email: verifyData.target,
        options: {
          shouldCreateUser: false,
          emailRedirectTo: `${siteUrl}/live`,
        },
      });
      if (linkErr) {
        const msg = linkErr.message.toLowerCase();
        if (
          msg.includes('signup') ||
          msg.includes('signups') ||
          msg.includes('not found') ||
          msg.includes('user') ||
          msg.includes('otp')
        ) {
          throw new Error(NOT_LINKED_ERROR);
        }
        throw linkErr;
      }
      setCooldownSeconds(60);
      setAuthNotice('Link sent — check your inbox (and spam folder)');
    } catch (err) {
      if (err instanceof ApiError) {
        setAuthError(
          err.status === 404 || err.status === 403 ? NOT_LINKED_ERROR : err.message
        );
      } else if (err instanceof Error && err.message === NOT_LINKED_ERROR) {
        setAuthError(NOT_LINKED_ERROR);
      } else {
        setAuthError(API_ERROR_MESSAGES.UNREACHABLE);
      }
    } finally {
      setAuthLoading(false);
    }
  };

  const handleCopy = async (key: string, value: string) => {
    await navigator.clipboard.writeText(value);
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey(null), 2000);
  };

  const handleSignOut = async () => {
    if (!supabase) return;
    manualSignOutRef.current = true;
    hadVaultSessionRef.current = false;
    setSessionExpired(false);
    await supabase.auth.signOut();
    setRoomCreds([]);
  };

  return (
    <PageTransition>
      <PageMeta
        title="Live Arena & Captain Vault"
        description="Watch the live YouTube broadcast, follow tournament announcements, and unlock captain-only match room credentials."
        path="/live"
        noIndex={Boolean(session)}
      />

      <PageHero
        image={EVENT_CONFIG.assets.runeArena}
        imageAlt="RAGNAROK Live Arena"
        overlayOpacity={0.86}
        badges={
          <Badge variant="live">
            <Radio className="h-3 w-3" />
            Live arena
          </Badge>
        }
        title="Broadcast &"
        highlight="captain vault"
        description="Watch the live stream, follow tournament announcements and unlock captain-only match room credentials."
      />

      {/* 1. YouTube Live Embed or Stream Starts Soon */}
      <section className="relative z-20 py-10 sm:py-14">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <ScrollReveal>
            <Card className="overflow-hidden p-0">
              {hasLiveYoutubeId ? (
                <div className="aspect-video w-full bg-black">
                  <iframe
                    className="h-full w-full"
                    src={`https://www.youtube-nocookie.com/embed/${resolvedYoutubeId}?rel=0`}
                    title="RAGNAROK – THE LAST STAND Live Stream"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                  />
                </div>
              ) : (
                <div className="bg-gradient-to-br from-[#0B1620] via-[#0F1116] to-[#170D08] px-6 py-12 text-center sm:px-12 sm:py-16">
                  <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full border border-white/10 bg-white/[0.04]">
                    <Youtube className="h-7 w-7 text-[#FF5A1F]" />
                  </div>

                  <div className="mt-4 flex justify-center">
                    <Badge variant="yellow">Stream starts soon</Badge>
                  </div>

                  <h2 className="font-heading mt-4 text-2xl font-semibold tracking-tight text-white sm:text-3xl">
                    Official broadcast standby
                  </h2>
                  <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-zinc-400">
                    The Velom Visuals YouTube Live feed will appear here as soon as the arena goes
                    live.
                  </p>

                  <div className="mx-auto mt-6 max-w-md">
                    <Countdown deadline={EVENT_CONFIG.links.youtubeStreamStartISO} compact />
                  </div>

                  <div className="mt-7 flex justify-center">
                    <NeonButton
                      href={EVENT_CONFIG.links.youtubeUrl}
                      target="_blank"
                      rel="noreferrer"
                      variant="secondary"
                      size="md"
                    >
                      Subscribe on YouTube
                      <ExternalLink className="h-4 w-4" />
                    </NeonButton>
                  </div>
                </div>
              )}
            </Card>
          </ScrollReveal>
        </div>
      </section>

      {/* 2. Announcements Feed + Today's Matches */}
      <section className="relative z-20 py-10 sm:py-14">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="grid gap-8 lg:grid-cols-12">
            {/* Announcements Feed */}
            <div className="lg:col-span-6">
              <SectionHeading
                eyebrow={usingSampleFeed ? 'Preview feed' : 'Realtime feed'}
                title="Arena"
                highlight="announcements"
                icon={<Bell className="h-3.5 w-3.5" />}
              />

              <div className="mt-6 space-y-3" aria-busy={feedState === 'loading'}>
                {feedState === 'loading' ? (
                  [0, 1, 2].map((i) => (
                    <Card key={`feed-skeleton-${i}`} className="animate-pulse p-5" aria-hidden="true">
                      <div className="flex items-center justify-between gap-2">
                        <div className="h-5 w-16 rounded-full bg-white/10" />
                        <div className="h-3 w-28 rounded bg-white/[0.07]" />
                      </div>
                      <div className="mt-4 h-4 w-3/4 rounded bg-white/10" />
                      <div className="mt-2 h-3 w-full rounded bg-white/[0.07]" />
                      <div className="mt-1.5 h-3 w-5/6 rounded bg-white/[0.07]" />
                    </Card>
                  ))
                ) : announcements.length === 0 ? (
                  <Card className="p-6 text-center">
                    <p className="text-sm font-medium text-white">Nothing here yet</p>
                    <p className="mt-1 text-xs leading-relaxed text-zinc-400">
                      Live tournament announcements will appear here once organizers post an
                      update.
                    </p>
                  </Card>
                ) : (
                  announcements.map((item) => (
                    <Card
                      key={item.id}
                      glow={item.pinned || item.tag === 'URGENT' ? 'orange' : 'none'}
                      className="p-5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <Badge
                          variant={
                            item.tag === 'URGENT'
                              ? 'orange'
                              : item.tag === 'RESULT'
                                ? 'yellow'
                                : item.tag === 'MATCH'
                                  ? 'live'
                                  : 'frost'
                          }
                        >
                          {item.tag}
                        </Badge>
                        <span className="text-[11px] text-muted">
                          {new Date(item.created_at).toLocaleString('en-IN', {
                            timeZone: 'Asia/Kolkata',
                            dateStyle: 'medium',
                            timeStyle: 'short',
                          })}
                        </span>
                      </div>

                      <h3 className="font-heading mt-3 text-base font-semibold text-white">
                        {item.title}
                      </h3>
                      <p className="mt-1.5 text-sm leading-relaxed text-zinc-400">{item.body}</p>
                    </Card>
                  ))
                )}
              </div>
            </div>

            {/* Today's Matches List */}
            <div className="lg:col-span-6">
              <SectionHeading
                eyebrow="Public schedule"
                title="Today's"
                highlight="matches"
                icon={<CalendarClock className="h-3.5 w-3.5" />}
              />

              <div className="mt-6 space-y-3">
                {todaysMatches.length === 0 ? (
                  <Card className="p-6 text-center">
                    <p className="text-sm font-medium text-white">Nothing here yet</p>
                    <p className="mt-1 text-xs leading-relaxed text-zinc-400">
                      No matches scheduled yet. Matches will appear here automatically once
                      brackets are published.
                    </p>
                  </Card>
                ) : (
                  todaysMatches.map((m) => (
                    <Card key={m.id} glow={m.status === 'live' ? 'yellow' : 'none'} className="p-5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-medium tracking-[0.1em] text-muted uppercase">
                          {m.round} · Match #{m.match_order}
                        </span>
                        <Badge
                          variant={
                            m.status === 'live'
                              ? 'live'
                              : m.status === 'completed'
                                ? 'yellow'
                                : 'neutral'
                          }
                        >
                          {m.status}
                        </Badge>
                      </div>

                      <div className="font-heading mt-3 text-lg font-semibold text-white">
                        {m.squad_a_name || 'TBD'} <span className="text-muted-dim">vs</span>{' '}
                        {m.squad_b_name || 'TBD'}
                      </div>

                      <div className="mt-1.5 text-xs text-muted">
                        {m.scheduled_at
                          ? new Date(m.scheduled_at).toLocaleString('en-IN', {
                              timeZone: 'Asia/Kolkata',
                              dateStyle: 'medium',
                              timeStyle: 'short',
                            }) + ' IST'
                          : 'Time TBA'}
                      </div>
                    </Card>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 3. Match Room Credentials Vault (Captains Only via Supabase Auth) */}
      <section className="relative z-20 py-12 pb-24 sm:py-16 sm:pb-28">
        <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
          <Card className="p-6 sm:p-8">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/[0.07] pb-4">
              <div>
                <Badge variant="yellow">Captain-only vault</Badge>
                <h2 className="font-heading mt-3 text-2xl font-semibold tracking-tight text-white sm:text-3xl">
                  Match room credentials
                </h2>
                <p className="mt-1.5 max-w-xl text-xs leading-relaxed text-zinc-400 sm:text-sm">
                  Room ID &amp; password are never exposed in public queries. Only verified
                  captains of the two squads in a match can unlock them via Supabase Auth.
                </p>
              </div>

              {session && (
                <NeonButton onClick={handleSignOut} variant="secondary" size="sm">
                  <LogOut className="h-3.5 w-3.5" />
                  Sign out
                </NeonButton>
              )}
            </div>

            {session ? (
              <div className="mt-6 space-y-4">
                <div className="flex items-center gap-2 text-xs font-medium text-emerald-300">
                  <ShieldCheck className="h-4 w-4" />
                  <span>Authenticated as {session.user.email || session.user.phone}</span>
                </div>

                {credsLoading ? (
                  <div className="py-6 text-center text-sm text-muted">
                    Checking your squad&apos;s match assignments…
                  </div>
                ) : roomCreds.length === 0 ? (
                  <div className="rounded-lg border border-white/[0.07] bg-white/[0.02] p-5 text-sm leading-relaxed text-zinc-400">
                    No active match room credentials are assigned to your squad right now. Check
                    back 15 minutes before your scheduled match.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {roomCreds.map((cred) => (
                      <div
                        key={cred.match_id}
                        className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-4 sm:p-5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[11px] font-semibold tracking-[0.1em] text-zinc-400 uppercase">
                            {cred.round}
                          </span>
                          <span className="text-xs text-muted">
                            {cred.squad_a_name || 'TBD'} vs {cred.squad_b_name || 'TBD'}
                          </span>
                        </div>

                        <div className="mt-4 grid gap-3 sm:grid-cols-2">
                          <div className="flex items-center justify-between rounded-lg border border-white/[0.08] bg-[#0B0D12] px-3.5 py-2.5">
                            <div>
                              <div className="text-[10px] font-medium tracking-[0.1em] text-muted uppercase">
                                Room ID
                              </div>
                              <div className="font-mono text-base font-semibold text-[#FFE600]">
                                {cred.room_id || 'Pending'}
                              </div>
                            </div>
                            {cred.room_id && (
                              <button
                                type="button"
                                onClick={() => handleCopy(`${cred.match_id}-id`, cred.room_id!)}
                                className="rounded-lg p-2 text-zinc-400 transition-colors hover:bg-white/5 hover:text-white"
                                aria-label="Copy Room ID"
                              >
                                {copiedKey === `${cred.match_id}-id` ? (
                                  <Check className="h-4 w-4 text-emerald-400" />
                                ) : (
                                  <Copy className="h-4 w-4" />
                                )}
                              </button>
                            )}
                          </div>

                          <div className="flex items-center justify-between rounded-lg border border-white/[0.08] bg-[#0B0D12] px-3.5 py-2.5">
                            <div>
                              <div className="text-[10px] font-medium tracking-[0.1em] text-muted uppercase">
                                Password
                              </div>
                              <div className="font-mono text-base font-semibold text-white">
                                {cred.room_password || 'Pending'}
                              </div>
                            </div>
                            {cred.room_password && (
                              <button
                                type="button"
                                onClick={() =>
                                  handleCopy(`${cred.match_id}-pw`, cred.room_password!)
                                }
                                className="rounded-lg p-2 text-zinc-400 transition-colors hover:bg-white/5 hover:text-white"
                                aria-label="Copy Room Password"
                              >
                                {copiedKey === `${cred.match_id}-pw` ? (
                                  <Check className="h-4 w-4 text-emerald-400" />
                                ) : (
                                  <Copy className="h-4 w-4" />
                                )}
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="mt-6 space-y-5">
                <div className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-white/[0.03] px-3 py-1.5 text-[11px] font-medium tracking-[0.08em] text-zinc-400 uppercase">
                  <Mail className="h-3.5 w-3.5 text-muted" />
                  Captain email magic link login
                </div>

                {sessionExpired && (
                  <div
                    role="alert"
                    className="rounded-lg border border-[#FFE600]/30 bg-[#FFE600]/10 p-3.5 text-xs text-amber-100"
                  >
                    Your captain session expired. Request a new Magic Link below to sign in again.
                  </div>
                )}

                {authError && (
                  <div className="flex items-start gap-2.5 rounded-lg border border-red-500/25 bg-red-500/10 p-3.5 text-xs text-red-200">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
                    <div className="space-y-1">
                      <div>{authError}</div>
                      {authError.includes('WhatsApp') && (
                        <a
                          href={EVENT_CONFIG.contact.whatsappSupportUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-block font-medium text-red-100 underline underline-offset-2 hover:text-white"
                        >
                          Contact Velom Visuals on WhatsApp ({EVENT_CONFIG.contact.phoneDisplay})
                        </a>
                      )}
                    </div>
                  </div>
                )}

                {authNotice && (
                  <div className="rounded-lg border border-emerald-500/25 bg-emerald-500/10 p-3.5 text-xs text-emerald-200">
                    {authNotice}
                  </div>
                )}

                <form onSubmit={handleSendMagicLink} className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="live-squad-code"
                      className="mb-1.5 block text-[11px] font-semibold tracking-[0.1em] text-zinc-400 uppercase"
                    >
                      Confirmed squad code
                    </label>
                    <input
                      id="live-squad-code"
                      required
                      value={squadCode}
                      onChange={(e) => setSquadCode(e.target.value.toUpperCase())}
                      placeholder="RGN-4F7K2"
                      className="input-field font-mono uppercase"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="live-captain-email"
                      className="mb-1.5 block text-[11px] font-semibold tracking-[0.1em] text-zinc-400 uppercase"
                    >
                      Registered captain email
                    </label>
                    <input
                      id="live-captain-email"
                      required
                      type="email"
                      value={captainEmail}
                      onChange={(e) => setCaptainEmail(e.target.value)}
                      placeholder="captain@example.com"
                      className="input-field"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <NeonButton
                      type="submit"
                      disabled={authLoading || cooldownSeconds > 0}
                      variant="primary"
                      size="lg"
                      className="w-full"
                    >
                      <KeyRound className="h-4 w-4" />
                      {authLoading
                        ? 'Sending…'
                        : cooldownSeconds > 0
                          ? `Resend in ${cooldownSeconds}s`
                          : 'Send login link'}
                    </NeonButton>
                  </div>
                </form>
              </div>
            )}
          </Card>
        </div>
      </section>
    </PageTransition>
  );
}
