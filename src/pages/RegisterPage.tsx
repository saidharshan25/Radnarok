import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  Edit3,
  ExternalLink,
  ImagePlus,
  Instagram,
  Loader2,
  Lock,
  MessageCircle,
  RefreshCw,
  Share2,
  ShieldAlert,
  Trash2,
  UserPlus,
  Users,
  XCircle,
  Zap,
} from 'lucide-react';
import { PageTransition } from '../components/layout/PageTransition';
import {
  DigitalEntryPass,
  type ConfirmedPlayer,
} from '../components/register/DigitalEntryPass';
import { PageMeta } from '../components/seo/PageMeta';
import {
  Badge,
  Card,

  NeonButton,
  ParallaxBackground,
} from '../components/ui';
import { EVENT_CONFIG, PAYMENT_PAGE_URL, REGISTRATION_DEADLINE } from '../config/event';
import {
  API_ERROR_MESSAGES,
  ApiError,
  apiFetch,
  apiUrl,
  parseXhrJsonResponse,
} from '../lib/api';
import { haptic } from '../lib/haptics';
import { compressProfileScreenshot } from '../lib/imageCompress';

interface RazorpaySuccessResponse {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

interface RazorpayOptions {
  key: string;
  amount: number;
  currency: string;
  name: string;
  description: string;
  order_id: string;
  prefill?: {
    name?: string;
    email?: string;
    contact?: string;
  };
  notes?: Record<string, string>;
  theme?: { color?: string };
  handler: (response: RazorpaySuccessResponse) => void;
  modal?: { ondismiss?: () => void };
}

declare global {
  interface Window {
    Razorpay?: new (options: RazorpayOptions) => {
      open: () => void;
      on: (
        event: 'payment.failed',
        handler: (resp: { error?: { description?: string; reason?: string } }) => void
      ) => void;
    };
  }
}

interface AvailabilityState {
  loading: boolean;
  /** True only when the server confirmed the live state (never inferred). */
  verified: boolean;
  isOpen: boolean;
  reason: string;
  confirmedCount: number;
  maxSquads: number;
  useManualPayment?: boolean;
}

interface PlayerForm {
  ign: string;
  ff_uid: string;
  touchedIgn?: boolean;
  touchedUid?: boolean;
  proofFile?: File;
  proofPreviewUrl?: string;
  proofSizeKb?: number;
  proofError?: string;
  serverError?: string;
  lookupNickname?: string;
  lookupConfirmed?: boolean;
}

interface VerifyPlayerApiResult {
  index: number;
  ff_uid: string;
  status: 'ok' | 'duplicate_in_tournament' | 'invalid';
  message?: string;
  lookupNickname?: string | null;
}

const STEP_LABELS = ['Squad Details', 'Players', 'Review', 'Pay ₹149'];

const INITIAL_STARTERS: [PlayerForm, PlayerForm, PlayerForm, PlayerForm] = [
  { ign: '', ff_uid: '' },
  { ign: '', ff_uid: '' },
  { ign: '', ff_uid: '' },
  { ign: '', ff_uid: '' },
];

/**
 * Draft persistence: non-sensitive progress only (squad/player names and IDs).
 * Phone numbers, emails and screenshots are deliberately never stored.
 */
const DRAFT_KEY = 'ragnarok.register.draft.v1';

interface RegistrationDraft {
  squadName: string;
  captainName: string;
  hasSubstitute: boolean;
  starters: { ign: string; ff_uid: string }[];
  substitute: { ign: string; ff_uid: string };
  agreeRules: boolean;
  confirmAge: boolean;
}

function readInitialDraft(): RegistrationDraft | null {
  try {
    const raw = window.sessionStorage.getItem(DRAFT_KEY);
    return raw ? (JSON.parse(raw) as RegistrationDraft) : null;
  } catch {
    // Storage unavailable (private mode / quota) — continue without a draft.
    return null;
  }
}

/**
 * XHR upload so we can surface genuine transfer progress (fetch has no upload
 * progress events). Behaviour is otherwise identical to the fetch call.
 */
function uploadWithProgress(
  path: string,
  formData: FormData,
  onProgress: (percent: number) => void
): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', apiUrl(path));
    xhr.setRequestHeader('Accept', 'application/json');
    xhr.timeout = 45_000;
    xhr.upload.onprogress = (event) => {
      if (!event.lengthComputable || event.total === 0) return;
      onProgress(Math.min(99, Math.round((event.loaded / event.total) * 100)));
    };
    xhr.onload = () => {
      try {
        const data = parseXhrJsonResponse(
          path,
          xhr.status,
          xhr.getResponseHeader('content-type'),
          xhr.responseText
        );
        onProgress(100);
        resolve(data);
      } catch (err) {
        reject(err);
      }
    };
    xhr.onerror = () =>
      reject(
        new ApiError(API_ERROR_MESSAGES.UNREACHABLE, null, path, `Network error · ${path}`)
      );
    xhr.ontimeout = () =>
      reject(
        new ApiError(API_ERROR_MESSAGES.UNREACHABLE, null, path, `Request timed out · ${path}`)
      );
    xhr.send(formData);
  });
}

