import { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  AlertCircle,
  CheckCircle2,
  Copy,
  ExternalLink,
  Loader2,
  MessageCircle,
  QrCode,
  ShieldCheck,
} from 'lucide-react';
import { NeonButton } from '../ui';
import {
  ENTRY_FEE,
  EVENT_CONFIG,
  UPI_ID,
  UPI_PAYEE_NAME,
} from '../../config/event';
import { buildUpiLink, isValidUpiId } from '../../lib/upi';
import { API_ERROR_MESSAGES, ApiError, apiFetch } from '../../lib/api';
import { haptic } from '../../lib/haptics';

// Respect Vite's configured base so the fallback QR also works when the app is
// hosted under a sub-path (it resolves to `/images/...` at the domain root).
const STATIC_QR_URL = `${import.meta.env.BASE_URL}images/upi-qr.png`;

interface UpiPaymentBoxProps {
  squadId: string;
  squadCode: string;
  registrationToken: string;
  rejectReason?: string | null;
  onSubmitted: () => void;
  onTokenInvalid?: () => void;
}

export function UpiPaymentBox({
  squadId,
  squadCode,
  registrationToken,
  rejectReason,
  onSubmitted,
  onTokenInvalid,
}: UpiPaymentBoxProps) {
  const upiConfigured = isValidUpiId(UPI_ID);
  const upiLink = upiConfigured
    ? buildUpiLink(squadCode, { pa: UPI_ID, pn: UPI_PAYEE_NAME, am: ENTRY_FEE })
    : '';

  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [staticQrAvailable, setStaticQrAvailable] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedUpi, setCopiedUpi] = useState(false);

  const [utr, setUtr] = useState('');
  const [utrError, setUtrError] = useState<string | null>(null);
  const [payerNote, setPayerNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const submitInFlight = useRef(false);

  useEffect(() => {
    if (!upiConfigured || !upiLink) return;
    let active = true;
    QRCode.toDataURL(upiLink, {
      width: 240,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: { dark: '#0A0A0A', light: '#FFFFFF' },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl(null);
      });
    return () => {
      active = false;
    };
  }, [upiConfigured, upiLink]);

  useEffect(() => {
    if (!upiConfigured) return;
    let active = true;
    fetch(STATIC_QR_URL, { method: 'HEAD' })
      .then((res) => {
        if (!active) return;
        const ct = (res.headers.get('content-type') ?? '').toLowerCase();
        setStaticQrAvailable(res.ok && ct.startsWith('image/'));
      })
      .catch(() => {
        if (active) setStaticQrAvailable(false);
      });
    return () => {
      active = false;
    };
  }, [upiConfigured]);

  const handleCopy = async (value: string, kind: 'code' | 'upi') => {
    try {
      await navigator.clipboard.writeText(value);
      if (kind === 'code') {
        setCopiedCode(true);
        window.setTimeout(() => setCopiedCode(false), 2500);
      } else {
        setCopiedUpi(true);
        window.setTimeout(() => setCopiedUpi(false), 2500);
      }
      haptic('tap');
    } catch {
      // Ignore clipboard permission errors
    }
  };

  const handleUtrChange = (raw: string) => {
    setUtr(raw);
    if (utrError) {
      const stripped = raw.replace(/\s+/g, '');
      if (/^\d{12}$/.test(stripped)) {
        setUtrError(null);
      }
    }
    if (submitError) setSubmitError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitInFlight.current) return;

    const cleanedUtr = utr.replace(/\s+/g, '').trim();
    if (!/^\d{12}$/.test(cleanedUtr)) {
      setUtrError('Enter a valid 12-digit numeric UPI transaction ID (UTR).');
      haptic('error');
      return;
    }

    submitInFlight.current = true;
    setUtrError(null);
    setSubmitError(null);
    setSubmitting(true);

    try {
      await apiFetch<{ ok: boolean }>('/api/payment/submit-utr', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          squadId,
          registrationToken,
          utr: cleanedUtr,
          payerNote: payerNote.trim() || undefined,
        }),
      });
      haptic('success');
      onSubmitted();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401 && onTokenInvalid) {
        onTokenInvalid();
      }
      setSubmitError(err instanceof ApiError ? err.message : API_ERROR_MESSAGES.UNREACHABLE);
      haptic('error');
    } finally {
      submitInFlight.current = false;
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      {rejectReason && (
        <div
          role="alert"
          className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-100"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
            <div>
              <div className="font-semibold text-white">Previous transaction ID rejected</div>
              <p className="mt-1 text-xs leading-relaxed text-red-200">{rejectReason}</p>
            </div>
          </div>
        </div>
      )}

      {/* Squad code banner */}
      <div className="rounded-xl border border-[#FFBA00]/30 bg-[#FFBA00]/[0.07] p-4 sm:p-5">
        <div className="text-[11px] font-semibold tracking-[0.12em] text-zinc-400 uppercase">
          Your Squad Code (fixed in QR remarks)
        </div>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
          <span
            data-testid="issued-squad-code"
            className="font-mono text-2xl font-bold tracking-wider text-[#FFD34D]"
          >
            {squadCode}
          </span>
          <button
            type="button"
            onClick={() => void handleCopy(squadCode, 'code')}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-3 text-xs font-medium text-zinc-200 transition-colors hover:border-white/20 hover:bg-white/[0.08]"
          >
            <Copy className="h-3.5 w-3.5" />
            {copiedCode ? 'Copied!' : 'Copy code'}
          </button>
        </div>
      </div>

      {!upiConfigured ? (
        <div
          role="alert"
          data-testid="upi-unavailable-notice"
          className="space-y-4 rounded-xl border border-amber-500/35 bg-amber-500/10 p-5"
        >
          <div className="flex items-start gap-3">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-[#FFD34D]" />
            <div className="space-y-1.5">
              <div className="font-heading text-base font-semibold text-white">
                Payment is temporarily unavailable, please contact support
              </div>
              <p className="text-sm leading-relaxed text-amber-100/90">
                Your squad <strong className="font-mono text-[#FFD34D]">{squadCode}</strong> is
                saved on hold. Message our organizers on WhatsApp for assistance before paying.
              </p>
            </div>
          </div>

          <div>
            <NeonButton
              href={EVENT_CONFIG.contact.whatsappDirectUrl}
              target="_blank"
              rel="noopener noreferrer"
              variant="primary"
              size="md"
            >
              <MessageCircle className="h-4 w-4" />
              Contact support on WhatsApp ({EVENT_CONFIG.contact.phoneDisplay})
            </NeonButton>
          </div>
        </div>
      ) : (
        <>
          {/* Dynamic QR + UPI Pay Actions */}
          <div className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-5">
            <div className="flex flex-col items-center gap-5 sm:flex-row sm:items-start">
              <div className="shrink-0 text-center">
                <div className="inline-flex items-center justify-center rounded-xl border border-white/15 bg-white p-2.5 shadow-lg">
                  {qrDataUrl ? (
                    <img
                      src={qrDataUrl}
                      alt={`UPI QR to pay ₹₹${ENTRY_FEE} for squad ${squadCode}`}
                      data-testid="upi-qr-image"
                      className="h-44 w-44"
                    />
                  ) : (
                    <div className="flex h-44 w-44 items-center justify-center text-zinc-700">
                      <QrCode className="h-10 w-10" />
                    </div>
                  )}
                </div>
                <div className="mt-2 text-[11px] font-medium text-zinc-400">
                  Scan with GPay, PhonePe, Paytm or BHIM
                </div>
              </div>

              <div className="flex-1 space-y-4">
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2 text-xs font-semibold tracking-[0.08em] text-[#FFD34D] uppercase">
                    <ShieldCheck className="h-4 w-4 shrink-0" />
                    Pay by UPI to {UPI_PAYEE_NAME}
                  </div>
                  <p className="text-sm leading-relaxed text-zinc-200">
                    Pay exact <strong className="text-white">₹₹{ENTRY_FEE}</strong> using the QR code
                    or button below. Amount (<code className="text-[#FFD34D]">₹₹{ENTRY_FEE}.00</code>)
                    and Squad Code (<code className="text-[#FFD34D]">{squadCode}</code>) are locked
                    into the payment link automatically.
                  </p>
                </div>

                <div className="flex flex-col gap-2.5 sm:flex-row">
                  <a
                    href={upiLink}
                    data-testid="pay-upi-app-link"
                    className="inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#FFD34D] via-[#FF9D00] to-[#FFBA00] px-5 py-3 text-sm font-bold tracking-[0.04em] text-[#0A0A0A] uppercase shadow-[0_0_24px_rgba(255,186,0,0.3)] transition hover:brightness-110"
                  >
                    PAY WITH UPI APP
                    <ExternalLink className="h-4 w-4" />
                  </a>
                </div>
              </div>
            </div>

            {/* Payment help note under QR */}
            <div className="mt-5 rounded-xl border border-[#FFFFFF]/25 bg-[#FFFFFF]/[0.06] p-4">
              <div className="text-xs font-semibold tracking-[0.08em] text-[#FFD34D] uppercase">
                Payment help
              </div>
              <p className="mt-1.5 text-sm leading-relaxed text-zinc-200">
                If your UPI app declines the link, copy the UPI ID and pay ₹₹{ENTRY_FEE} manually,
                then enter the transaction ID.
              </p>

              <div className="mt-3 flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center">
                <button
                  type="button"
                  data-testid="copy-upi-id-btn"
                  onClick={() => void handleCopy(UPI_ID, 'upi')}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-[#FFD34D]/45 bg-[#FFD34D]/15 px-4 py-2 text-xs font-bold text-[#FFD34D] transition-colors hover:bg-[#FFD34D]/25"
                >
                  <Copy className="h-4 w-4 shrink-0" />
                  <span>{copiedUpi ? 'Copied UPI ID!' : 'Copy UPI ID'}</span>
                </button>

                <span className="inline-flex min-h-[44px] items-center rounded-xl border border-white/10 bg-[#0A0A0A]/70 px-3 py-2 font-mono text-xs text-zinc-200">
                  {UPI_ID}
                </span>

                <div className="inline-flex min-h-[44px] items-center justify-between gap-2 rounded-xl border border-white/15 bg-[#0A0A0A]/70 px-3.5 py-2 text-xs text-zinc-200">
                  <span>
                    Payment remark:{' '}
                    <code className="font-mono font-bold text-[#FFD34D]">{squadCode}</code>
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleCopy(squadCode, 'code')}
                    className="inline-flex items-center gap-1 rounded-md border border-white/15 bg-white/[0.06] px-2.5 py-1 text-[11px] font-medium text-white hover:bg-white/[0.12]"
                  >
                    <Copy className="h-3 w-3" />
                    {copiedCode ? 'Copied!' : 'Copy code'}
                  </button>
                </div>
              </div>
            </div>

            {staticQrAvailable && (
              <div className="mt-4 flex items-center gap-4 rounded-xl border border-white/[0.07] bg-white/[0.02] p-3.5">
                <img
                  src={STATIC_QR_URL}
                  alt="Velom Visuals fallback UPI QR code"
                  onError={() => setStaticQrAvailable(false)}
                  className="h-20 w-20 rounded-lg border border-white/10 bg-white p-1"
                />
                <p className="text-xs leading-relaxed text-zinc-300">
                  <strong className="text-white">Static QR fallback:</strong> if your app has
                  trouble scanning the dynamic code above, scan this QR and manually enter{' '}
                  <strong className="text-[#FFD34D]">₹₹{ENTRY_FEE}</strong> and your Squad Code{' '}
                  <strong className="font-mono text-[#FFD34D]">{squadCode}</strong> in the payment
                  remarks.
                </p>
              </div>
            )}
          </div>

          {/* Instructions + UTR Submission Form */}
          <form
            onSubmit={handleSubmit}
            noValidate
            className="space-y-4 rounded-xl border border-white/[0.08] bg-[#0A0A0A] p-5"
          >
        <div className="space-y-1">
          <h3 className="font-heading text-base font-semibold text-white">
            Step 2: Enter your 12-digit UPI transaction ID (UTR)
          </h3>
          <p className="text-xs leading-relaxed text-zinc-400">
            Pay exact ₹₹{ENTRY_FEE}, copy the 12-digit UTR / UPI Reference Number from your app
            receipt, and submit it below so we can verify and lock your slot.
          </p>
        </div>

        {submitError && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-xl border border-red-500/30 bg-red-500/10 p-3.5 text-sm text-red-200"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
            <span>{submitError}</span>
          </div>
        )}

        <div>
          <label
            htmlFor="utr-input"
            className="block text-xs font-semibold tracking-[0.06em] text-zinc-300 uppercase"
          >
            12-digit UPI Transaction ID (UTR) <span className="text-[#FFBA00]">*</span>
          </label>
          <input
            id="utr-input"
            type="text"
            inputMode="numeric"
            autoComplete="off"
            value={utr}
            onChange={(e) => handleUtrChange(e.target.value)}
            placeholder="e.g. 412345678901"
            maxLength={18}
            aria-invalid={Boolean(utrError)}
            aria-describedby={utrError ? 'utr-input-error' : undefined}
            className={`mt-1.5 w-full rounded-xl border bg-[#111111] px-4 py-3 font-mono text-sm tracking-wider text-white placeholder:text-zinc-600 focus:outline-none ${
              utrError
                ? 'border-red-500/70 focus:border-red-400'
                : 'border-white/10 focus:border-[#FFD34D]'
            }`}
          />
          {utrError && (
            <p id="utr-input-error" className="mt-1.5 text-xs text-red-400">
              {utrError}
            </p>
          )}
        </div>

        <div>
          <label
            htmlFor="payer-note-input"
            className="block text-xs font-semibold tracking-[0.06em] text-zinc-300 uppercase"
          >
            Payer Name or UPI ID <span className="text-zinc-500">(optional)</span>
          </label>
          <input
            id="payer-note-input"
            type="text"
            value={payerNote}
            onChange={(e) => setPayerNote(e.target.value)}
            placeholder="e.g. Rohit Kumar or rohit@okicici (helps if paid from another account)"
            maxLength={80}
            className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#111111] px-4 py-3 text-sm text-white placeholder:text-zinc-600 focus:border-[#FFD34D] focus:outline-none"
          />
        </div>

        <NeonButton
          type="submit"
          disabled={submitting}
          variant="primary"
          size="lg"
          className="w-full"
        >
          {submitting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Submitting UTR₹Ǫ
            </>
          ) : (
            <>
              <CheckCircle2 className="h-4 w-4" />
              I HAVE PAID
            </>
          )}
        </NeonButton>

        <div className="flex items-start gap-2 text-xs text-zinc-400">
          <MessageCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#FFD34D]" />
          <span>
            Unpaid squad holds expire after 48 hours. Need help?{' '}
            <a
              href={EVENT_CONFIG.contact.whatsappDirectUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-zinc-300 underline underline-offset-2 transition-colors hover:text-white"
            >
              WhatsApp support ({EVENT_CONFIG.contact.phoneDisplay})
            </a>
          </span>
        </div>
      </form>
        </>
      )}
    </div>
  );
}
