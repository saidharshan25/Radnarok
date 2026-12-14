import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  Clock,
  Loader2,
  LogOut,
  MessageCircle,
  Phone,
  Search,
  ShieldAlert,
  Swords,
  Tv,
  XCircle,
} from 'lucide-react';
import { PageTransition } from '../components/layout/PageTransition';
import { PageMeta } from '../components/seo/PageMeta';
import {
  DigitalEntryPass,
  type ConfirmedPlayer,
} from '../components/register/DigitalEntryPass';
import { UpiPaymentBox } from '../components/register/UpiPaymentBox';
import { Badge, Card, NeonButton, ParallaxBackground } from '../components/ui';
import { EVENT_CONFIG } from '../config/event';
import { API_ERROR_MESSAGES, ApiError, apiFetch } from '../lib/api';
import { haptic } from '../lib/haptics';
import { maskMobile } from '../lib/playerContact';
import { clearSquadSession, loadSquadSession, saveSquadSession } from '../lib/squadSession';
import { supabase } from '../lib/supabase';

interface LookupResult {
  squadId?: string;
  registrationToken?: string;
  squadCode: string;
  squadName: string;
  captainName: string;
  status: 'pending_payment' | 'confirmed' | 'cancelled' | 'disqualified';
  manualPaymentStatus?: 'none' | 'under_review' | 'rejected' | 'confirmed';
  holdExpired?: boolean;
  rejectReason?: string | null;
  createdAt: string;
  players: ConfirmedPlayer[];
}

interface PublicScheduleMatch {
  id: string;
  round: string;
  match_order: number;
  status: 'scheduled' | 'live' | 'completed';
  squad_a: string | null;
  squad_b: string | null;
  squad_a_name: string | null;
  squad_a_code: string | null;
  squad_b_name: string | null;
  squad_b_code: string | null;
  winner: string | null;
  winner_name: string | null;
  squad_a_kills: number | null;
  squad_b_kills: number | null;
  scheduled_at: string | null;
  stream_url: string | null;
}

type FixturesState = 'idle' | 'loading' | 'ready' | 'error';

const MATCH_STATUS_META: Record<
  PublicScheduleMatch['status'],
  { label: string; badgeVariant: 'live' | 'frost' | 'neutral' }
> = {
  scheduled: { label: 'Scheduled', badgeVariant: 'frost' },
  live: { label: 'Live now', badgeVariant: 'live' },
  completed: { label: 'Completed', badgeVariant: 'neutral' },
};

function formatFixtureTime(value: string | null): string {
  if (!value) return 'Time TBA';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Time TBA';
  return `${date.toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    dateStyle: 'medium',
    timeStyle: 'short',
  })} IST`;
}

const STATUS_META: Record<
  LookupResult['status'],
  {
    label: string;
    badgeVariant: 'live' | 'yellow' | 'orange' | 'neutral';
    icon: typeof CheckCircle2;
    message: string;
  }
> = {
  confirmed: {
    label: 'Confirmed',
    badgeVariant: 'live',
    icon: CheckCircle2,
    message:
      'Payment verified! Your Clash Squad slot is locked. Join the WhatsApp captain lobby for Room IDs.',
  },
  pending_payment: {
    label: 'Pending payment',
    badgeVariant: 'yellow',
    icon: Clock,
    message: 'Squad details saved, but the ₹149 payment has not been verified yet.',
  },
  cancelled: {
    label: 'Cancelled',
    badgeVariant: 'neutral',
    icon: XCircle,
    message: 'This squad registration was cancelled.',
  },
  disqualified: {
    label: 'Disqualified',
    badgeVariant: 'orange',
    icon: ShieldAlert,
    message:
      'This squad was disqualified by tournament organizers. Contact support for details.',
  },
};

