import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock,
  Edit3,
  Loader2,
  Lock,
  MessageCircle,
  RefreshCw,
  UserPlus,
  Users,
  XCircle,
} from 'lucide-react';
import { PageTransition } from '../components/layout/PageTransition';
import { UpiPaymentBox } from '../components/register/UpiPaymentBox';
import { PageMeta } from '../components/seo/PageMeta';
import {
  Badge,
  Card,
  NeonButton,
  ParallaxBackground,
} from '../components/ui';
import { EVENT_CONFIG } from '../config/event';
import {
  API_ERROR_MESSAGES,
  ApiError,
  apiFetch,
} from '../lib/api';
import {
  formatDeadlineDisplay,
  formatDeadlineShort,
  formatMatchDayShort,
  useEventSettings,
} from '../lib/eventSettings';
import { haptic } from '../lib/haptics';
import { EMAIL_RE, normalizeIndianMobile } from '../lib/playerContact';
import { saveSquadSession } from '../lib/squadSession';

interface AvailabilityState {
  loading: boolean;
  /** True only when the server confirmed the live state (never inferred). */
  verified: boolean;
  isOpen: boolean;
  reason: string;
  confirmedCount: number;
  maxSquads: number;
}

interface PlayerForm {
  name: string;
  mobile: string;
  email: string;
  touchedName?: boolean;
  touchedMobile?: boolean;
  touchedEmail?: boolean;
  serverNameError?: string;
  serverMobileError?: string;
  serverEmailError?: string;
}

interface VerifyPlayerApiResult {
  index: number;
  mobile: string;
  status: 'ok' | 'duplicate_in_tournament' | 'invalid';
  message?: string;
  nameError?: string;
  mobileError?: string;
  emailError?: string;
  skipped?: boolean;
}

const STEP_LABELS = ['Squad Details', 'Players', 'Review', 'Pay ₹149'];

const INITIAL_STARTERS: [PlayerForm, PlayerForm, PlayerForm, PlayerForm] = [
  { name: '', mobile: '', email: '' },
  { name: '', mobile: '', email: '' },
  { name: '', mobile: '', email: '' },
  { name: '', mobile: '', email: '' },
];

const EMPTY_SUB: PlayerForm = { name: '', mobile: '', email: '' };

/**
 * Draft persistence in sessionStorage (tab-scoped, cleared on confirmation).
 * Version bumped to v2 so legacy v1 (IGN/UID) drafts are ignored.
 */
const DRAFT_KEY = 'ragnarok.register.draft.v2';

interface RegistrationDraft {
  squadName: string;
  captainName: string;
  captainPhone: string;
  sameAsPhone: boolean;
  captainWhatsapp: string;
  captainEmail: string;
  hasSubstitute: boolean;
  starters: { name: string; mobile: string; email: string }[];
  substitute: { name: string; mobile: string; email: string };
  agreeRules: boolean;
  confirmAge: boolean;
  confirmPlayerConsent: boolean;
}

function draftString(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function draftRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object'
    ? (value as Record<string, unknown>)
    : {};
}

function draftPlayer(value: unknown): { name: string; mobile: string; email: string } {
  const record = draftRecord(value);
  return {
    name: draftString(record.name),
    mobile: draftString(record.mobile),
    email: draftString(record.email),
  };
}

function readInitialDraft(): RegistrationDraft | null {
  try {
    const raw = window.sessionStorage.getItem(DRAFT_KEY);
    if (!raw) return null;

    const parsed = JSON.parse(raw) as unknown;
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    const draft = parsed as Record<string, unknown>;
    const starters = Array.isArray(draft.starters) ? draft.starters.slice(0, 4) : [];

    return {
      squadName: draftString(draft.squadName),
      captainName: draftString(draft.captainName),
      captainPhone: draftString(draft.captainPhone),
      sameAsPhone: draft.sameAsPhone === undefined ? true : Boolean(draft.sameAsPhone),
      captainWhatsapp: draftString(draft.captainWhatsapp),
      captainEmail: draftString(draft.captainEmail),
      hasSubstitute: Boolean(draft.hasSubstitute),
      starters: starters.map(draftPlayer),
      substitute: draftPlayer(draft.substitute),
      agreeRules: Boolean(draft.agreeRules),
      confirmAge: Boolean(draft.confirmAge),
      confirmPlayerConsent: Boolean(draft.confirmPlayerConsent),
    };
  } catch {
    return null;
  }
}

function isPlayerEmpty(p: PlayerForm): boolean {
  return !p.name.trim() && !p.mobile.trim() && !p.email.trim();
}

