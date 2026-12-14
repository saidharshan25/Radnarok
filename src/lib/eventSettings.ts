import { useSyncExternalStore } from 'react';
import { EVENT_CONFIG } from '../config/event';
import { apiFetch } from './api';

export type RegistrationReason = 'open' | 'paused' | 'capacity_full' | 'deadline_passed';

export interface EventSettings {
  isOpen: boolean;
  reason: RegistrationReason;
  registrationOpen: boolean;
  confirmedCount: number;
  maxSquads: number;
  remainingSlots: number;
  /** ISO timestamp of the admin-configured registration deadline. */
  deadline: string;
  /** ISO timestamp of the admin-configured match day (null until set). */
  tournamentStartAt: string | null;
  /** Free-text match timings, e.g. "6:00 PM IST onwards". */
  matchTimings: string | null;
  /** True once a live response has been received from the API. */
  loaded: boolean;
}

const FALLBACK: EventSettings = {
  isOpen: true,
  reason: 'open',
  registrationOpen: true,
  confirmedCount: 0,
  maxSquads: EVENT_CONFIG.tournament.squadCapacity,
  remainingSlots: EVENT_CONFIG.tournament.squadCapacity,
  deadline: EVENT_CONFIG.tournament.registrationDeadline,
  tournamentStartAt: EVENT_CONFIG.tournament.tournamentStartAt,
  matchTimings: null,
  loaded: false,
};

const REFRESH_MS = 30_000;
const REASONS = new Set<RegistrationReason>([
  'open',
  'paused',
  'capacity_full',
  'deadline_passed',
]);

let snapshot: EventSettings = FALLBACK;
let inflight: Promise<void> | null = null;
let lastLoadedAt = 0;
const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of [...listeners]) listener();
}

function isSameSnapshot(a: EventSettings, b: EventSettings): boolean {
  return (
    a.isOpen === b.isOpen &&
    a.reason === b.reason &&
    a.registrationOpen === b.registrationOpen &&
    a.confirmedCount === b.confirmedCount &&
    a.maxSquads === b.maxSquads &&
    a.remainingSlots === b.remainingSlots &&
    a.deadline === b.deadline &&
    a.tournamentStartAt === b.tournamentStartAt &&
    a.matchTimings === b.matchTimings &&
    a.loaded === b.loaded
  );
}

