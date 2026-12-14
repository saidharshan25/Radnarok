import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { EVENT_CONFIG } from '../../config/event';
import { useEventSettings } from '../../lib/eventSettings';
import { NeonButton } from './NeonButton';

interface StickyRegisterButtonProps {
  to?: string;
  deadline?: string;
}

export function StickyRegisterButton({ to = '/register', deadline }: StickyRegisterButtonProps) {
  const location = useLocation();
  const settings = useEventSettings();
  const effectiveDeadline = deadline ?? settings.deadline;
  const [isExpired, setIsExpired] = useState(
    () => Date.now() >= new Date(effectiveDeadline).getTime()
  );
  const [keyboardOpen, setKeyboardOpen] = useState(false);

  useEffect(() => {
    const check = () => {
      setIsExpired(Date.now() >= new Date(effectiveDeadline).getTime());
    };
    check();
    const timer = window.setInterval(check, 15000);
    return () => window.clearInterval(timer);
  }, [effectiveDeadline]);

  // Hide the bar while the on-screen keyboard is open so it never covers inputs.
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;

    const update = () => {
      setKeyboardOpen(window.innerHeight - viewport.height > 160);
    };
    update();
    viewport.addEventListener('resize', update);
    viewport.addEventListener('scroll', update);
    return () => {
      viewport.removeEventListener('resize', update);
      viewport.removeEventListener('scroll', update);
    };
  }, []);

  if (isExpired || location.pathname === '/register' || keyboardOpen) return null;

  const closesLabel = new Date(effectiveDeadline).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
  });

  return (
    <div
      className="fixed inset-x-0 bottom-0 z-40 border-t border-white/10 bg-[#08090C] sm:hidden"
      style={{ paddingBottom: 'calc(var(--safe-bottom) + 0.5rem)' }}
    >
      <div className="flex items-center justify-between gap-3 px-4 pt-2.5">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 truncate text-[11px] font-semibold text-white">
            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400" />
            {EVENT_CONFIG.tournament.prizePoolDisplay} prize pool
          </div>
          <div className="truncate text-[11px] text-muted">
            Entry {EVENT_CONFIG.tournament.entryFeeDisplay} · Closes {closesLabel}
          </div>
        </div>

        <NeonButton
          to={to}
          size="md"
          variant="primary"
          className="h-11 shrink-0 px-4"
          aria-label={`Register your squad — entry ${EVENT_CONFIG.tournament.entryFeeDisplay}`}
        >
          Register
          <ArrowRight className="h-3.5 w-3.5" />
        </NeonButton>
      </div>
    </div>
  );
}
