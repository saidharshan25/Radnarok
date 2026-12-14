import { useEffect, useState } from 'react';
import { useEventSettings } from '../../lib/eventSettings';

interface TimeRemaining {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  expired: boolean;
}

function getTimeRemaining(deadlineIso: string): TimeRemaining {
  const diff = new Date(deadlineIso).getTime() - Date.now();
  if (diff <= 0) {
    return { days: 0, hours: 0, minutes: 0, seconds: 0, expired: true };
  }
  return {
    days: Math.floor(diff / (1000 * 60 * 60 * 24)),
    hours: Math.floor((diff / (1000 * 60 * 60)) % 24),
    minutes: Math.floor((diff / (1000 * 60)) % 60),
    seconds: Math.floor((diff / 1000) % 60),
    expired: false,
  };
}

interface CountdownProps {
  deadline?: string;
  compact?: boolean;
  className?: string;
}

export function Countdown({ deadline, compact = false, className = '' }: CountdownProps) {
  const settings = useEventSettings();
  // Explicit deadlines (e.g. the stream countdown on /live) win over the
  // admin-configured registration deadline.
  const effectiveDeadline = deadline ?? settings.deadline;
  const [time, setTime] = useState<TimeRemaining>(() =>
    getTimeRemaining(effectiveDeadline)
  );

  useEffect(() => {
    const immediate = window.setTimeout(() => {
      setTime(getTimeRemaining(effectiveDeadline));
    }, 0);
    const timer = window.setInterval(() => {
      setTime(getTimeRemaining(effectiveDeadline));
    }, 1000);
    return () => {
      window.clearTimeout(immediate);
      window.clearInterval(timer);
    };
  }, [effectiveDeadline]);

  if (time.expired) {
    return (
      <div
        className={`inline-flex items-center rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-xs font-semibold tracking-[0.12em] text-red-300 uppercase ${className}`}
      >
        Registration closed
      </div>
    );
  }

  const slots = [
    { label: 'Days', value: time.days },
    { label: 'Hours', value: time.hours },
    { label: 'Min', value: time.minutes },
    { label: 'Sec', value: time.seconds },
  ];

  return (
    <div
      className={`grid grid-cols-4 ${compact ? 'gap-1.5 sm:gap-2' : 'gap-1.5 sm:gap-3'} ${className}`}
      role="group"
      aria-label="Registration countdown"
    >
      {slots.map((slot) => (
        <div
          key={slot.label}
          className="rounded-xl border border-white/10 bg-white/[0.03] px-1 py-2.5 text-center sm:px-2 sm:py-3"
          role="group"
          aria-label={`${slot.value} ${slot.label}`}
        >
          <div
            aria-hidden="true"
            className={`font-display leading-none tracking-wide text-white ${
              compact
                ? 'text-[clamp(1.35rem,6vw,1.875rem)]'
                : 'text-[clamp(1.5rem,7vw,2.25rem)]'
            }`}
          >
            {String(slot.value).padStart(2, '0')}
          </div>
          <div
            aria-hidden="true"
            className="mt-1.5 text-[9px] font-medium tracking-[0.14em] text-muted uppercase sm:mt-2 sm:text-[10px] sm:tracking-[0.16em]"
          >
            {slot.label}
          </div>
        </div>
      ))}
    </div>
  );
}