export function RegisterPage() {
  const eventSettings = useEventSettings();
  const [availability, setAvailability] = useState<AvailabilityState>(() => {
    const expired = Date.now() > new Date(eventSettings.deadline).getTime();
    return {
      loading: true,
      verified: false,
      isOpen: !expired,
      reason: expired ? 'deadline_passed' : 'open',
      confirmedCount: eventSettings.confirmedCount,
      maxSquads: eventSettings.maxSquads,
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
  const [captainPhone, setCaptainPhone] = useState(() =>
    typeof initialDraft?.captainPhone === 'string' ? initialDraft.captainPhone : ''
  );
  const [sameAsPhone, setSameAsPhone] = useState(() =>
    initialDraft?.sameAsPhone !== undefined ? Boolean(initialDraft.sameAsPhone) : true
  );
  const [captainWhatsapp, setCaptainWhatsapp] = useState(() =>
    typeof initialDraft?.captainWhatsapp === 'string' ? initialDraft.captainWhatsapp : ''
  );
  const [captainEmail, setCaptainEmail] = useState(() =>
    typeof initialDraft?.captainEmail === 'string' ? initialDraft.captainEmail : ''
  );

  // Step 2: Players
  const [starters, setStarters] = useState<[PlayerForm, PlayerForm, PlayerForm, PlayerForm]>(() =>
    Array.isArray(initialDraft?.starters) && initialDraft.starters.length === 4
      ? (INITIAL_STARTERS.map((p, i) => ({
          ...p,
          name: initialDraft.starters[i]?.name ?? '',
          mobile: initialDraft.starters[i]?.mobile ?? '',
          email: initialDraft.starters[i]?.email ?? '',
        })) as [PlayerForm, PlayerForm, PlayerForm, PlayerForm])
      : INITIAL_STARTERS
  );
  const [hasSubstitute, setHasSubstitute] = useState(() =>
    Boolean(initialDraft?.hasSubstitute)
  );
  const [substitute, setSubstitute] = useState<PlayerForm>(() =>
    initialDraft?.substitute
      ? {
          name: initialDraft.substitute.name ?? '',
          mobile: initialDraft.substitute.mobile ?? '',
          email: initialDraft.substitute.email ?? '',
        }
      : EMPTY_SUB
  );
  const [step2Attempted, setStep2Attempted] = useState(false);
  const [verifyingPlayers, setVerifyingPlayers] = useState(false);

  // Step 3: Agreements & Consent
  const [agreeRules, setAgreeRules] = useState(() => Boolean(initialDraft?.agreeRules));
  const [confirmAge, setConfirmAge] = useState(() => Boolean(initialDraft?.confirmAge));
  const [confirmPlayerConsent, setConfirmPlayerConsent] = useState(() =>
    Boolean(initialDraft?.confirmPlayerConsent)
  );

  // Step 4: Server & UPI Payment state
  const [createdSquadId, setCreatedSquadId] = useState<string | null>(null);
  const [createdSquadCode, setCreatedSquadCode] = useState<string | null>(null);
  const [registrationToken, setRegistrationToken] = useState<string | null>(null);
  const [processing, setProcessing] = useState(false);
  const [upiUnderReview, setUpiUnderReview] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [invalidField, setInvalidField] = useState<string | null>(null);
  const [draftRestored, setDraftRestored] = useState(() =>
    Boolean(
      initialDraft &&
        (initialDraft.squadName?.trim() ||
          initialDraft.captainName?.trim() ||
          initialDraft.captainPhone?.trim() ||
          initialDraft.captainEmail?.trim() ||
          initialDraft.starters?.some(
            (p) => p.name?.trim() || p.mobile?.trim() || p.email?.trim()
          ))
    )
  );
  const skipInitialPersist = useRef(true);
  const payInFlight = useRef(false);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 10_000);

    apiFetch<{
      isOpen?: boolean;
      reason?: string;
      confirmedCount?: number;
      maxSquads?: number;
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
        });
      })
      .catch(() => {
        if (!active) return;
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

  // Persist tab-scoped progress in sessionStorage
  useEffect(() => {
    if (skipInitialPersist.current) {
      skipInitialPersist.current = false;
      return;
    }
    try {
      const isEmpty =
        !squadName.trim() &&
        !captainName.trim() &&
        !captainPhone.trim() &&
        !captainEmail.trim() &&
        starters.every(isPlayerEmpty) &&
        isPlayerEmpty(substitute);
      if (isEmpty) return;
      const draft: RegistrationDraft = {
        squadName,
        captainName,
        captainPhone,
        sameAsPhone,
        captainWhatsapp,
        captainEmail,
        hasSubstitute,
        starters: starters.map(({ name, mobile, email }) => ({ name, mobile, email })),
        substitute: {
          name: substitute.name,
          mobile: substitute.mobile,
          email: substitute.email,
        },
        agreeRules,
        confirmAge,
        confirmPlayerConsent,
      };
      window.sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
    } catch {
      // Ignore storage failures.
    }
  }, [
    squadName,
    captainName,
    captainPhone,
    sameAsPhone,
    captainWhatsapp,
    captainEmail,
    hasSubstitute,
    starters,
    substitute,
    agreeRules,
    confirmAge,
    confirmPlayerConsent,
  ]);

  const effectiveWhatsapp = sameAsPhone ? captainPhone : captainWhatsapp;

  const activeSubIncluded = hasSubstitute && !isPlayerEmpty(substitute);

  // Instant duplicate mobile & email detection across starters + active substitute
  const { mobileCounts, emailCounts } = useMemo(() => {
    const mCounts = new Map<string, number>();
    const eCounts = new Map<string, number>();
    const list = activeSubIncluded ? [...starters, substitute] : starters;
    for (const p of list) {
      const normMobile = normalizeIndianMobile(p.mobile);
      if (normMobile) {
        mCounts.set(normMobile, (mCounts.get(normMobile) ?? 0) + 1);
      }
      const normEmail = p.email.trim().toLowerCase();
      if (EMAIL_RE.test(normEmail)) {
        eCounts.set(normEmail, (eCounts.get(normEmail) ?? 0) + 1);
      }
    }
    return { mobileCounts: mCounts, emailCounts: eCounts };
  }, [starters, substitute, activeSubIncluded]);

  const getPlayerValidation = (p: PlayerForm, isSub: boolean) => {
    if (isPlayerEmpty(p)) {
      return {
        isValid: true,
        isEmptyOptional: true,
        nameError: null as string | null,
        mobileError: null as string | null,
        emailError: null as string | null,
      };
    }

    const trimmedName = p.name.trim();
    const normMobile = normalizeIndianMobile(p.mobile);
    const trimmedEmail = p.email.trim().toLowerCase();

    const nameValid = trimmedName.length >= 2 && trimmedName.length <= 60;
    const mobileFormatValid = Boolean(normMobile);
    const emailFormatValid = EMAIL_RE.test(trimmedEmail) && trimmedEmail.length <= 254;
    const isDuplicateMobile = Boolean(normMobile && (mobileCounts.get(normMobile) ?? 0) > 1);
    const isDuplicateEmail = Boolean(
      emailFormatValid && (emailCounts.get(trimmedEmail) ?? 0) > 1
    );

    const anySubStarted = isSub && !isPlayerEmpty(p);

    let nameError: string | null = null;
    if (p.serverNameError) {
      nameError = p.serverNameError;
    } else if (!nameValid && (p.touchedName || step2Attempted || anySubStarted)) {
      nameError = 'Enter full name (2–60 characters).';
    }

    let mobileError: string | null = null;
    if (isDuplicateMobile) {
      mobileError = 'Duplicate mobile number within this squad.';
    } else if (p.serverMobileError) {
      mobileError = p.serverMobileError;
    } else if (
      !mobileFormatValid &&
      (p.touchedMobile || step2Attempted || p.mobile.trim().length > 0 || anySubStarted)
    ) {
      mobileError = 'Enter a valid 10-digit Indian mobile starting with 6–9.';
    }

    let emailError: string | null = null;
    if (isDuplicateEmail) {
      emailError = 'Duplicate email address within this squad.';
    } else if (p.serverEmailError) {
      emailError = p.serverEmailError;
    } else if (
      !emailFormatValid &&
      (p.touchedEmail || step2Attempted || p.email.trim().length > 0 || anySubStarted)
    ) {
      emailError = 'Enter a valid email address.';
    }

    const isValid =
      nameValid &&
      mobileFormatValid &&
      emailFormatValid &&
      !isDuplicateMobile &&
      !isDuplicateEmail &&
      !p.serverNameError &&
      !p.serverMobileError &&
      !p.serverEmailError;

    return {
      isValid,
      isEmptyOptional: false,
      nameError,
      mobileError,
      emailError,
    };
  };

  const allStep2LocallyValid = useMemo(() => {
    const validateFilled = (p: PlayerForm) => {
      if (isPlayerEmpty(p)) return true;
      const trimmedName = p.name.trim();
      const normMobile = normalizeIndianMobile(p.mobile);
      const trimmedEmail = p.email.trim().toLowerCase();
      return (
        trimmedName.length >= 2 &&
        trimmedName.length <= 60 &&
        Boolean(normMobile) &&
        (mobileCounts.get(normMobile!) ?? 0) === 1 &&
        EMAIL_RE.test(trimmedEmail) &&
        trimmedEmail.length <= 254 &&
        (emailCounts.get(trimmedEmail) ?? 0) === 1 &&
        !p.serverNameError &&
        !p.serverMobileError &&
        !p.serverEmailError
      );
    };

    return starters.every(validateFilled) && validateFilled(substitute);
  }, [starters, substitute, mobileCounts, emailCounts]);

  const updateStarter = (index: number, patch: Partial<PlayerForm>) => {
    setStarters((prev) => {
      const next = [...prev] as [PlayerForm, PlayerForm, PlayerForm, PlayerForm];
      next[index] = { ...next[index], ...patch };
      return next;
    });
  };

  const handleCopyCaptainToPlayer1 = () => {
    const normalizedCapMobile =
      normalizeIndianMobile(captainPhone) ?? captainPhone.trim();
    updateStarter(0, {
      name: captainName.trim(),
      mobile: normalizedCapMobile,
      email: captainEmail.trim().toLowerCase(),
      touchedName: true,
      touchedMobile: true,
      touchedEmail: true,
      serverNameError: undefined,
      serverMobileError: undefined,
      serverEmailError: undefined,
    });
    haptic('tap');
  };

  const buildPlayersPayload = () => [
    ...starters
      .map((p, slot) => ({ p, slot }))
      .filter(({ p }) => !isPlayerEmpty(p))
      .map(({ p, slot }) => ({
        name: p.name.trim(),
        mobile: normalizeIndianMobile(p.mobile) ?? p.mobile.trim(),
        email: p.email.trim().toLowerCase(),
        role: 'player' as const,
        slot,
      })),
    ...(activeSubIncluded
      ? [
          {
            name: substitute.name.trim(),
            mobile: normalizeIndianMobile(substitute.mobile) ?? substitute.mobile.trim(),
            email: substitute.email.trim().toLowerCase(),
            role: 'substitute' as const,
            slot: 4,
          },
        ]
      : []),
  ];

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
    if (captainName.trim().length < 2 || captainName.trim().length > 60) {
      setError('Captain full name must be 2 to 60 characters.');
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
    if (!EMAIL_RE.test(captainEmail.trim())) {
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
      setError('Please fix the player details (name, Indian mobile number, and email).');
      const list = [...starters, substitute];
      const badIndex = list.findIndex((p, idx) => !getPlayerValidation(p, idx === 4).isValid);
      if (badIndex >= 0) {
        const v = getPlayerValidation(list[badIndex], badIndex === 4);
        const base = badIndex === 4 ? 'player-sub' : `player-${badIndex}`;
        focusField(v.nameError ? `${base}-name` : v.mobileError ? `${base}-mobile` : `${base}-email`);
      }
      return;
    }

    const payload = buildPlayersPayload();
    if (payload.length === 0) {
      setStep(3);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    setVerifyingPlayers(true);
    try {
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

      setStarters((prev) => {
        const next = [...prev] as [PlayerForm, PlayerForm, PlayerForm, PlayerForm];
        for (let i = 0; i < 4; i++) {
          const r = results.find((item) => item.index === i);
          if (!r) continue;
          if (r.status !== 'ok') {
            hasBlocking = true;
            next[i] = {
              ...next[i],
              serverNameError: r.nameError,
              serverMobileError:
                r.mobileError ||
                (!r.nameError && !r.emailError ? r.message || 'Invalid player' : undefined),
              serverEmailError: r.emailError,
            };
          } else {
            next[i] = {
              ...next[i],
              mobile: r.mobile || next[i].mobile,
              email: next[i].email.trim().toLowerCase(),
              serverNameError: undefined,
              serverMobileError: undefined,
              serverEmailError: undefined,
            };
          }
        }
        return next;
      });

      if (activeSubIncluded) {
        const r = results.find((item) => item.index === 4);
        if (r) {
          if (r.status !== 'ok') {
            hasBlocking = true;
            setSubstitute((prev) => ({
              ...prev,
              serverNameError: r.nameError,
              serverMobileError:
                r.mobileError ||
                (!r.nameError && !r.emailError ? r.message || 'Invalid substitute' : undefined),
              serverEmailError: r.emailError,
            }));
          } else {
            setSubstitute((prev) => ({
              ...prev,
              mobile: r.mobile || prev.mobile,
              email: prev.email.trim().toLowerCase(),
              serverNameError: undefined,
              serverMobileError: undefined,
              serverEmailError: undefined,
            }));
          }
        }
      }

      if (hasBlocking || !data.allValid) {
        setError('Resolve the highlighted player errors before continuing.');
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

  const registerOrResumeSquad = async (): Promise<boolean> => {
    if (payInFlight.current) return false;
    payInFlight.current = true;
    setError(null);
    setProcessing(true);

    try {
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
          consent: confirmPlayerConsent,
          players: buildPlayersPayload(),
        }),
      });

      setCreatedSquadId(regData.squadId);
      setCreatedSquadCode(regData.squadCode);
      setRegistrationToken(regData.registrationToken);
      // Remember this squad for the "My Squad" captain login so the captain can
      // return to their roster, entry pass and fixtures without retyping details.
      saveSquadSession({ squadCode: regData.squadCode, phone: captainPhone });
      return true;
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setRegistrationToken(null);
      }
      setError(err instanceof ApiError ? err.message : API_ERROR_MESSAGES.UNREACHABLE);
      haptic('error');
      return false;
    } finally {
      setProcessing(false);
      payInFlight.current = false;
    }
  };

  const handleStepNext = async (targetStep: 2 | 4) => {
    if (targetStep === 2) {
      if (!validateStep1()) return;
      setStep(2);
      haptic('tap');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    if (!agreeRules || !confirmAge || !confirmPlayerConsent) {
      setError(
        'Please accept the Rules & Refund Policy, confirm player age eligibility, and confirm player data consent.'
      );
      return;
    }
    setError(null);

    const saved = await registerOrResumeSquad();
    if (!saved) return;

    setStep(4);
    haptic('success');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleUtrSubmitted = () => {
    setUpiUnderReview(true);
    setDraftRestored(false);
    try {
      window.sessionStorage.removeItem(DRAFT_KEY);
    } catch {
      // Ignore storage failures.
    }
  };

  const renderPlayerCard = (
    p: PlayerForm,
    idx: number,
    isSub: boolean
  ) => {
    const v = getPlayerValidation(p, isSub);
    const base = isSub ? 'player-sub' : `player-${idx}`;
    const playerLabel = isSub ? 'Substitute' : `Player ${idx + 1}`;
    const nameErrorId = `${base}-name-error`;
    const mobileErrorId = `${base}-mobile-error`;
    const emailErrorId = `${base}-email-error`;
    const hasFieldError = Boolean(v.nameError || v.mobileError || v.emailError);
    const showGreenValid = v.isValid && !v.isEmptyOptional;

    return (
      <div
        key={isSub ? 'substitute' : idx}
        className={`space-y-3 rounded-xl border p-4 transition-colors ${
          showGreenValid
            ? 'border-emerald-500/25 bg-emerald-500/[0.04]'
            : hasFieldError
              ? 'border-red-500/30 bg-red-500/[0.04]'
              : 'border-white/[0.07] bg-white/[0.02]'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] font-semibold tracking-[0.12em] text-zinc-400 uppercase">
            {isSub ? 'Substitute (optional)' : `Player ${idx + 1} (optional)`}
          </span>

          <div className="flex items-center gap-3">
            {!isSub && idx === 0 && (
              <button
                type="button"
                onClick={handleCopyCaptainToPlayer1}
                className="-my-1 inline-flex min-h-[36px] items-center rounded-md border border-[#FFD34D]/25 bg-[#FFD34D]/[0.06] px-2.5 py-1 text-[11px] font-medium text-[#FFD34D] transition-colors hover:bg-[#FFD34D]/15"
              >
                Same as captain
              </button>
            )}

            {showGreenValid ? (
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-300">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Valid
              </span>
            ) : hasFieldError ? (
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-red-300">
                <XCircle className="h-3.5 w-3.5" />
                Check fields
              </span>
            ) : null}
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <label
              htmlFor={`${base}-name`}
              className="mb-1.5 block text-[11px] font-semibold tracking-[0.1em] text-zinc-400 uppercase"
            >
              Full name
            </label>
            <input
              id={`${base}-name`}
              name={`${base}-name`}
              autoComplete="name"
              enterKeyHint="next"
              aria-invalid={Boolean(v.nameError)}
              aria-describedby={v.nameError ? nameErrorId : undefined}
              value={p.name}
              maxLength={60}
              onChange={(e) => {
                const val = e.target.value;
                if (isSub) {
                  setSubstitute((prev) => ({
                    ...prev,
                    name: val,
                    touchedName: true,
                    serverNameError: undefined,
                  }));
                } else {
                  updateStarter(idx, {
                    name: val,
                    touchedName: true,
                    serverNameError: undefined,
                  });
                }
              }}
              placeholder="Player full name"
              className="input-field"
            />
            {v.nameError && (
              <p id={nameErrorId} className="mt-1 text-xs font-semibold text-red-400">
                {v.nameError}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor={`${base}-mobile`}
              className="mb-1.5 block text-[11px] font-semibold tracking-[0.1em] text-zinc-400 uppercase"
            >
              Mobile number
            </label>
            <input
              id={`${base}-mobile`}
              name={`${base}-mobile`}
              type="tel"
              inputMode="tel"
              autoComplete="tel-national"
              enterKeyHint="next"
              aria-label={`${playerLabel} mobile number`}
              aria-invalid={Boolean(v.mobileError)}
              aria-describedby={v.mobileError ? mobileErrorId : undefined}
              maxLength={16}
              value={p.mobile}
              onChange={(e) => {
                const val = e.target.value;
                if (isSub) {
                  setSubstitute((prev) => ({
                    ...prev,
                    mobile: val,
                    touchedMobile: true,
                    serverMobileError: undefined,
                  }));
                } else {
                  updateStarter(idx, {
                    mobile: val,
                    touchedMobile: true,
                    serverMobileError: undefined,
                  });
                }
              }}
              onBlur={() => {
                const norm = normalizeIndianMobile(p.mobile);
                if (!norm || norm === p.mobile) return;
                if (isSub) {
                  setSubstitute((prev) => ({ ...prev, mobile: norm }));
                } else {
                  updateStarter(idx, { mobile: norm });
                }
              }}
              placeholder="10-digit mobile (+91)"
              className="input-field font-mono placeholder:font-sans"
            />
            {v.mobileError && (
              <p id={mobileErrorId} className="mt-1 text-xs font-semibold text-red-400">
                {v.mobileError}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor={`${base}-email`}
              className="mb-1.5 block text-[11px] font-semibold tracking-[0.1em] text-zinc-400 uppercase"
            >
              Email
            </label>
            <input
              id={`${base}-email`}
              name={`${base}-email`}
              type="email"
              inputMode="email"
              autoComplete="email"
              autoCapitalize="off"
              spellCheck={false}
              enterKeyHint="next"
              aria-label={`${playerLabel} email`}
              aria-invalid={Boolean(v.emailError)}
              aria-describedby={v.emailError ? emailErrorId : undefined}
              value={p.email}
              onChange={(e) => {
                const val = e.target.value;
                if (isSub) {
                  setSubstitute((prev) => ({
                    ...prev,
                    email: val,
                    touchedEmail: true,
                    serverEmailError: undefined,
                  }));
                } else {
                  updateStarter(idx, {
                    email: val,
                    touchedEmail: true,
                    serverEmailError: undefined,
                  });
                }
              }}
              onBlur={() => {
                const lower = p.email.trim().toLowerCase();
                if (lower === p.email) return;
                if (isSub) {
                  setSubstitute((prev) => ({ ...prev, email: lower }));
                } else {
                  updateStarter(idx, { email: lower });
                }
              }}
              placeholder="player@example.com"
              className="input-field"
            />
            {v.emailError && (
              <p id={emailErrorId} className="mt-1 text-xs font-semibold text-red-400">
                {v.emailError}
              </p>
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <PageTransition>
      <PageMeta
        title="Register Squad (₹149)"
        description={`Register your 4-player Free Fire Clash Squad roster and pay ₹149 via UPI QR to Velom Visuals before ${formatDeadlineDisplay(eventSettings.deadline)}.`}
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
          {availability.loading ? (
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
          ) : !availability.isOpen && !availability.verified ? (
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
          ) : !availability.isOpen ? (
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
                    : `The registration deadline (${formatDeadlineDisplay(eventSettings.deadline)}) has passed.`}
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
          ) : (
            <>
              <div className="mb-6">
                <Badge variant="neutral">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#FFBA00]" />
                  Entry fee {EVENT_CONFIG.tournament.entryFeeDisplay} · Match day{' '}
                  {formatMatchDayShort(eventSettings.tournamentStartAt)} · Closes{' '}
                  {formatDeadlineShort(eventSettings.deadline)}
                </Badge>
                <h1 className="font-heading mt-3 text-3xl font-semibold tracking-tight text-white sm:text-4xl">
                  Squad registration
                </h1>
                <p className="mt-2 max-w-xl text-sm leading-relaxed text-zinc-400">
                  Four steps to lock your roster. Have each player&apos;s full name, 10-digit Indian
                  mobile number, and email address ready before you start.
                </p>
              </div>

              {/* Progress Bar */}
              <div className="mb-6 rounded-xl border border-white/[0.07] bg-[#111111] p-4 sm:mb-7">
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
                              ? 'bg-[#FFBA00] text-[#0A0A0A]'
                              : done
                                ? 'bg-[#FFD34D] text-[#0A0A0A]'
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
                    className="h-full rounded-full bg-[#FFBA00] transition-all duration-300"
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
                    <div className="flex items-start gap-2 rounded-lg border border-[#FFFFFF]/20 bg-[#FFFFFF]/[0.06] px-3 py-2 text-[11px] leading-relaxed text-[#a8e9ff]">
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#FFFFFF]" />
                      <span className="flex-1">
                        Saved draft restored for this browser session (cleared automatically once
                        confirmed).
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
                          className="-my-2 inline-flex min-h-[44px] items-center px-1 text-[11px] font-medium text-[#FFD34D] underline underline-offset-2"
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
                  <div className="rounded-xl border border-[#FFD34D]/20 bg-[#FFD34D]/[0.04] p-4">
                    <div className="flex items-center justify-between border-b border-[#FFD34D]/15 pb-2.5">
                      <span className="text-[11px] font-semibold tracking-[0.1em] text-[#FFD34D] uppercase">
                        Squad &amp; captain (saved)
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setError(null);
                          setStep(1);
                        }}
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

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="font-heading text-lg font-semibold text-white">
                      Player contact details
                    </h2>
                    <span className="text-[11px] text-muted">
                      Optional · up to 4 starters + 1 substitute
                    </span>
                  </div>
                  <p className="text-xs leading-relaxed text-zinc-400">
                    Only captain details are required. Add player details if you have them — leave
                    any row blank to skip it, and you can still continue.
                  </p>

                  <div className="space-y-4">
                    {starters.map((p, idx) => renderPlayerCard(p, idx, false))}
                  </div>

                  <div className="border-t border-white/[0.07] pt-4">
                    <button
                      type="button"
                      onClick={() => {
                        if (hasSubstitute) {
                          setHasSubstitute(false);
                          setSubstitute(EMPTY_SUB);
                        } else {
                          setHasSubstitute(true);
                        }
                      }}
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
                    Review roster &amp; consent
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
                        Players ({(() => {
                          const n = starters.filter((p) => !isPlayerEmpty(p)).length;
                          const sub = activeSubIncluded ? ' + 1 substitute' : '';
                          return `${n} starter${n === 1 ? '' : 's'}${sub}`;
                        })()})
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
                      {starters
                        .map((p, i) => ({ p, i }))
                        .filter(({ p }) => !isPlayerEmpty(p))
                        .map(({ p, i }) => (
                          <div
                            key={i}
                            className="rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2.5 text-sm text-zinc-200"
                          >
                            <div>
                              <span className="text-[11px] font-medium text-muted">P{i + 1}</span>{' '}
                              <strong className="text-white">{p.name.trim()}</strong>
                            </div>
                            <div className="mt-1 font-mono text-xs text-zinc-300">
                              {normalizeIndianMobile(p.mobile) ?? p.mobile.trim()}
                            </div>
                            <div className="truncate text-xs text-muted">
                              {p.email.trim().toLowerCase()}
                            </div>
                          </div>
                        ))}
                      {starters.every(isPlayerEmpty) && !activeSubIncluded && (
                        <p className="text-sm text-muted sm:col-span-2">No player details added (optional).</p>
                      )}
                      {activeSubIncluded && (
                        <div className="rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2.5 text-sm text-zinc-200 sm:col-span-2">
                          <div>
                            <span className="text-[11px] font-medium text-[#FFD34D]">SUB</span>{' '}
                            <strong className="text-white">{substitute.name.trim()}</strong>
                          </div>
                          <div className="mt-1 flex flex-wrap gap-x-4 text-xs">
                            <span className="font-mono text-zinc-300">
                              {normalizeIndianMobile(substitute.mobile) ??
                                substitute.mobile.trim()}
                            </span>
                            <span className="text-muted">
                              {substitute.email.trim().toLowerCase()}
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
                        className="mt-1 h-5 w-5 shrink-0 accent-[#FFBA00]"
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
                        className="mt-1 h-5 w-5 shrink-0 accent-[#FFBA00]"
                      />
                      <span>
                        I confirm all registered players meet tournament age guidelines and play on
                        Free Fire India Server mobile devices.
                      </span>
                    </label>

                    <label className="flex min-h-[44px] cursor-pointer items-start gap-3 text-sm text-zinc-400">
                      <input
                        id="player-data-consent"
                        type="checkbox"
                        checked={confirmPlayerConsent}
                        onChange={(e) => setConfirmPlayerConsent(e.target.checked)}
                        className="mt-1 h-5 w-5 shrink-0 accent-[#FFBA00]"
                      />
                      <span>
                        I have the permission of each player to share their name, mobile number and
                        email with Velom Visuals for this tournament.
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
                      onClick={() => void handleStepNext(4)}
                      disabled={processing}
                      variant="primary"
                      size="lg"
                      className="w-full flex-1"
                    >
                      {processing ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          Saving squad &amp; generating QR…
                        </>
                      ) : (
                        <>
                          Proceed to Pay ₹149
                          <ArrowRight className="h-4 w-4" />
                        </>
                      )}
                    </NeonButton>
                  </div>
                </Card>
              )}

              {/* STEP 4 */}
              {step === 4 && (
                <Card className="space-y-6">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="font-heading text-lg font-semibold text-white">
                      {upiUnderReview
                        ? 'Payment under review'
                        : `Pay ${EVENT_CONFIG.tournament.entryFeeDisplay}`}
                    </h2>
                    <Badge variant={upiUnderReview ? 'yellow' : 'neutral'}>
                      {upiUnderReview ? 'Under review' : 'Pay by UPI to Velom Visuals'}
                    </Badge>
                  </div>

                  <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-5">
                    <div className="flex items-center justify-between text-sm">
                      <span className="text-zinc-400">Squad</span>
                      <strong className="font-medium text-white">{squadName}</strong>
                    </div>
                    <div className="mt-2 flex items-center justify-between text-sm">
                      <span className="text-zinc-400">Roster</span>
                      <span className="text-zinc-300">
                        {(() => {
                          const n = starters.filter((p) => !isPlayerEmpty(p)).length;
                          const sub = activeSubIncluded ? ' + 1 sub' : '';
                          return `${n} starter${n === 1 ? '' : 's'}${sub}`;
                        })()}
                        {buildPlayersPayload().length > 0 ? ' · Verified' : ' · Optional'}
                      </span>
                    </div>
                    <div className="mt-4 flex items-baseline justify-between border-t border-white/[0.07] pt-4">
                      <span className="text-[11px] font-semibold tracking-[0.1em] text-muted uppercase">
                        Total entry fee
                      </span>
                      <span className="font-stat text-4xl text-[#FFD34D]">
                        {EVENT_CONFIG.tournament.entryFeeDisplay}
                      </span>
                    </div>
                  </div>

                  {upiUnderReview && createdSquadCode ? (
                    <div className="space-y-5">
                      <div className="rounded-xl border border-[#FFD34D]/25 bg-[#FFD34D]/[0.06] p-5">
                        <div className="flex items-start gap-3">
                          <Clock className="mt-0.5 h-5 w-5 shrink-0 text-[#FFD34D]" />
                          <div className="space-y-2">
                            <div className="font-heading text-base font-semibold text-white">
                              Payment under review
                            </div>
                            <p className="text-sm leading-relaxed text-zinc-200">
                              Squad Code:{' '}
                              <span className="font-mono font-semibold text-[#FFD34D]">
                                {createdSquadCode}
                              </span>
                            </p>
                            <p className="text-sm leading-relaxed text-zinc-300">
                              Confirmation can take a few hours. You will see your entry pass on the
                              status page once confirmed.
                            </p>
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-col gap-3 sm:flex-row">
                        <NeonButton
                          to={`/status/${createdSquadCode}`}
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
                  ) : createdSquadId && createdSquadCode && registrationToken ? (
                    <div className="space-y-4">
                      <UpiPaymentBox
                        squadId={createdSquadId}
                        squadCode={createdSquadCode}
                        registrationToken={registrationToken}
                        onSubmitted={handleUtrSubmitted}
                        onTokenInvalid={() => {
                          setRegistrationToken(null);
                          void registerOrResumeSquad();
                        }}
                      />

                      <div className="pt-1">
                        <NeonButton
                          onClick={() => setStep(3)}
                          variant="secondary"
                          size="md"
                          disabled={processing}
                        >
                          <ArrowLeft className="h-4 w-4" />
                          Back to review
                        </NeonButton>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      <p className="text-sm text-zinc-300">
                        Your payment session expired or could not be initialized. Click below to
                        refresh your squad hold and load the UPI QR.
                      </p>
                      <div className="flex flex-col-reverse gap-3 sm:flex-row">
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
                        <NeonButton
                          onClick={() => void registerOrResumeSquad()}
                          disabled={processing}
                          variant="primary"
                          size="lg"
                          className="w-full flex-1"
                        >
                          {processing ? (
                            <>
                              <Loader2 className="h-4 w-4 animate-spin" />
                              Loading UPI QR…
                            </>
                          ) : (
                            <>
                              <RefreshCw className="h-4 w-4" />
                              Reload UPI QR
                            </>
                          )}
                        </NeonButton>
                      </div>
                    </div>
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