export function StatusPage() {
  const { squadCode: paramCode } = useParams<{ squadCode?: string }>();
  const [initialSession] = useState(loadSquadSession);
  const [squadCode, setSquadCode] = useState(
    () => paramCode?.toUpperCase() ?? initialSession?.squadCode ?? ''
  );
  const [phone, setPhone] = useState(() =>
    initialSession && (!paramCode || paramCode.toUpperCase() === initialSession.squadCode)
      ? initialSession.phone
      : ''
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<LookupResult | null>(null);
  const [fixtures, setFixtures] = useState<PublicScheduleMatch[]>([]);
  const [fixturesState, setFixturesState] = useState<FixturesState>('idle');
  const lookupInFlight = useRef(false);
  const autoLookupDone = useRef(false);

  const runLookup = useCallback(
    async (rawCode: string, rawPhone: string, options?: { hapticFeedback?: boolean }) => {
      const code = rawCode.trim().toUpperCase();
      const phoneInput = rawPhone.trim();
      if (!code || !phoneInput) return;
      const withHaptics = options?.hapticFeedback !== false;
      // Hard guard: a fast double-tap must not fire two lookups even before the
      // disabled state has painted.
      if (lookupInFlight.current) return;
      lookupInFlight.current = true;
      setError(null);
      setResult(null);
      setLoading(true);
      const controller = new AbortController();
      const timeout = window.setTimeout(() => controller.abort(), 15_000);

      try {
        const data = await apiFetch<LookupResult>('/api/status/lookup', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({ squadCode: code, phone: phoneInput }),
        });
        setSquadCode(data.squadCode);
        setResult(data);
        // Remember the captain login locally so the navbar "My Squad" link opens
        // straight into this squad on the next visit.
        saveSquadSession({ squadCode: data.squadCode, phone: phoneInput });
        if (withHaptics) haptic('success');
      } catch (err) {
        const message =
          err instanceof DOMException && err.name === 'AbortError'
            ? 'The status request timed out. Check your connection and try again.'
            : err instanceof ApiError
              ? err.message
              : API_ERROR_MESSAGES.UNREACHABLE;
        setError(message);
        if (withHaptics) haptic('error');
      } finally {
        window.clearTimeout(timeout);
        lookupInFlight.current = false;
        setLoading(false);
      }
    },
    []
  );

  const handleLookup = (e: React.FormEvent) => {
    e.preventDefault();
    void runLookup(squadCode, phone);
  };

  const handleSignOut = () => {
    clearSquadSession();
    setResult(null);
    setFixtures([]);
    setFixturesState('idle');
    setError(null);
    setPhone('');
  };

  // Restore a remembered captain login (Squad Code + captain mobile) and load
  // the squad automatically. Runs once per mount.
  useEffect(() => {
    if (autoLookupDone.current) return;
    autoLookupDone.current = true;

    if (initialSession && (!paramCode || paramCode.toUpperCase() === initialSession.squadCode)) {
      // Deferred so the effect only starts an external request; runLookup flips
      // the loading state inside the timer callback instead of during the effect.
      window.setTimeout(() => {
        void runLookup(initialSession.squadCode, initialSession.phone, { hapticFeedback: false });
      }, 0);
    }
  }, [initialSession, paramCode, runLookup]);

  // Pull this squad's fixture list from the public schedule view.
  useEffect(() => {
    const code = result?.squadCode;
    if (!code) return;

    let cancelled = false;

    void (async () => {
      setFixtures([]);
      setFixturesState('loading');

      try {
        const { data, error: matchErr } = await supabase
          .from('public_match_schedule')
          .select('*');

        if (cancelled) return;
        if (matchErr) {
          setFixturesState('error');
          return;
        }

        const rows = (data ?? []) as PublicScheduleMatch[];
        setFixtures(rows.filter((m) => m.squad_a_code === code || m.squad_b_code === code));
        setFixturesState('ready');
      } catch {
        if (!cancelled) setFixturesState('error');
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [result?.squadCode]);

  const meta = result ? STATUS_META[result.status] : null;
  const StatusIcon = meta?.icon ?? CheckCircle2;

  return (
    <PageTransition>
      <PageMeta
        title="My Squad"
        description="Captain login with your RAGNAROK Squad Code and registered phone number to see your roster, entry pass and fixtures."
        path="/status"
        noIndex
      />
      <div className="relative min-h-screen overflow-hidden pb-24 pt-[calc(var(--safe-top)+6.5rem)] sm:pt-32">
        <ParallaxBackground
          src={EVENT_CONFIG.assets.runeArena}
          alt="RAGNAROK Status Check"
          overlayOpacity={0.88}
          parallaxY={35}
        />

        <div className="relative z-20 mx-auto max-w-2xl px-4 sm:px-6">
          <Badge variant="neutral">
            <span className="h-1.5 w-1.5 rounded-full bg-[#FFBA00]" />
            Captain login
          </Badge>

          <h1 className="font-heading mt-4 text-3xl font-semibold tracking-tight text-white sm:text-4xl">
            My squad
          </h1>

          <p className="mt-3 max-w-lg text-sm leading-relaxed text-zinc-400">
            Sign in with your <span className="font-medium text-zinc-200">Squad Code</span> (e.g.{' '}
            <code className="rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-xs text-zinc-300">
              RGN-4F7K2
            </code>
            ) and the <span className="font-medium text-zinc-200">captain mobile number</span> you
            registered with to see your roster, entry pass and fixtures. Your login is remembered on
            this device.
          </p>

          <Card className="mt-7">
            <form onSubmit={handleLookup} className="space-y-4">
              <div>
                <label
                  htmlFor="squad-code"
                  className="mb-1.5 block text-[11px] font-semibold tracking-[0.1em] text-zinc-400 uppercase"
                >
                  Squad code
                </label>
                <div className="input-field flex items-center gap-2 px-3.5 focus-within:border-[#FFBA00]/70 focus-within:bg-white/[0.05]">
                  <Search className="h-4 w-4 shrink-0 text-muted" />
                  <input
                    id="squad-code"
                    required
                    value={squadCode}
                    onChange={(e) => setSquadCode(e.target.value.toUpperCase())}
                    placeholder="RGN-4F7K2"
                    className="min-h-[44px] w-full bg-transparent py-0 font-mono text-base uppercase text-white placeholder:font-sans placeholder:text-muted-dim focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="captain-phone"
                  className="mb-1.5 block text-[11px] font-semibold tracking-[0.1em] text-zinc-400 uppercase"
                >
                  Captain phone number
                </label>
                <div className="input-field flex items-center gap-2 px-3.5 focus-within:border-[#FFBA00]/70 focus-within:bg-white/[0.05]">
                  <Phone className="h-4 w-4 shrink-0 text-muted" />
                  <input
                    id="captain-phone"
                    required
                    type="tel"
                    inputMode="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="10-digit captain phone"
                    className="min-h-[44px] w-full bg-transparent py-0 text-base text-white placeholder:text-muted-dim focus:outline-none"
                  />
                </div>
              </div>

              <NeonButton
                type="submit"
                disabled={loading}
                variant="primary"
                size="lg"
                className="w-full"
              >
                {loading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Loading squad…
                  </>
                ) : (
                  'View my squad'
                )}
              </NeonButton>
            </form>
          </Card>

          {error && (
            <div
              role="alert"
              aria-atomic="true"
              className="mt-4 space-y-3 rounded-xl border border-red-500/25 bg-red-500/10 p-4 text-sm text-red-200"
            >
              <div className="flex items-start gap-3">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
                <span>{error}</span>
              </div>
              {error.toLowerCase().includes('register') && (
                <div>
                  <NeonButton to="/register" variant="secondary" size="sm">
                    Register squad again
                  </NeonButton>
                </div>
              )}
            </div>
          )}

          <div aria-live="polite">
          {loading && (
            <Card className="mt-4 space-y-4" aria-busy="true">
              <span className="sr-only">Looking up squad status…</span>
              <div className="animate-pulse space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-2">
                    <div className="h-3 w-24 rounded bg-white/10" />
                    <div className="h-5 w-44 rounded bg-white/10" />
                  </div>
                  <div className="h-7 w-24 rounded-full bg-white/10" />
                </div>
                <div className="h-4 w-full rounded bg-white/[0.07]" />
                <div className="h-4 w-4/5 rounded bg-white/[0.07]" />
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {[0, 1, 2, 3].map((i) => (
                    <div key={i} className="h-16 rounded-lg bg-white/[0.05]" />
                  ))}
                </div>
              </div>
            </Card>
          )}
          {result && meta && (
            <Card className="mt-4 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.07] pb-4">
                <div>
                  <div className="font-mono text-[11px] tracking-[0.08em] text-muted">
                    {result.squadCode}
                  </div>
                  <h2 className="font-heading mt-1 text-xl font-semibold text-white">
                    {result.squadName}
                  </h2>
                  <div className="mt-1 text-xs text-muted">
                    Captain: <span className="text-zinc-300">{result.captainName}</span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Badge
                    variant={
                      result.holdExpired ||
                      (result.status === 'pending_payment' &&
                        result.manualPaymentStatus === 'rejected')
                        ? 'orange'
                        : meta.badgeVariant
                    }
                    className="px-3 py-1.5"
                  >
                    <StatusIcon className="h-3.5 w-3.5" />
                    {result.holdExpired
                      ? 'Hold expired'
                      : result.status === 'pending_payment' &&
                          result.manualPaymentStatus === 'under_review'
                        ? 'Payment under review'
                        : result.status === 'pending_payment' &&
                            result.manualPaymentStatus === 'rejected'
                          ? 'Payment rejected'
                          : meta.label}
                  </Badge>
                  <button
                    type="button"
                    onClick={handleSignOut}
                    className="inline-flex min-h-[32px] items-center gap-1.5 rounded-md border border-white/10 bg-white/[0.03] px-2.5 text-[11px] font-medium text-zinc-300 transition-colors hover:border-white/20 hover:text-white"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    Sign out
                  </button>
                </div>
              </div>

              <p className="text-sm leading-relaxed text-zinc-300">
                {result.holdExpired
                  ? 'Your hold has expired. Register your squad again'
                  : result.status === 'pending_payment' &&
                      result.manualPaymentStatus === 'under_review'
                    ? 'Confirmation can take a few hours. You will see your entry pass on the status page once confirmed.'
                    : result.status === 'pending_payment' &&
                        result.manualPaymentStatus === 'rejected'
                      ? 'Your previous payment transaction ID could not be verified. Review the reason below and submit a corrected 12-digit UTR.'
                      : meta.message}
              </p>

              {result.holdExpired && (
                <div>
                  <NeonButton to="/register" variant="primary" size="md">
                    Register your squad again
                  </NeonButton>
                </div>
              )}

              <div className="grid gap-2.5 sm:grid-cols-2">
                {result.players.map((p, idx) => (
                  <div
                    key={`${p.name}-${idx}`}
                    className="rounded-lg border border-white/[0.07] bg-white/[0.02] px-3.5 py-3"
                  >
                    <div className="flex items-center justify-between text-[10px] font-medium tracking-[0.1em] uppercase">
                      <span className={p.role === 'substitute' ? 'text-[#FFD34D]' : 'text-muted'}>
                        {p.role === 'substitute' ? 'Substitute' : `Player ${idx + 1}`}
                      </span>
                      {p.mobile && (
                        <span className="font-mono text-muted">{maskMobile(p.mobile)}</span>
                      )}
                    </div>
                    <div className="mt-1 text-sm font-medium text-white">{p.name}</div>
                  </div>
                ))}
              </div>

              <div className="space-y-3 border-t border-white/[0.07] pt-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-heading inline-flex items-center gap-2 text-sm font-semibold text-white">
                    <Swords className="h-4 w-4 text-[#FFBA00]" />
                    Your fixtures
                  </h3>
                  <Link
                    to="/live"
                    className="text-xs font-medium text-zinc-300 underline decoration-dotted underline-offset-2 transition-colors hover:text-white"
                  >
                    Live arena &amp; room IDs
                  </Link>
                </div>

                {fixturesState === 'loading' && (
                  <p className="text-xs text-muted">Loading fixtures…</p>
                )}

                {fixturesState === 'error' && (
                  <p className="rounded-lg border border-white/[0.07] bg-white/[0.02] px-3.5 py-3 text-xs text-muted">
                    Fixtures could not be loaded right now. Check the{' '}
                    <Link to="/live" className="underline underline-offset-2 hover:text-white">
                      Live Arena
                    </Link>{' '}
                    for the match schedule.
                  </p>
                )}

                {fixturesState === 'ready' && fixtures.length === 0 && (
                  <p className="rounded-lg border border-white/[0.07] bg-white/[0.02] px-3.5 py-3 text-xs text-muted">
                    No fixtures published yet. They appear here automatically once the organisers
                    release the bracket.
                  </p>
                )}

                {fixtures.length > 0 && (
                  <ul className="space-y-2">
                    {fixtures.map((m) => {
                      const isSquadA = m.squad_a_code === result.squadCode;
                      const opponentName = (isSquadA ? m.squad_b_name : m.squad_a_name) ?? 'TBD';
                      const opponentCode = isSquadA ? m.squad_b_code : m.squad_a_code;
                      const mySideId = isSquadA ? m.squad_a : m.squad_b;
                      const myKills = isSquadA ? m.squad_a_kills : m.squad_b_kills;
                      const opponentKills = isSquadA ? m.squad_b_kills : m.squad_a_kills;
                      const matchMeta = MATCH_STATUS_META[m.status] ?? MATCH_STATUS_META.scheduled;
                      const hasWinner = m.status === 'completed' && Boolean(m.winner);
                      const won = hasWinner && m.winner === mySideId;
                      const lost = hasWinner && m.winner !== mySideId;

                      return (
                        <li
                          key={m.id}
                          className="rounded-lg border border-white/[0.07] bg-white/[0.02] px-3.5 py-3"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="text-[10px] font-medium tracking-[0.1em] text-muted uppercase">
                              {m.round || `Match ${m.match_order}`}
                            </div>
                            <Badge variant={matchMeta.badgeVariant}>{matchMeta.label}</Badge>
                          </div>

                          <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1">
                            <span className="text-sm font-semibold text-white">
                              vs {opponentName}
                            </span>
                            {opponentCode && (
                              <span className="font-mono text-[11px] text-muted">
                                {opponentCode}
                              </span>
                            )}
                            {won && (
                              <span className="text-[10px] font-semibold tracking-[0.1em] text-emerald-300 uppercase">
                                Won
                              </span>
                            )}
                            {lost && (
                              <span className="text-[10px] font-semibold tracking-[0.1em] text-red-300 uppercase">
                                Lost
                              </span>
                            )}
                          </div>

                          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-400">
                            <span className="inline-flex items-center gap-1.5">
                              <CalendarClock className="h-3.5 w-3.5" />
                              {formatFixtureTime(m.scheduled_at)}
                            </span>
                            {myKills !== null && opponentKills !== null && (
                              <span className="font-mono text-zinc-300">
                                Kills {myKills} – {opponentKills}
                              </span>
                            )}
                            {m.status === 'live' && m.stream_url && (
                              <a
                                href={m.stream_url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-[#FFD34D] hover:underline"
                              >
                                <Tv className="h-3.5 w-3.5" />
                                Watch
                              </a>
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>

              {result.status === 'pending_payment' &&
                !result.holdExpired &&
                result.manualPaymentStatus !== 'under_review' &&
                result.squadId &&
                result.registrationToken && (
                  <div className="pt-1">
                    <UpiPaymentBox
                      squadId={result.squadId}
                      squadCode={result.squadCode}
                      registrationToken={result.registrationToken}
                      rejectReason={
                        result.manualPaymentStatus === 'rejected'
                          ? result.rejectReason ||
                            'Previous UTR could not be verified. Please double-check and submit a valid 12-digit UTR.'
                          : null
                      }
                      onSubmitted={() => {
                        setResult((prev) =>
                          prev
                            ? {
                                ...prev,
                                manualPaymentStatus: 'under_review',
                                rejectReason: null,
                              }
                            : prev
                        );
                      }}
                    />
                  </div>
                )}

              {result.status === 'confirmed' && (
                <div className="space-y-4 pt-1">
                  <DigitalEntryPass
                    squadCode={result.squadCode}
                    squadName={result.squadName}
                    players={result.players}
                  />
                  <NeonButton
                    href={EVENT_CONFIG.links.whatsappUrl}
                    target="_blank"
                    rel="noreferrer"
                    variant="primary"
                    size="md"
                    className="w-full sm:w-auto"
                  >
                    <MessageCircle className="h-4 w-4" />
                    Join WhatsApp captain lobby
                  </NeonButton>
                </div>
              )}

              <div className="border-t border-white/[0.07] pt-4 text-xs text-muted">
                Need help?{' '}
                <a
                  href={EVENT_CONFIG.contact.whatsappDirectUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[44px] items-center font-medium text-zinc-300 underline underline-offset-2 transition-colors hover:text-white"
                >
                  Message us on WhatsApp ({EVENT_CONFIG.contact.phoneDisplay})
                </a>
              </div>
            </Card>
          )}
          </div>

          {!result && !loading && (
            <div className="mt-6 text-center text-xs text-muted-dim">
              Need help?{' '}
              <a
                href={EVENT_CONFIG.contact.whatsappDirectUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[44px] items-center font-medium text-zinc-400 underline underline-offset-2 transition-colors hover:text-white"
              >
                Chat on WhatsApp ({EVENT_CONFIG.contact.phoneDisplay})
              </a>
            </div>
          )}
        </div>
      </div>
    </PageTransition>
  );
}