function asNumber(value: unknown, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function asIso(value: unknown): string | null {
  if (typeof value !== 'string' || !value.trim()) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : value;
}

function sanitize(raw: Record<string, unknown>): EventSettings {
  const reason = REASONS.has(raw.reason as RegistrationReason)
    ? (raw.reason as RegistrationReason)
    : FALLBACK.reason;

  return {
    isOpen: typeof raw.isOpen === 'boolean' ? raw.isOpen : FALLBACK.isOpen,
    reason,
    registrationOpen:
      typeof raw.registrationOpen === 'boolean' ? raw.registrationOpen : FALLBACK.registrationOpen,
    confirmedCount: Math.max(0, asNumber(raw.confirmedCount, FALLBACK.confirmedCount)),
    maxSquads: Math.max(1, asNumber(raw.maxSquads, FALLBACK.maxSquads)),
    remainingSlots: Math.max(0, asNumber(raw.remainingSlots, FALLBACK.remainingSlots)),
    deadline: asIso(raw.deadline) ?? FALLBACK.deadline,
    tournamentStartAt: asIso(raw.tournamentStartAt),
    matchTimings:
      typeof raw.matchTimings === 'string' && raw.matchTimings.trim()
        ? raw.matchTimings.trim()
        : null,
    loaded: true,
  };
}

async function fetchEventSettings(): Promise<void> {
  if (inflight) return inflight;

  inflight = (async () => {
    try {
      const data = await apiFetch<Record<string, unknown>>('/api/registration/availability', {
        cache: 'no-store',
      });
      const next = sanitize(data);
      lastLoadedAt = Date.now();
      if (!isSameSnapshot(snapshot, next)) {
        snapshot = next;
        emit();
      }
    } catch {
      // Offline / server unavailable: keep the last known or fallback values.
    } finally {
      inflight = null;
    }
  })();

  return inflight;
}

function ensureLoaded(): void {
  if (Date.now() - lastLoadedAt < REFRESH_MS) return;
  void fetchEventSettings();
}

/** Forces the next subscribers to refetch (used after an admin saves settings). */
export function refreshEventSettings(): Promise<void> {
  lastLoadedAt = 0;
  return fetchEventSettings();
}

let stopAutoRefresh: (() => void) | null = null;

function startAutoRefresh(): void {
  if (typeof window === 'undefined' || stopAutoRefresh) return;

  const refreshIfStale = () => {
    if (Date.now() - lastLoadedAt >= 5_000) void refreshEventSettings();
  };
  const onVisibility = () => {
    if (document.visibilityState === 'visible') refreshIfStale();
  };

  window.addEventListener('focus', refreshIfStale);
  window.addEventListener('online', refreshIfStale);
  document.addEventListener('visibilitychange', onVisibility);
  const timer = window.setInterval(refreshIfStale, REFRESH_MS);

  stopAutoRefresh = () => {
    window.removeEventListener('focus', refreshIfStale);
    window.removeEventListener('online', refreshIfStale);
    document.removeEventListener('visibilitychange', onVisibility);
    window.clearInterval(timer);
    stopAutoRefresh = null;
  };
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  startAutoRefresh();
  ensureLoaded();
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) stopAutoRefresh?.();
  };
}

function getSnapshot(): EventSettings {
  return snapshot;
}

/**
 * Live tournament settings shared by every page: capacity, registration
 * deadline, match day and timings. One request is shared across components.
 */
export function useEventSettings(): EventSettings {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

function parseDate(iso: string | null | undefined): Date | null {
  if (!iso) return null;
  const parsed = new Date(iso);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/** e.g. "18 December 2026, 23:59 IST" */
export function formatDeadlineDisplay(iso: string | null | undefined): string {
  const date = parseDate(iso) ?? parseDate(EVENT_CONFIG.tournament.registrationDeadline);
  if (!date) return EVENT_CONFIG.tournament.registrationCloseDisplay;

  const day = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(date);
  const time = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);
  return `${day}, ${time} IST`;
}

/** e.g. "18 Dec 2026" */
export function formatDeadlineShort(iso: string | null | undefined): string {
  const date = parseDate(iso) ?? parseDate(EVENT_CONFIG.tournament.registrationDeadline);
  if (!date) return '18 Dec 2026';
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

/** e.g. "23:59 IST" */
export function formatDeadlineTime(iso: string | null | undefined): string {
  const date = parseDate(iso) ?? parseDate(EVENT_CONFIG.tournament.registrationDeadline);
  if (!date) return '23:59 IST';
  const time = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);
  return `${time} IST`;
}

/** e.g. "18 Dec 2026 · 23:59 IST" */
export function formatDeadlineCompact(iso: string | null | undefined): string {
  return `${formatDeadlineShort(iso)} · ${formatDeadlineTime(iso)}`;
}

/** e.g. "20 December 2026" */
export function formatMatchDay(iso: string | null | undefined): string {
  const date = parseDate(iso);
  if (!date) return EVENT_CONFIG.tournament.tournamentDateDisplay;
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(date);
}

/** e.g. "20 Dec 2026" */
export function formatMatchDayShort(iso: string | null | undefined): string {
  const date = parseDate(iso);
  if (!date) return EVENT_CONFIG.tournament.tournamentDateShort;
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

export function formatMatchTimings(value: string | null | undefined): string {
  return value?.trim() || EVENT_CONFIG.tournament.matchTimingsDisplay;
}