export function RegisterPage() {
  const [availability, setAvailability] = useState<AvailabilityState>(() => {
    const expired = Date.now() > new Date(REGISTRATION_DEADLINE).getTime();
    return {
      loading: true,
      verified: false,
      isOpen: !expired,
      reason: expired ? 'deadline_passed' : 'open',
      confirmedCount: 0,
      maxSquads: EVENT_CONFIG.tournament.squadCapacity,
    };
  });
  const [availabilityAttempt, setAvailabilityAttempt] = useState(0);
  const [initialDraft] = useState<RegistrationDraft | null>(readInitialDraft);

  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);

  // Step 1: Squad details
  const [squadName, setSquadName] = useState(() =>
    typeof initialDraft?.squadName === 'string' ? initialDraft.squadName : ''
  );
  const [captainName, setCaptainName] = useState(() =>
    typeof initialDraft?.captainName === 'string' ? initialDraft.captainName : ''
  );
  const [captainPhone, setCaptainPhone] = useState('');
  const [sameAsPhone, setSameAsPhone] = useState(true);
  const [captainWhatsapp, setCaptainWhatsapp] = useState('');
  const [captainEmail, setCaptainEmail] = useState('');

  // Step 2: Players
  const [starters, setStarters] = useState<[PlayerForm, PlayerForm, PlayerForm, PlayerForm]>(() =>
    Array.isArray(initialDraft?.starters) && initialDraft.starters.length === 4
      ? (INITIAL_STARTERS.map((p, i) => ({
          ...p,
          ign: initialDraft.starters[i]?.ign ?? '',
          ff_uid: initialDraft.starters[i]?.ff_uid ?? '',
        })) as [PlayerForm, PlayerForm, PlayerForm, PlayerForm])
      : INITIAL_STARTERS
  );
  const [hasSubstitute, setHasSubstitute] = useState(() =>
    Boolean(initialDraft?.hasSubstitute)
  );
  const [substitute, setSubstitute] = useState<PlayerForm>(() =>
    initialDraft?.substitute
      ? {
          ign: initialDraft.substitute.ign ?? '',
          ff_uid: initialDraft.substitute.ff_uid ?? '',
        }
      : { ign: '', ff_uid: '' }
  );
  const [step2Attempted, setStep2Attempted] = useState(false);
  const [verifyingPlayers, setVerifyingPlayers] = useState(false);

  // Step 3: Agreements
  const [agreeRules, setAgreeRules] = useState(() => Boolean(initialDraft?.agreeRules));
  const [confirmAge, setConfirmAge] = useState(() => Boolean(initialDraft?.confirmAge));

  // Step 4: Server & Payment state
  const [createdSquadId, setCreatedSquadId] = useState<string | null>(null);
  const [registrationToken, setRegistrationToken] = useState<string | null>(null);
  const [proofsUploaded, setProofsUploaded] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [manualSquadCode, setManualSquadCode] = useState<string | null>(null);
  const [manualUnderReview, setManualUnderReview] = useState(false);
  const [manualClaiming, setManualClaiming] = useState(false);
  const [copiedManualCode, setCopiedManualCode] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [invalidField, setInvalidField] = useState<string | null>(null);
  const [copiedShare, setCopiedShare] = useState(false);
  const [draftRestored, setDraftRestored] = useState(() =>
    Boolean(
      initialDraft &&
        (initialDraft.squadName?.trim() ||
          initialDraft.captainName?.trim() ||
          initialDraft.starters?.some((p) => p.ign?.trim() || p.ff_uid?.trim()))
    )
  );
  const skipInitialPersist = useRef(true);
  const payInFlight = useRef(false);

  // Success screen
  const [confirmedSquad, setConfirmedSquad] = useState<{
    id: string;
    squadCode: string;
    squadName: string;
    players: ConfirmedPlayer[];
  } | null>(null);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 10_000);

    apiFetch<{
      isOpen?: boolean;
      reason?: string;
      confirmedCount?: number;
      maxSquads?: number;
      useManualPayment?: boolean;
    }>('/api/registration/availability', {
      signal: controller.signal,
      cache: 'no-store',
    })
      .then((data) => {
        if (!active) return;
        setAvailability({
          loading: false,
          verified: true,
          isOpen: Boolean(data.isOpen),
          reason: data.reason ?? 'open',
          confirmedCount: data.confirmedCount ?? 0,
          maxSquads: data.maxSquads ?? EVENT_CONFIG.tournament.squadCapacity,
          useManualPayment: Boolean(data.useManualPayment),
        });
      })
      .catch(() => {
        if (!active) return;
        // Never infer availability when the server cannot be reached: the form
        // stays locked until a verified response arrives.
        setAvailability((prev) => ({
          ...prev,
          loading: false,
          verified: false,
          isOpen: false,
          reason: 'unverified',
        }));
      })
      .finally(() => window.clearTimeout(timeout));

    return () => {
      active = false;
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [availabilityAttempt]);

  // Persist progress. Only non-sensitive fields leave the component.
  useEffect(() => {
    if (skipInitialPersist.current) {
      skipInitialPersist.current = false;
      return;
    }
    try {
      const isEmpty =
        !squadName.trim() &&
        !captainName.trim() &&
        starters.every((p) => !p.ign.trim() && !p.ff_uid.trim()) &&
        !substitute.ign.trim() &&
        !substitute.ff_uid.trim();
      if (isEmpty) return;
      const draft: RegistrationDraft = {
        squadName,
        captainName,
        hasSubstitute,
        starters: starters.map(({ ign, ff_uid }) => ({ ign, ff_uid })),
        substitute: { ign: substitute.ign, ff_uid: substitute.ff_uid },
        agreeRules,
        confirmAge,
      };
      window.sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
    } catch {
      // Ignore storage failures.
    }
  }, [
    squadName,
    captainName,
    hasSubstitute,
    starters,
    substitute,
    agreeRules,
    confirmAge,
  ]);

  const effectiveWhatsapp = sameAsPhone ? captainPhone : captainWhatsapp;

  // Instant UID duplicate detection across starters + optional sub
  const uidCounts = useMemo(() => {
    const counts = new Map<string, number>();
    const list = hasSubstitute ? [...starters, substitute] : starters;
    for (const p of list) {
      const uid = p.ff_uid.trim();
      if (uid.length > 0) {
        counts.set(uid, (counts.get(uid) ?? 0) + 1);
      }
    }
    return counts;
  }, [starters, substitute, hasSubstitute]);

  const getPlayerValidation = (p: PlayerForm, isRequiredProof: boolean) => {
    const trimmedIgn = p.ign.trim();
    const uid = p.ff_uid.trim();

    const ignValid = trimmedIgn.length >= 1 && trimmedIgn.length <= 20;
    const uidFormatValid = /^\d{8,12}$/.test(uid);
    const isDuplicateInSquad = uid.length > 0 && (uidCounts.get(uid) ?? 0) > 1;
    const proofPresent = !isRequiredProof || Boolean(p.proofFile);
    const noServerError = !p.serverError;
    const lookupOk = !p.lookupNickname || Boolean(p.lookupConfirmed);

    let ignError: string | null = null;
    if (!ignValid && (p.touchedIgn || step2Attempted)) {
      ignError = 'Enter an in-game name (1–20 characters).';
    }

    let uidError: string | null = null;
    if (isDuplicateInSquad) {
      uidError = 'Same UID entered twice in this squad.';
    } else if (!uidFormatValid && (p.touchedUid || step2Attempted || uid.length > 0)) {
      uidError = 'Enter a valid Free Fire UID (numbers only)';
    } else if (p.serverError) {
      uidError = p.serverError;
    }

    let proofError: string | null = p.proofError ?? null;
    if (!proofError && isRequiredProof && !p.proofFile && step2Attempted) {
      proofError = 'Profile screenshot is required (JPG/PNG/WebP, max 3 MB).';
    }

    const isValid =
      ignValid &&
      uidFormatValid &&
      !isDuplicateInSquad &&
      proofPresent &&
      noServerError &&
      lookupOk;

    return {
      isValid,
      ignError,
      uidError,
      proofError,
    };
  };

  const allStep2LocallyValid = useMemo(() => {
    const startersOk = starters.every((p) => {
      const trimmedIgn = p.ign.trim();
      const uid = p.ff_uid.trim();
      return (
        trimmedIgn.length >= 1 &&
        trimmedIgn.length <= 20 &&
        /^\d{8,12}$/.test(uid) &&
        (uidCounts.get(uid) ?? 0) === 1 &&
        Boolean(p.proofFile) &&
        !p.serverError &&
        (!p.lookupNickname || Boolean(p.lookupConfirmed))
      );
    });

    if (!startersOk) return false;

    if (hasSubstitute) {
      const trimmedIgn = substitute.ign.trim();
      const uid = substitute.ff_uid.trim();
      return (
        trimmedIgn.length >= 1 &&
        trimmedIgn.length <= 20 &&
        /^\d{8,12}$/.test(uid) &&
        (uidCounts.get(uid) ?? 0) === 1 &&
        !substitute.serverError &&
        (!substitute.lookupNickname || Boolean(substitute.lookupConfirmed))
      );
    }

    return true;
  }, [starters, substitute, hasSubstitute, uidCounts]);

  const updateStarter = (index: number, patch: Partial<PlayerForm>) => {
    setStarters((prev) => {
      const next = [...prev] as [PlayerForm, PlayerForm, PlayerForm, PlayerForm];
      next[index] = { ...next[index], ...patch };
      return next;
    });
  };

  const handleScreenshotSelect = async (
    target: 'starter' | 'sub',
    index: number,
    file: File | undefined
  ) => {
    if (!file) return;
    try {
      const compressed = await compressProfileScreenshot(file);
      if (target === 'starter') {
        if (starters[index].proofPreviewUrl) {
          URL.revokeObjectURL(starters[index].proofPreviewUrl!);
        }
        updateStarter(index, {
          proofFile: compressed.file,
          proofPreviewUrl: compressed.previewUrl,
          proofSizeKb: compressed.sizeKb,
          proofError: undefined,
        });
      } else {
        if (substitute.proofPreviewUrl) {
          URL.revokeObjectURL(substitute.proofPreviewUrl);
        }
        setSubstitute((prev) => ({
          ...prev,
          proofFile: compressed.file,
          proofPreviewUrl: compressed.previewUrl,
          proofSizeKb: compressed.sizeKb,
          proofError: undefined,
        }));
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Invalid screenshot.';
      if (target === 'starter') {
        updateStarter(index, { proofError: msg });
      } else {
        setSubstitute((prev) => ({ ...prev, proofError: msg }));
      }
    }
  };

  const removeScreenshot = (target: 'starter' | 'sub', index: number) => {
    if (target === 'starter') {
      if (starters[index].proofPreviewUrl) {
        URL.revokeObjectURL(starters[index].proofPreviewUrl!);
      }
      updateStarter(index, {
        proofFile: undefined,
        proofPreviewUrl: undefined,
        proofSizeKb: undefined,
        proofError: undefined,
      });
    } else {
      if (substitute.proofPreviewUrl) {
        URL.revokeObjectURL(substitute.proofPreviewUrl);
      }
      setSubstitute((prev) => ({
        ...prev,
        proofFile: undefined,
        proofPreviewUrl: undefined,
        proofSizeKb: undefined,
        proofError: undefined,
      }));
    }
  };

  const focusField = (id: string) => {
    haptic('error');
    setInvalidField(id);
    window.setTimeout(() => {
      const el = document.getElementById(id);
      if (!el) return;
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      if (typeof (el as HTMLElement).focus === 'function') {
        (el as HTMLElement).focus({ preventScroll: true });
      }
    }, 80);
  };

  const validateStep1 = (): boolean => {
    setError(null);
    setInvalidField(null);
    if (squadName.trim().length < 2 || squadName.trim().length > 40) {
      setError('Squad name must be 2 to 40 characters.');
      focusField('squad-name');
      return false;
    }
    if (captainName.trim().length < 2) {
      setError('Captain full name is required.');
      focusField('captain-name');
      return false;
    }
    const phoneDigits = captainPhone.replace(/\D/g, '');
    if (phoneDigits.length < 10 || phoneDigits.length > 15) {
      setError('Enter a valid 10–15 digit captain phone number.');
      focusField('captain-phone');
      return false;
    }
    const waDigits = effectiveWhatsapp.replace(/\D/g, '');
    if (waDigits.length < 10 || waDigits.length > 15) {
      setError('Enter a valid 10–15 digit WhatsApp number.');
      focusField('captain-whatsapp');
      return false;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(captainEmail.trim())) {
      setError('Enter a valid captain email address.');
      focusField('captain-email');
      return false;
    }
    return true;
  };

  const handleStep2Next = async () => {
    setError(null);
    setStep2Attempted(true);

    if (!allStep2LocallyValid) {
      setError(
        'Please complete every player IGN, 8–12 digit Free Fire UID, and required profile screenshot.'
      );
      const list = hasSubstitute ? [...starters, substitute] : starters;
      const badIndex = list.findIndex((p) => !getPlayerValidation(p, true).isValid);
      if (badIndex >= 0) {
        const v = getPlayerValidation(list[badIndex], true);
        const base = badIndex === 4 ? 'player-sub' : `player-${badIndex}`;
        focusField(v.ignError ? `${base}-ign` : v.uidError ? `${base}-uid` : `${base}-proof`);
      }
      return;
    }

    setVerifyingPlayers(true);
    try {
      const payload = [
        ...starters.map((p) => ({ ign: p.ign.trim(), ff_uid: p.ff_uid.trim(), role: 'player' })),
        ...(hasSubstitute
          ? [
              {
                ign: substitute.ign.trim(),
                ff_uid: substitute.ff_uid.trim(),
                role: 'substitute',
              },
            ]
          : []),
      ];

      const data = await apiFetch<{
        allValid: boolean;
        results?: VerifyPlayerApiResult[];
      }>('/api/verify-players', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          squadName: squadName.trim(),
          captainPhone: captainPhone.trim(),
          players: payload,
        }),
      });

      const results = (data.results ?? []) as VerifyPlayerApiResult[];
      let hasBlocking = false;
      let needsLookupConfirm = false;

      setStarters((prev) => {
        const next = [...prev] as [PlayerForm, PlayerForm, PlayerForm, PlayerForm];
        for (let i = 0; i < 4; i++) {
          const r = results.find((item) => item.index === i);
          if (!r) continue;
          if (r.status !== 'ok') {
            hasBlocking = true;
            next[i] = { ...next[i], serverError: r.message || 'Invalid player' };
          } else {
            const newLookup = r.lookupNickname ?? undefined;
            const sameLookup = newLookup && next[i].lookupNickname === newLookup;
            if (newLookup && !(sameLookup && next[i].lookupConfirmed)) {
              needsLookupConfirm = true;
            }
            next[i] = {
              ...next[i],
              serverError: undefined,
              lookupNickname: newLookup,
              lookupConfirmed: sameLookup ? next[i].lookupConfirmed : false,
            };
          }
        }
        return next;
      });

      if (hasSubstitute) {
        const r = results.find((item) => item.index === 4);
        if (r) {
          if (r.status !== 'ok') {
            hasBlocking = true;
            setSubstitute((prev) => ({
              ...prev,
              serverError: r.message || 'Invalid substitute',
            }));
          } else {
            const newLookup = r.lookupNickname ?? undefined;
            const sameLookup = newLookup && substitute.lookupNickname === newLookup;
            if (newLookup && !(sameLookup && substitute.lookupConfirmed)) {
              needsLookupConfirm = true;
            }
            setSubstitute((prev) => ({
              ...prev,
              serverError: undefined,
              lookupNickname: newLookup,
              lookupConfirmed: sameLookup ? prev.lookupConfirmed : false,
            }));
          }
        }
      }

      if (hasBlocking || !data.allValid) {
        setError('Resolve the highlighted player errors before continuing.');
        return;
      }

      if (needsLookupConfirm) {
        setError('Confirm the found in-game name(s) below before proceeding.');
        return;
      }

      setStep(3);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setRegistrationToken(null);
      }
      setError(err instanceof ApiError ? err.message : API_ERROR_MESSAGES.UNREACHABLE);
    } finally {
      setVerifyingPlayers(false);
    }
  };

  const handleStepNext = (targetStep: 2 | 4) => {
    if (targetStep === 2 && !validateStep1()) return;
    if (targetStep === 4) {
      if (!agreeRules || !confirmAge) {
        setError('Please accept the Rules & Refund Policy and confirm player age eligibility.');
        return;
      }
      setError(null);
    }
    setStep(targetStep);
    haptic('tap');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handlePayNow = async () => {
    if (payInFlight.current) return;
    payInFlight.current = true;
    setError(null);
    setProcessing(true);

    try {
      let squadId = createdSquadId;
      let regToken = registrationToken;

      // 1. Register squad + players atomically on server
      if (!squadId || (!proofsUploaded && !regToken)) {
        const playersPayload = [
          ...starters.map((p) => ({
            ign: p.ign.trim(),
            ff_uid: p.ff_uid.trim(),
            role: 'player' as const,
          })),
          ...(hasSubstitute
            ? [
                {
                  ign: substitute.ign.trim(),
                  ff_uid: substitute.ff_uid.trim(),
                  role: 'substitute' as const,
                },
              ]
            : []),
        ];

        const regData = await apiFetch<{
          squadId: string;
          squadCode: string;
          status: string;
          registrationToken: string;
        }>('/api/register', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            squad_name: squadName.trim(),
            captain_name: captainName.trim(),
            captain_phone: captainPhone.trim(),
            captain_whatsapp: effectiveWhatsapp.trim(),
            captain_email: captainEmail.trim(),
            players: playersPayload,
          }),
        });

        squadId = regData.squadId;
        regToken = regData.registrationToken;
        setCreatedSquadId(squadId);
        setRegistrationToken(regToken);
      }

      // 2. Upload compressed player screenshots via server to private bucket "player-proofs"
      if (!proofsUploaded) {
        const formData = new FormData();
        formData.append('squadId', squadId!);
        if (regToken) {
          formData.append('registrationToken', regToken);
        }
        for (const p of starters) {
          if (p.proofFile) {
            formData.append(`proof_${p.ff_uid.trim()}`, p.proofFile);
          }
        }
        if (hasSubstitute && substitute.proofFile) {
          formData.append(`proof_${substitute.ff_uid.trim()}`, substitute.proofFile);
        }

        await uploadWithProgress(
          '/api/players/upload-proofs',
          formData,
          (percent) => setUploadProgress(percent)
        );
        setProofsUploaded(true);
        setUploadProgress(null);
      }

      // 3. Create server-enforced Razorpay order (14900 paise)
      const orderData = await apiFetch<{
        orderId: string;
        amount: number;
        currency: string;
        keyId?: string;
        squadId: string;
      }>('/api/payment/create-order', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ squadId }),
      });

      const keyId = orderData.keyId || import.meta.env.VITE_RAZORPAY_KEY_ID;
      if (!window.Razorpay || !keyId) {
        throw new Error(
          'Razorpay Checkout SDK or VITE_RAZORPAY_KEY_ID is missing. Check environment setup.'
        );
      }

      // 4. Open Razorpay Checkout modal
      const checkout = new window.Razorpay({
        key: keyId,
        amount: orderData.amount,
        currency: orderData.currency,
        name: EVENT_CONFIG.brand.presenter,
        description: `${EVENT_CONFIG.tournament.fullTitle} · Squad Entry`,
        order_id: orderData.orderId,
        prefill: {
          name: captainName.trim(),
          email: captainEmail.trim(),
          contact: captainPhone.trim(),
        },
        notes: {
          support_email: EVENT_CONFIG.contact.primaryEmail,
          support_phone: EVENT_CONFIG.contact.phoneDisplay,
        },
        theme: { color: '#FF5A1F' },
        handler: async (paymentResp: RazorpaySuccessResponse) => {
          setCheckoutOpen(false);
          setVerifying(true);
          setError(null);
          try {
            const verifyData = await apiFetch<{
              verified: boolean;
              orphanRecorded?: boolean;
              message?: string;
              squad?: {
                id: string;
                squadCode: string;
                squadName: string;
                players: ConfirmedPlayer[];
              };
            }>('/api/payment/verify', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(paymentResp),
            });
            if (!verifyData.verified) {
              throw new Error(
                `Payment signature verification failed. Contact ${EVENT_CONFIG.contact.primaryEmail} with your payment ID.`
              );
            }
            if (verifyData.orphanRecorded || !verifyData.squad) {
              setError(
                verifyData.message ||
                  `Your payment was verified, but slot recovery is needed. Contact ${EVENT_CONFIG.contact.primaryEmail} with your payment ID.`
              );
              return;
            }
            setConfirmedSquad(verifyData.squad);
            setDraftRestored(false);
            try {
              window.sessionStorage.removeItem(DRAFT_KEY);
            } catch {
              // Ignore storage failures.
            }
            haptic('success');
          } catch (verifyErr) {
            setError(
              verifyErr instanceof ApiError
                ? verifyErr.message
                : verifyErr instanceof Error &&
                    verifyErr.message.startsWith('Payment signature verification failed')
                  ? verifyErr.message
                  : API_ERROR_MESSAGES.SERVER_ERROR
            );
          } finally {
            setVerifying(false);
          }
        },
        modal: {
          ondismiss: () => {
            setCheckoutOpen(false);
            setProcessing(false);
          },
        },
      });

      checkout.on('payment.failed', (failResp) => {
        setCheckoutOpen(false);
        setProcessing(false);
        const reason = failResp.error?.description || failResp.error?.reason || 'Payment declined.';
        setError(`Payment failed: ${reason} You can safely retry ₹149 payment below.`);
      });

      setCheckoutOpen(true);
      checkout.open();
      setProcessing(false);
      setUploadProgress(null);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401 && !proofsUploaded) {
        setRegistrationToken(null);
      }
      const msg =
        err instanceof ApiError
          ? err.message
          : err instanceof Error && err.message.startsWith('Razorpay Checkout SDK')
            ? err.message
            : API_ERROR_MESSAGES.UNREACHABLE;
      setError(msg);
      setProcessing(false);
      setUploadProgress(null);
      haptic('error');
    } finally {
      payInFlight.current = false;
    }
  };

  const handleManualPrepare = async () => {
    if (payInFlight.current) return;
    payInFlight.current = true;
    setError(null);
    setProcessing(true);

    try {
      let squadId = createdSquadId;
      let squadCode = manualSquadCode;
      let regToken = registrationToken;

      if (!squadId || !squadCode || !regToken) {
        const playersPayload = [
          ...starters.map((p) => ({
            ign: p.ign.trim(),
            ff_uid: p.ff_uid.trim(),
            role: 'player' as const,
          })),
          ...(hasSubstitute
            ? [
                {
                  ign: substitute.ign.trim(),
                  ff_uid: substitute.ff_uid.trim(),
                  role: 'substitute' as const,
                },
              ]
            : []),
        ];

        const regData = await apiFetch<{
          squadId: string;
          squadCode: string;
          status: string;
          registrationToken: string;
        }>('/api/register', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            squad_name: squadName.trim(),
            captain_name: captainName.trim(),
            captain_phone: captainPhone.trim(),
            captain_whatsapp: effectiveWhatsapp.trim(),
            captain_email: captainEmail.trim(),
            players: playersPayload,
          }),
        });

        squadId = regData.squadId;
        squadCode = regData.squadCode;
        regToken = regData.registrationToken;
        setCreatedSquadId(squadId);
        setManualSquadCode(squadCode);
        setRegistrationToken(regToken);
      }

      if (!proofsUploaded) {
        const formData = new FormData();
        formData.append('squadId', squadId!);
        if (regToken) {
          formData.append('registrationToken', regToken);
        }
        for (const p of starters) {
          if (p.proofFile) {
            formData.append(`proof_${p.ff_uid.trim()}`, p.proofFile);
          }
        }
        if (hasSubstitute && substitute.proofFile) {
          formData.append(`proof_${substitute.ff_uid.trim()}`, substitute.proofFile);
        }

        await uploadWithProgress(
          '/api/players/upload-proofs',
          formData,
          (percent) => setUploadProgress(percent)
        );
        setProofsUploaded(true);
        setUploadProgress(null);
      }

      haptic('success');
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setRegistrationToken(null);
      }
      setError(err instanceof ApiError ? err.message : API_ERROR_MESSAGES.UNREACHABLE);
      haptic('error');
    } finally {
      setProcessing(false);
      setUploadProgress(null);
      payInFlight.current = false;
    }
  };

  const handleManualClaim = async () => {
    if (!createdSquadId || manualClaiming) return;
    setError(null);
    setManualClaiming(true);
    try {
      await apiFetch<{ ok: boolean }>('/api/register/manual-claim', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          squadId: createdSquadId,
          registrationToken,
        }),
      });
      setManualUnderReview(true);
      setDraftRestored(false);
      try {
        window.sessionStorage.removeItem(DRAFT_KEY);
      } catch {
        // Ignore storage failures.
      }
      haptic('success');
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setRegistrationToken(null);
      }
      setError(err instanceof ApiError ? err.message : API_ERROR_MESSAGES.UNREACHABLE);
      haptic('error');
    } finally {
      setManualClaiming(false);
    }
  };

  const handleCopyManualCode = async () => {
    if (!manualSquadCode) return;
    try {
      await navigator.clipboard.writeText(manualSquadCode);
      setCopiedManualCode(true);
      window.setTimeout(() => setCopiedManualCode(false), 2500);
    } catch {
      // Ignore clipboard failure
    }
  };

  const shareText = confirmedSquad
    ? `🔥 Squad "${confirmedSquad.squadName}" (${confirmedSquad.squadCode}) is officially locked in for ${EVENT_CONFIG.tournament.fullTitle} by ${EVENT_CONFIG.brand.presenter}! ₹8,000 Prize Pool 🏆 Verify here: ${window.location.origin}/status/${confirmedSquad.squadCode}`
    : '';

  const handleInstagramShare = async () => {
    if (navigator.share) {
      try {
        await navigator.share({
          title: EVENT_CONFIG.tournament.fullTitle,
          text: shareText,
          url: `${window.location.origin}/status/${confirmedSquad?.squadCode ?? ''}`,
        });
        return;
      } catch {
        // Fallback to clipboard copy
      }
    }
    await navigator.clipboard.writeText(shareText);
    setCopiedShare(true);
    window.setTimeout(() => setCopiedShare(false), 3000);
  };

  const renderPlayerCard = (
    p: PlayerForm,
    idx: number,
    isSub: boolean
  ) => {
    const isRequiredProof = !isSub;
    const v = getPlayerValidation(p, isRequiredProof);
    const base = isSub ? 'player-sub' : `player-${idx}`;
    const playerLabel = isSub ? 'Substitute' : `Player ${idx + 1}`;
    const ignErrorId = `${base}-ign-error`;
    const uidErrorId = `${base}-uid-error`;
    const proofErrorId = `${base}-proof-error`;

    return (
      <div
        key={isSub ? 'substitute' : idx}
        className={`space-y-3 rounded-xl border p-4 transition-colors ${
          v.isValid
            ? 'border-emerald-500/25 bg-emerald-500/[0.04]'
            : v.ignError || v.uidError || v.proofError
              ? 'border-red-500/30 bg-red-500/[0.04]'
              : 'border-white/[0.07] bg-white/[0.02]'
        }`}
      >
        {/* Header with green tick or red indicator */}
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold tracking-[0.12em] text-zinc-400 uppercase">
            {isSub ? 'Substitute (optional)' : `Player ${idx + 1} *`}
          </span>

          {v.isValid ? (
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-300">
              <CheckCircle2 className="h-3.5 w-3.5" />
              Valid
            </span>
          ) : (v.ignError || v.uidError || v.proofError) ? (
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-red-300">
              <XCircle className="h-3.5 w-3.5" />
              Check fields
            </span>
          ) : null}
        </div>

        {/* IGN + UID inputs */}
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <input
              id={`${base}-ign`}
              name={`${base}-ign`}
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              enterKeyHint="next"
              aria-label={`${playerLabel} in-game name`}
              aria-invalid={Boolean(v.ignError)}
              aria-describedby={v.ignError ? ignErrorId : undefined}
              value={p.ign}
              maxLength={20}
              onChange={(e) => {
                const val = e.target.value;
                if (isSub) {
                  setSubstitute((prev) => ({
                    ...prev,
                    ign: val,
                    touchedIgn: true,
                    serverError: undefined,
                  }));
                } else {
                  updateStarter(idx, {
                    ign: val,
                    touchedIgn: true,
                    serverError: undefined,
                  });
                }
              }}
              placeholder="In-Game Name (1–20 chars)"
              className="input-field"
            />
            {v.ignError && (
              <p id={ignErrorId} className="mt-1 text-xs font-semibold text-red-400">
                {v.ignError}
              </p>
            )}
          </div>

          <div>
            <input
              id={`${base}-uid`}
              name={`${base}-uid`}
              inputMode="numeric"
              pattern="[0-9]*"
              autoComplete="off"
              enterKeyHint="next"
              aria-label={`${playerLabel} Free Fire UID`}
              aria-invalid={Boolean(v.uidError)}
              aria-describedby={v.uidError ? uidErrorId : undefined}
              maxLength={12}
              value={p.ff_uid}
              onChange={(e) => {
                const val = e.target.value;
                if (isSub) {
                  setSubstitute((prev) => ({
                    ...prev,
                    ff_uid: val,
                    touchedUid: true,
                    serverError: undefined,
                    lookupNickname: undefined,
                    lookupConfirmed: false,
                  }));
                } else {
                  updateStarter(idx, {
                    ff_uid: val,
                    touchedUid: true,
                    serverError: undefined,
                    lookupNickname: undefined,
                    lookupConfirmed: false,
                  });
                }
              }}
              placeholder="Free Fire UID (8–12 digits)"
              className="input-field font-mono placeholder:font-sans"
            />
            {v.uidError && (
              <p id={uidErrorId} className="mt-1 text-xs font-semibold text-red-400">
                {v.uidError}
              </p>
            )}
          </div>
        </div>

        {/* Optional FF Lookup confirmation banner */}
        {p.lookupNickname && !p.lookupConfirmed && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#FFE600]/25 bg-[#FFE600]/[0.06] px-3 py-2 text-xs text-amber-100">
            <span>
              Found in-game name: <strong className="text-[#FFE600]">{p.lookupNickname}</strong>.
              Is this correct?
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  if (isSub) {
                    setSubstitute((prev) => ({
                      ...prev,
                      ign: p.lookupNickname!.slice(0, 20),
                      lookupConfirmed: true,
                    }));
                  } else {
                    updateStarter(idx, {
                      ign: p.lookupNickname!.slice(0, 20),
                      lookupConfirmed: true,
                    });
                  }
                }}
                className="rounded-md bg-[#FFE600] px-2.5 py-1 text-[11px] font-semibold text-[#08090C]"
              >
                Use this IGN
              </button>
              <button
                type="button"
                onClick={() => {
                  if (isSub) {
                    setSubstitute((prev) => ({ ...prev, lookupConfirmed: true }));
                  } else {
                    updateStarter(idx, { lookupConfirmed: true });
                  }
                }}
                className="rounded-md border border-white/15 px-2.5 py-1 text-[11px] font-medium text-white"
              >
                Keep my IGN
              </button>
            </div>
          </div>
        )}

        {/* Profile Screenshot Upload */}
        <div className="border-t border-white/[0.07] pt-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-zinc-400">
              <span className="font-medium text-white">
                In-game profile screenshot {isRequiredProof ? '*' : '(optional)'}
              </span>
              <span className="block text-[11px] text-muted">
                JPG/PNG/WebP, max 3 MB (auto-compressed)
              </span>
            </div>

            {p.proofPreviewUrl ? (
              <div className="flex items-center gap-3">
                <img
                  src={p.proofPreviewUrl}
                  alt={`Player ${isSub ? 'Sub' : idx + 1} profile screenshot`}
                  loading="lazy"
                  className="h-12 w-20 rounded-md border border-white/10 object-cover"
                />
                <div className="text-[11px] font-medium text-emerald-300">
                  {p.proofSizeKb} KB
                </div>
                <button
                  type="button"
                  onClick={() => removeScreenshot(isSub ? 'sub' : 'starter', idx)}
                  aria-label="Remove screenshot"
                  className="flex h-11 w-11 items-center justify-center rounded-lg border border-red-500/25 bg-red-500/10 text-red-300 transition-colors hover:bg-red-500/20"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <label
                id={`${base}-proof`}
                tabIndex={0}
                role="button"
                aria-label={`${playerLabel} upload in-game profile screenshot`}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    (e.currentTarget.querySelector('input[type="file"]') as HTMLInputElement | null)?.click();
                  }
                }}
                className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-lg border border-white/10 bg-white/[0.03] px-4 py-2 text-[11px] font-medium tracking-[0.08em] text-zinc-300 uppercase transition-colors hover:border-white/20 hover:text-white"
              >
                <ImagePlus className="h-4 w-4" />
                Upload screenshot
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={(e) =>
                    handleScreenshotSelect(
                      isSub ? 'sub' : 'starter',
                      idx,
                      e.target.files?.[0]
                    )
                  }
                />
              </label>
            )}
          </div>
          {v.proofError && (
            <p id={proofErrorId} className="mt-1.5 text-xs font-semibold text-red-400">
              {v.proofError}
            </p>
          )}
        </div>
      </div>
    );
  };

  return (
    <PageTransition>
      <PageMeta
        title="Register Squad (₹149)"
        description="Register your 4-player Free Fire Clash Squad roster and pay ₹149 via Razorpay before 18 December 2026, 23:59 IST."
        path="/register"
      />
      <div className="relative min-h-screen overflow-hidden pb-28 pt-[calc(var(--safe-top)+5.5rem)] sm:pt-28">
        <ParallaxBackground
          src={EVENT_CONFIG.assets.fortressGate}
          alt="RAGNAROK Registration"
          overlayOpacity={0.9}
          parallaxY={40}
        />

        <div className="relative z-20 mx-auto max-w-3xl px-4 sm:px-6">
          {availability.loading && !confirmedSquad ? (
            <Card className="p-6 sm:p-8" aria-busy="true" aria-live="polite">
              <span className="sr-only">Checking registration availability…</span>
              <div className="animate-pulse space-y-4">
                <div className="h-5 w-24 rounded bg-white/10" />
                <div className="h-9 w-3/4 rounded bg-white/10" />
                <div className="h-4 w-full rounded bg-white/[0.07]" />
                <div className="h-4 w-5/6 rounded bg-white/[0.07]" />
                <div className="mt-6 grid gap-3 sm:grid-cols-2">
                  <div className="h-12 rounded-xl bg-white/[0.05]" />
                  <div className="h-12 rounded-xl bg-white/[0.05]" />
                  <div className="h-12 rounded-xl bg-white/[0.05]" />
                  <div className="h-12 rounded-xl bg-white/[0.05]" />
                </div>
              </div>
            </Card>
          ) : !availability.isOpen && !confirmedSquad && !availability.verified ? (
            <Card className="p-7 text-center sm:p-10">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-red-500/25 bg-red-500/10 text-red-400">
                <Lock className="h-6 w-6" />
              </div>
              <div className="mt-4 flex justify-center">
                <Badge variant="neutral">Availability unavailable</Badge>
              </div>
              <h1 className="font-heading mt-4 text-3xl font-semibold tracking-tight text-white sm:text-4xl">
                We can&apos;t confirm slot availability
              </h1>
              <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-zinc-400">
                The tournament server could not be reached, so registration is paused to avoid
                taking a payment for an unconfirmed slot. Check your connection and try again.
              </p>
              <div className="mt-7 flex flex-wrap justify-center gap-3">
                <NeonButton
                  onClick={() => {
                    setAvailability((prev) => ({ ...prev, loading: true }));
                    setAvailabilityAttempt((n) => n + 1);
                  }}
                  variant="primary"
                  size="md"
                >
                  <RefreshCw className="h-4 w-4" />
                  Retry availability check
                </NeonButton>
                <NeonButton to="/status" variant="secondary" size="md">
                  Check squad status
                </NeonButton>
              </div>
            </Card>
          ) : !availability.isOpen && !confirmedSquad ? (
            <Card className="p-7 text-center sm:p-10">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-red-500/25 bg-red-500/10 text-red-400">
                <Lock className="h-6 w-6" />
              </div>
              <div className="mt-4 flex justify-center">
                <Badge variant="neutral">Registrations closed</Badge>
              </div>
              <h1 className="font-heading mt-4 text-3xl font-semibold tracking-tight text-white sm:text-4xl">
                Registrations closed
              </h1>
              <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-zinc-400">
                {availability.reason === 'capacity_full'
                  ? `All ${availability.maxSquads} tournament squad slots have been filled.`
                  : availability.reason === 'paused'
                    ? 'Registrations are currently paused by the Velom Visuals tournament admins.'
                    : `The registration deadline (${EVENT_CONFIG.tournament.registrationCloseDisplay}) has passed.`}
              </p>
              <div className="mt-7 flex flex-wrap justify-center gap-3">
                <NeonButton to="/status" variant="primary" size="md">
                  Check squad status
                </NeonButton>
                <NeonButton to="/tournament" variant="secondary" size="md">
                  View tournament info
                </NeonButton>
              </div>
            </Card>
          ) : confirmedSquad ? (
            <div className="space-y-6">
              <Card glow="yellow" className="p-6 sm:p-8">
                <div className="flex items-center gap-2.5 text-emerald-300">
                  <CheckCircle2 className="h-5 w-5 shrink-0" />
                  <span className="text-[11px] font-semibold tracking-[0.12em] uppercase">
                    Payment verified · Squad confirmed
                  </span>
                </div>

                <h1 className="font-heading mt-3 text-3xl font-semibold tracking-tight text-white sm:text-4xl">
                  Your slot is locked in
                </h1>
                <p className="mt-2 text-sm leading-relaxed text-zinc-400">
                  Save your Squad Code{' '}
                  <strong className="text-[#FFE600]">{confirmedSquad.squadCode}</strong> and
                  download your Digital Entry Pass below.
                </p>

                <div className="mt-6 flex flex-col gap-3 sm:flex-row">
                  <NeonButton
                    href={EVENT_CONFIG.links.whatsappUrl}
                    target="_blank"
                    rel="noreferrer"
                    variant="primary"
                    size="md"
                    className="w-full sm:w-auto"
                  >
                    <MessageCircle className="h-4 w-4" />
                    Join WhatsApp group
                  </NeonButton>

                  <NeonButton
                    href={`https://wa.me/?text=${encodeURIComponent(shareText)}`}
                    target="_blank"
                    rel="noreferrer"
                    variant="secondary"
                    size="md"
                    className="w-full sm:w-auto"
                  >
                    <Share2 className="h-4 w-4" />
                    Share on WhatsApp
                  </NeonButton>

                  <NeonButton
                    onClick={handleInstagramShare}
                    variant="secondary"
                    size="md"
                    className="w-full sm:w-auto"
                  >
                    {copiedShare ? (
                      <>
                        <Copy className="h-4 w-4" />
                        Caption copied
                      </>
                    ) : (
                      <>
                        <Instagram className="h-4 w-4" />
                        Share on Instagram
                      </>
                    )}
                  </NeonButton>
                </div>

                <div className="mt-5 border-t border-white/[0.07] pt-4 text-xs text-muted">
                  Need help?{' '}
                  <a
                    href={EVENT_CONFIG.contact.whatsappDirectUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-medium text-zinc-300 underline underline-offset-2 transition-colors hover:text-white"
                  >
                    Contact us on WhatsApp ({EVENT_CONFIG.contact.phoneDisplay})
                  </a>{' '}
                  or email{' '}
                  <a
                    href={EVENT_CONFIG.contact.primaryEmailHref}
                    className="font-medium text-zinc-300 underline underline-offset-2 transition-colors hover:text-white"
                  >
                    {EVENT_CONFIG.contact.primaryEmail}
                  </a>
                  .
                </div>
              </Card>

              <DigitalEntryPass
                squadCode={confirmedSquad.squadCode}
                squadName={confirmedSquad.squadName}
                players={confirmedSquad.players}
              />
            </div>
          ) : (
            <>
              <div className="mb-6">
                <Badge variant="neutral">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#FF5A1F]" />
                  Entry fee {EVENT_CONFIG.tournament.entryFeeDisplay} · Closes 18 Dec 2026
                </Badge>
                <h1 className="font-heading mt-3 text-3xl font-semibold tracking-tight text-white sm:text-4xl">
                  Squad registration
                </h1>
                <p className="mt-2 max-w-xl text-sm leading-relaxed text-zinc-400">
                  Four steps to lock your roster. Have each player&apos;s Free Fire UID and
                  in-game profile screenshot ready before you start.
                </p>
              </div>

              {/* Progress Bar */}
              <div className="mb-6 rounded-xl border border-white/[0.07] bg-[#0F1116] p-4 sm:mb-7">
                <div className="grid grid-cols-4 gap-1.5 sm:gap-2">
                  {STEP_LABELS.map((label, idx) => {
                    const num = (idx + 1) as 1 | 2 | 3 | 4;
                    const active = step === num;
                    const done = step > num;
                    return (
                      <div
                        key={label}
                        className="text-center"
                        aria-current={active ? 'step' : undefined}
                      >
                        <div
                          className={`mx-auto flex h-8 w-8 items-center justify-center rounded-full text-xs font-semibold transition ${
                            active
                              ? 'bg-[#FF5A1F] text-[#08090C]'
                              : done
                                ? 'bg-[#FFE600] text-[#08090C]'
                                : 'border border-white/10 bg-white/[0.03] text-muted'
                          }`}
                        >
                          {done ? '✓' : num}
                        </div>
                        <div
                          className={`mt-1.5 text-[10px] font-medium tracking-[0.04em] uppercase sm:text-[11px] sm:tracking-[0.08em] ${
                            active ? 'text-white' : done ? 'text-zinc-300' : 'text-muted-dim'
                          }`}
                        >
                          {label}
                        </div>
                      </div>
                    );
                  })}
                </div>
                <div className="mt-3 h-1 w-full overflow-hidden rounded-full bg-white/[0.07]">
                  <div
                    className="h-full rounded-full bg-[#FF5A1F] transition-all duration-300"
                    style={{ width: `${(step / 4) * 100}%` }}
                  />
                </div>
              </div>

              {error && (
                <div
                  role="alert"
                  aria-atomic="true"
                  className="mb-5 flex items-start gap-3 rounded-xl border border-red-500/25 bg-red-500/10 p-4 text-sm text-red-200"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
                  <span>{error}</span>
                </div>
              )}

              {/* STEP 1 */}
              {step === 1 && (
                <Card className="space-y-5">
                  <h2 className="font-heading flex items-center gap-2 text-lg font-semibold text-white">
                    <Users className="h-4 w-4 text-muted" />
                    Squad &amp; captain details
                  </h2>

                  {draftRestored && (
                    <div className="flex items-start gap-2 rounded-lg border border-[#1AD1FF]/20 bg-[#1AD1FF]/[0.06] px-3 py-2 text-[11px] leading-relaxed text-[#a8e9ff]">
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#1AD1FF]" />
                      <span className="flex-1">
                        Saved draft restored on this device. Phone, email and screenshots are never
                        stored.
                      </span>
                      <button
                        type="button"
                        onClick={() => setDraftRestored(false)}
                        className="-m-2 flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-[#a8e9ff]/70 transition-colors hover:text-white"
                        aria-label="Dismiss restored draft notice"
                      >
                        <XCircle className="h-4 w-4" />
                      </button>
                    </div>
                  )}

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="sm:col-span-2">
                      <label
                        htmlFor="squad-name"
                        className="mb-1.5 block text-[11px] font-semibold tracking-[0.1em] text-zinc-400 uppercase"
                      >
                        SQUAD NAME *
                      </label>
                      <input
                        id="squad-name"
                        name="squadName"
                        autoComplete="organization"
                        enterKeyHint="next"
                        aria-invalid={invalidField === 'squad-name'}
                        value={squadName}
                        onChange={(e) => {
                          setSquadName(e.target.value);
                          if (invalidField === 'squad-name') setInvalidField(null);
                        }}
                        placeholder="e.g. Frostbite Esports"
                        maxLength={40}
                        className="input-field"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="captain-name"
                        className="mb-1.5 block text-[11px] font-semibold tracking-[0.1em] text-zinc-400 uppercase"
                      >
                        CAPTAIN FULL NAME *
                      </label>
                      <input
                        id="captain-name"
                        name="captainName"
                        autoComplete="name"
                        enterKeyHint="next"
                        aria-invalid={invalidField === 'captain-name'}
                        value={captainName}
                        onChange={(e) => {
                          setCaptainName(e.target.value);
                          if (invalidField === 'captain-name') setInvalidField(null);
                        }}
                        placeholder="Captain name"
                        maxLength={60}
                        className="input-field"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="captain-email"
                        className="mb-1.5 block text-[11px] font-semibold tracking-[0.1em] text-zinc-400 uppercase"
                      >
                        CAPTAIN EMAIL *
                      </label>
                      <input
                        id="captain-email"
                        name="captainEmail"
                        type="email"
                        inputMode="email"
                        autoComplete="email"
                        autoCapitalize="off"
                        spellCheck={false}
                        enterKeyHint="next"
                        aria-invalid={invalidField === 'captain-email'}
                        value={captainEmail}
                        onChange={(e) => {
                          setCaptainEmail(e.target.value);
                          if (invalidField === 'captain-email') setInvalidField(null);
                        }}
                        placeholder="captain@example.com"
                        className="input-field"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="captain-phone"
                        className="mb-1.5 block text-[11px] font-semibold tracking-[0.1em] text-zinc-400 uppercase"
                      >
                        CAPTAIN PHONE NUMBER *
                      </label>
                      <input
                        id="captain-phone"
                        name="captainPhone"
                        type="tel"
                        inputMode="tel"
                        autoComplete="tel-national"
                        enterKeyHint="next"
                        aria-invalid={invalidField === 'captain-phone'}
                        value={captainPhone}
                        onChange={(e) => {
                          setCaptainPhone(e.target.value);
                          if (invalidField === 'captain-phone') setInvalidField(null);
                        }}
                        placeholder="10-digit mobile number"
                        className="input-field"
                      />
                    </div>

                    <div>
                      <div className="mb-1.5 flex items-center justify-between gap-2">
                        <label
                          htmlFor="captain-whatsapp"
                          className="text-[11px] font-semibold tracking-[0.1em] text-zinc-400 uppercase"
                        >
                          Captain WhatsApp *
                        </label>
                        <button
                          type="button"
                          onClick={() => setSameAsPhone((prev) => !prev)}
                          className="-my-2 inline-flex min-h-[44px] items-center px-1 text-[11px] font-medium text-[#FFE600] underline underline-offset-2"
                        >
                          {sameAsPhone ? 'Use different number' : 'Same as phone'}
                        </button>
                      </div>
                      <input
                        id="captain-whatsapp"
                        name="captainWhatsapp"
                        type="tel"
                        inputMode="tel"
                        autoComplete="tel"
                        enterKeyHint="done"
                        aria-invalid={invalidField === 'captain-whatsapp'}
                        disabled={sameAsPhone}
                        value={effectiveWhatsapp}
                        onChange={(e) => {
                          setCaptainWhatsapp(e.target.value);
                          if (invalidField === 'captain-whatsapp') setInvalidField(null);
                        }}
                        placeholder="WhatsApp number"
                        className="input-field disabled:opacity-60"
                      />
                    </div>
                  </div>

                  <div className="pt-2">
                    <NeonButton
                      onClick={() => handleStepNext(2)}
                      variant="primary"
                      size="lg"
                      className="w-full"
                    >
                      Continue to players
                      <ArrowRight className="h-4 w-4" />
                    </NeonButton>
                  </div>
                </Card>
              )}

              {/* STEP 2 */}
              {step === 2 && (
                <Card className="space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="font-heading text-lg font-semibold text-white">
                      Verify players &amp; proofs
                    </h2>
                    <span className="text-[11px] text-muted">
                      8–12 digit UIDs + 4 screenshots required
                    </span>
                  </div>

                  <div className="space-y-4">
                    {starters.map((p, idx) => renderPlayerCard(p, idx, false))}
                  </div>

                  <div className="border-t border-white/[0.07] pt-4">
                    <button
                      type="button"
                      onClick={() => setHasSubstitute((prev) => !prev)}
                      className="inline-flex min-h-[44px] items-center gap-2 text-[11px] font-medium tracking-[0.08em] text-zinc-300 uppercase transition-colors hover:text-white"
                    >
                      <UserPlus className="h-4 w-4" />
                      {hasSubstitute
                        ? 'Remove optional substitute'
                        : '+ Add 1 optional substitute player'}
                    </button>

                    {hasSubstitute && (
                      <div className="mt-3">{renderPlayerCard(substitute, 4, true)}</div>
                    )}
                  </div>

                  <div className="flex flex-col-reverse gap-3 pt-2 sm:flex-row">
                    <NeonButton
                      onClick={() => {
                        setError(null);
                        setStep(1);
                      }}
                      variant="secondary"
                      size="lg"
                      disabled={verifyingPlayers}
                      className="w-full sm:w-auto"
                    >
                      <ArrowLeft className="h-4 w-4" />
                      Back
                    </NeonButton>

                    <NeonButton
                      onClick={handleStep2Next}
                      disabled={verifyingPlayers || !allStep2LocallyValid}
                      variant="primary"
                      size="lg"
                      className="w-full flex-1"
                    >
                      {verifyingPlayers ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          Verifying players…
                        </>
                      ) : (
                        <>
                          Review registration
                          <ArrowRight className="h-4 w-4" />
                        </>
                      )}
                    </NeonButton>
                  </div>
                </Card>
              )}

              {/* STEP 3 */}
              {step === 3 && (
                <Card className="space-y-6">
                  <h2 className="font-heading text-lg font-semibold text-white">
                    Review roster &amp; rules
                  </h2>

                  <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-4">
                    <div className="flex items-center justify-between border-b border-white/[0.07] pb-2.5">
                      <span className="text-[11px] font-semibold tracking-[0.1em] text-muted uppercase">
                        Squad &amp; captain
                      </span>
                      <button
                        type="button"
                        onClick={() => setStep(1)}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-300 transition-colors hover:text-white"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                        Edit
                      </button>
                    </div>
                    <div className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
                      <div>
                        <span className="text-zinc-400">Squad:</span>{' '}
                        <strong className="text-white">{squadName}</strong>
                      </div>
                      <div>
                        <span className="text-zinc-400">Captain:</span>{' '}
                        <strong className="text-white">{captainName}</strong>
                      </div>
                      <div>
                        <span className="text-zinc-400">Phone:</span>{' '}
                        <span className="text-zinc-200">{captainPhone}</span>
                      </div>
                      <div>
                        <span className="text-zinc-400">WhatsApp:</span>{' '}
                        <span className="text-zinc-200">{effectiveWhatsapp}</span>
                      </div>
                      <div className="sm:col-span-2">
                        <span className="text-zinc-400">Email:</span>{' '}
                        <span className="text-zinc-200">{captainEmail}</span>
                      </div>
                    </div>
                  </div>

                  <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-4">
                    <div className="flex items-center justify-between border-b border-white/[0.07] pb-2.5">
                      <span className="text-[11px] font-semibold tracking-[0.1em] text-muted uppercase">
                        Verified players &amp; screenshots
                      </span>
                      <button
                        type="button"
                        onClick={() => setStep(2)}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-300 transition-colors hover:text-white"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                        Edit
                      </button>
                    </div>
                    <div className="mt-3 grid gap-3 sm:grid-cols-2">
                      {starters.map((p, i) => (
                        <div key={i} className="flex items-center gap-3 text-sm text-zinc-200">
                          {p.proofPreviewUrl && (
                            <img
                              src={p.proofPreviewUrl}
                              alt={`P${i + 1}`}
                              className="h-10 w-14 rounded-md border border-white/10 object-cover"
                            />
                          )}
                          <div>
                            <div>
                              <span className="text-[11px] font-medium text-muted">P{i + 1}</span>{' '}
                              <strong className="text-white">{p.ign}</strong>
                            </div>
                            <div className="font-mono text-xs text-muted">{p.ff_uid}</div>
                          </div>
                        </div>
                      ))}
                      {hasSubstitute && (
                        <div className="flex items-center gap-3 text-sm text-zinc-200 sm:col-span-2">
                          {substitute.proofPreviewUrl && (
                            <img
                              src={substitute.proofPreviewUrl}
                              alt="Sub"
                              className="h-10 w-14 rounded-md border border-white/10 object-cover"
                            />
                          )}
                          <div>
                            <span className="text-[11px] font-medium text-muted">SUB</span>{' '}
                            <strong className="text-white">{substitute.ign}</strong>{' '}
                            <span className="font-mono text-xs text-muted">
                              ({substitute.ff_uid})
                            </span>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="space-y-3 border-t border-white/[0.07] pt-4">
                    <label className="flex min-h-[44px] cursor-pointer items-start gap-3 text-sm text-zinc-400">
                      <input
                        type="checkbox"
                        checked={agreeRules}
                        onChange={(e) => setAgreeRules(e.target.checked)}
                        className="mt-1 h-5 w-5 shrink-0 accent-[#FF5A1F]"
                      />
                      <span>
                        I agree to the{' '}
                        <Link
                          to="/rules"
                          target="_blank"
                          className="font-medium text-white underline underline-offset-2"
                        >
                          Rules
                        </Link>
                        ,{' '}
                        <Link
                          to="/terms"
                          target="_blank"
                          className="font-medium text-white underline underline-offset-2"
                        >
                          Terms &amp; Conditions
                        </Link>
                        ,{' '}
                        <Link
                          to="/privacy"
                          target="_blank"
                          className="font-medium text-white underline underline-offset-2"
                        >
                          Privacy Policy
                        </Link>
                        , and{' '}
                        <Link
                          to="/refund-policy"
                          target="_blank"
                          className="font-medium text-white underline underline-offset-2"
                        >
                          Refund Policy
                        </Link>{' '}
                        (including the non-refundable ₹149 entry policy).{' '}
                        <Link
                          to="/contact"
                          target="_blank"
                          className="text-zinc-300 underline underline-offset-2 hover:text-white"
                        >
                          Need help?
                        </Link>
                      </span>
                    </label>

                    <label className="flex min-h-[44px] cursor-pointer items-start gap-3 text-sm text-zinc-400">
                      <input
                        type="checkbox"
                        checked={confirmAge}
                        onChange={(e) => setConfirmAge(e.target.checked)}
                        className="mt-1 h-5 w-5 shrink-0 accent-[#FF5A1F]"
                      />
                      <span>
                        I confirm all registered players meet tournament age guidelines and play on
                        Free Fire India Server mobile devices.
                      </span>
                    </label>
                  </div>

                  <div className="flex flex-col-reverse gap-3 pt-2 sm:flex-row">
                    <NeonButton
                      onClick={() => setStep(2)}
                      variant="secondary"
                      size="lg"
                      className="w-full sm:w-auto"
                    >
                      <ArrowLeft className="h-4 w-4" />
                      Back
                    </NeonButton>
                    <NeonButton
                      onClick={() => handleStepNext(4)}
                      variant="primary"
                      size="lg"
                      className="w-full flex-1"
                    >
                      Proceed to payment
                      <ArrowRight className="h-4 w-4" />
                    </NeonButton>
                  </div>
                </Card>
              )}

              {/* STEP 4 */}
              {step === 4 && (
                <Card className="space-y-6">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="font-heading text-lg font-semibold text-white">
                      {manualUnderReview
                        ? 'Payment under review'
                        : `Complete ${EVENT_CONFIG.tournament.entryFeeDisplay} entry payment`}
                    </h2>
                    <Badge variant={manualUnderReview ? 'yellow' : 'neutral'}>
                      {availability.useManualPayment ? 'Manual Payment' : 'Razorpay'}
                    </Badge>
                  </div>

                  <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-5">
                    <div className="flex items-center justify-between text-sm">
                      <span className="text-zinc-400">Squad</span>
                      <strong className="font-medium text-white">{squadName}</strong>
                    </div>
                    <div className="mt-2 flex items-center justify-between text-sm">
                      <span className="text-zinc-400">Roster &amp; proofs</span>
                      <span className="text-zinc-300">
                        4 starters{hasSubstitute ? ' + 1 sub' : ''} · Verified
                      </span>
                    </div>
                    <div className="mt-4 flex items-baseline justify-between border-t border-white/[0.07] pt-4">
                      <span className="text-[11px] font-semibold tracking-[0.1em] text-muted uppercase">
                        Total entry fee
                      </span>
                      <span className="font-stat text-4xl text-[#FFE600]">
                        {EVENT_CONFIG.tournament.entryFeeDisplay}
                      </span>
                    </div>
                  </div>

                  {processing && uploadProgress !== null && (
                    <div>
                      <div className="flex items-center justify-between text-[11px] text-zinc-400">
                        <span>Uploading profile screenshots</span>
                        <span className="font-mono text-zinc-300">{uploadProgress}%</span>
                      </div>
                      <div
                        className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/10"
                        role="progressbar"
                        aria-label="Screenshot upload progress"
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={uploadProgress}
                      >
                        <div
                          className="h-full rounded-full bg-[#FF5A1F] transition-[width] duration-200"
                          style={{ width: `${uploadProgress}%` }}
                        />
                      </div>
                    </div>
                  )}

                  {availability.useManualPayment ? (
                    manualUnderReview && manualSquadCode ? (
                      <div className="space-y-5">
                        <div className="rounded-xl border border-[#FFE600]/25 bg-[#FFE600]/[0.06] p-5">
                          <div className="flex items-start gap-3">
                            <Clock className="mt-0.5 h-5 w-5 shrink-0 text-[#FFE600]" />
                            <div className="space-y-2">
                              <div className="font-heading text-base font-semibold text-white">
                                Payment under review
                              </div>
                              <p className="text-sm leading-relaxed text-zinc-300">
                                Thanks! Your squad{' '}
                                <span className="font-mono font-semibold text-[#FFE600]">
                                  {manualSquadCode}
                                </span>{' '}
                                is saved and queued for manual verification. You do not need to pay
                                again — check your status below once an organizer confirms your
                                payment.
                              </p>
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-col gap-3 sm:flex-row">
                          <NeonButton
                            to={`/status/${manualSquadCode}`}
                            variant="primary"
                            size="lg"
                            className="w-full flex-1"
                          >
                            Check squad status
                            <ArrowRight className="h-4 w-4" />
                          </NeonButton>
                          <NeonButton
                            href={EVENT_CONFIG.contact.whatsappDirectUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            variant="secondary"
                            size="lg"
                            className="w-full sm:w-auto"
                          >
                            <MessageCircle className="h-4 w-4" />
                            WhatsApp support
                          </NeonButton>
                        </div>
                      </div>
                    ) : manualSquadCode && proofsUploaded ? (
                      <div className="space-y-5">
                        <div className="rounded-xl border border-[#FF5A1F]/30 bg-[#FF5A1F]/[0.07] p-5">
                          <div className="text-[11px] font-semibold tracking-[0.12em] text-zinc-400 uppercase">
                            Your Squad Code
                          </div>
                          <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
                            <span className="font-mono text-2xl font-bold tracking-wider text-[#FFE600]">
                              {manualSquadCode}
                            </span>
                            <button
                              type="button"
                              onClick={() => void handleCopyManualCode()}
                              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-3 text-xs font-medium text-zinc-200 transition-colors hover:border-white/20 hover:bg-white/[0.08]"
                            >
                              <Copy className="h-3.5 w-3.5" />
                              {copiedManualCode ? 'Copied!' : 'Copy code'}
                            </button>
                          </div>
                          <p className="mt-3 text-sm leading-relaxed text-zinc-200">
                            Enter this Squad Code on the payment page:{' '}
                            <strong className="font-mono text-[#FFE600]">
                              {manualSquadCode}
                            </strong>
                            , then come back and click <strong>I&apos;ve paid</strong>.
                          </p>
                        </div>

                        <div className="flex flex-col gap-3 sm:flex-row">
                          <NeonButton
                            href={PAYMENT_PAGE_URL}
                            target="_blank"
                            rel="noopener noreferrer"
                            variant="primary"
                            size="lg"
                            className="w-full flex-1"
                          >
                            PAY ₹149
                            <ExternalLink className="h-4 w-4" />
                          </NeonButton>

                          <NeonButton
                            onClick={handleManualClaim}
                            disabled={manualClaiming}
                            variant="secondary"
                            size="lg"
                            className="w-full flex-1"
                          >
                            {manualClaiming ? (
                              <>
                                <Loader2 className="h-4 w-4 animate-spin" />
                                Submitting…
                              </>
                            ) : (
                              <>
                                <CheckCircle2 className="h-4 w-4" />
                                I&apos;ve paid
                              </>
                            )}
                          </NeonButton>
                        </div>

                        <div className="flex items-start gap-2 text-xs text-zinc-400">
                          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#FF5A1F]" />
                          <span>
                            Squad registrations without a payment claim expire after 48 hours. Need
                            help?{' '}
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
                      </div>
                    ) : (
                      <>
                        <div className="flex flex-col-reverse gap-3 sm:flex-row">
                          {!createdSquadId && (
                            <NeonButton
                              onClick={() => setStep(3)}
                              variant="secondary"
                              size="lg"
                              disabled={processing}
                              className="w-full sm:w-auto"
                            >
                              <ArrowLeft className="h-4 w-4" />
                              Back
                            </NeonButton>
                          )}

                          <NeonButton
                            onClick={handleManualPrepare}
                            disabled={processing}
                            variant="primary"
                            size="lg"
                            className="w-full flex-1"
                          >
                            {processing ? (
                              <>
                                <Loader2 className="h-4 w-4 animate-spin" />
                                {uploadProgress !== null
                                  ? `Uploading proofs… ${uploadProgress}%`
                                  : 'Saving squad & generating code…'}
                              </>
                            ) : (
                              <>
                                <CreditCard className="h-4 w-4" />
                                Get Squad Code &amp; PAY ₹149
                                <Zap className="h-4 w-4 fill-black" />
                              </>
                            )}
                          </NeonButton>
                        </div>

                        <div className="flex items-start gap-2 text-xs text-zinc-400">
                          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#FF5A1F]" />
                          <span>
                            We will save your squad, upload player proofs, and give you a Squad Code
                            to enter on the official Razorpay payment page. Support:{' '}
                            <a
                              href={EVENT_CONFIG.contact.primaryEmailHref}
                              className="font-medium text-zinc-300 underline underline-offset-2 transition-colors hover:text-white"
                            >
                              {EVENT_CONFIG.contact.primaryEmail}
                            </a>
                          </span>
                        </div>
                      </>
                    )
                  ) : (
                    <>
                      {verifying && (
                        <div className="flex items-center gap-3 rounded-xl border border-[#FFE600]/25 bg-[#FFE600]/[0.06] p-4 text-sm font-medium text-[#FFE600]">
                          <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
                          <span>
                            Verifying HMAC-SHA256 payment signature on server and issuing Squad
                            Code…
                          </span>
                        </div>
                      )}

                      <div className="flex flex-col-reverse gap-3 sm:flex-row">
                        {!createdSquadId && (
                          <NeonButton
                            onClick={() => setStep(3)}
                            variant="secondary"
                            size="lg"
                            disabled={processing || verifying}
                            className="w-full sm:w-auto"
                          >
                            <ArrowLeft className="h-4 w-4" />
                            Back
                          </NeonButton>
                        )}

                        <NeonButton
                          onClick={handlePayNow}
                          disabled={processing || verifying || checkoutOpen}
                          variant="primary"
                          size="lg"
                          className="w-full flex-1"
                        >
                          {processing ? (
                            <>
                              <Loader2 className="h-4 w-4 animate-spin" />
                              {uploadProgress !== null
                                ? `Uploading proofs… ${uploadProgress}%`
                                : 'Preparing Razorpay checkout…'}
                            </>
                          ) : (
                            <>
                              <CreditCard className="h-4 w-4" />
                              {createdSquadId ? 'Retry ₹149 payment' : 'Pay ₹149 via Razorpay'}
                              <Zap className="h-4 w-4 fill-black" />
                            </>
                          )}
                        </NeonButton>
                      </div>

                      <div className="flex items-start gap-2 text-xs text-zinc-400">
                        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#FF5A1F]" />
                        <span>
                          Your squad slot is confirmed only after server-side Razorpay signature
                          verification succeeds. Support:{' '}
                          <a
                            href={EVENT_CONFIG.contact.primaryEmailHref}
                            className="font-medium text-zinc-300 underline underline-offset-2 transition-colors hover:text-white"
                          >
                            {EVENT_CONFIG.contact.primaryEmail}
                          </a>
                        </span>
                      </div>
                    </>
                  )}
                </Card>
              )}
            </>
          )}
        </div>
      </div>
    </PageTransition>
  );
}
