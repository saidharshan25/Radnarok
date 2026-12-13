import { useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Loader2,
  MessageCircle,
  Phone,
  Search,
  ShieldAlert,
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
  const [squadCode, setSquadCode] = useState(paramCode ? paramCode.toUpperCase() : '');
  const [phone, setPhone] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<LookupResult | null>(null);
  const lookupInFlight = useRef(false);

  const handleLookup = async (e: React.FormEvent) => {
    e.preventDefault();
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
        body: JSON.stringify({
          squadCode: squadCode.trim().toUpperCase(),
          phone: phone.trim(),
        }),
      });
      setResult(data);
      haptic('success');
    } catch (err) {
      const message =
        err instanceof DOMException && err.name === 'AbortError'
          ? 'The status request timed out. Check your connection and try again.'
          : err instanceof ApiError
            ? err.message
            : API_ERROR_MESSAGES.UNREACHABLE;
      setError(message);
      haptic('error');
    } finally {
      window.clearTimeout(timeout);
      lookupInFlight.current = false;
      setLoading(false);
    }
  };

  const meta = result ? STATUS_META[result.status] : null;
  const StatusIcon = meta?.icon ?? CheckCircle2;

  return (
    <PageTransition>
      <PageMeta
        title="Check Squad Status"
        description="Enter your RAGNAROK Squad Code and registered captain phone number to verify your tournament slot."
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
            <span className="h-1.5 w-1.5 rounded-full bg-[#FF5A1F]" />
            Captain verification
          </Badge>

          <h1 className="font-heading mt-4 text-3xl font-semibold tracking-tight text-white sm:text-4xl">
            Check your squad status
          </h1>

          <p className="mt-3 max-w-lg text-sm leading-relaxed text-zinc-400">
            Enter your <span className="font-medium text-zinc-200">Squad Code</span> (e.g.{' '}
            <code className="rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-xs text-zinc-300">
              RGN-4F7K2
            </code>
            ) and registered{' '}
            <span className="font-medium text-zinc-200">captain phone number</span> to view your
            tournament status and roster.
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
                <div className="input-field flex items-center gap-2 px-3.5 focus-within:border-[#FF5A1F]/70 focus-within:bg-white/[0.05]">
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
                <div className="input-field flex items-center gap-2 px-3.5 focus-within:border-[#FF5A1F]/70 focus-within:bg-white/[0.05]">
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
                    Checking status…
                  </>
                ) : (
                  'Check squad status'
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
                </div>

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
              </div>

              <p className="text-sm leading-relaxed text-zinc-300">
                {result.holdExpired
                  ? 'Your 48-hour unpaid hold has expired and your temporary slot reservation was released. Please register your squad again.'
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
                    Register squad again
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
                      <span className={p.role === 'substitute' ? 'text-[#FFE600]' : 'text-muted'}>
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
