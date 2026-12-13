/**
 * Lightweight haptic feedback for supported devices (mostly Android Chrome).
 * - No-ops where the Vibration API is unavailable (iOS Safari, desktop).
 * - No-ops when the user prefers reduced motion.
 * - Never throws; never blocks the interaction.
 */
export type HapticPattern = 'tap' | 'success' | 'error' | 'warning';

const PATTERNS: Record<HapticPattern, number | number[]> = {
  tap: 8,
  success: [10, 40, 16],
  error: [18, 50, 18],
  warning: 12,
};

export function haptic(pattern: HapticPattern = 'tap'): void {
  try {
    if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
    if (
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }
    navigator.vibrate(PATTERNS[pattern]);
  } catch {
    // Vibration is a progressive enhancement — ignore any failure.
  }
}
