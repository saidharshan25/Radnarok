import { useEffect, useRef, useState } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { ArrowRight, Flame, MessageCircle, Zap } from 'lucide-react';
import { EVENT_CONFIG } from '../../config/event';
import { formatDeadlineCompact, useEventSettings } from '../../lib/eventSettings';
import { NeonButton } from '../ui/NeonButton';

const NAV_ITEMS = [
  { label: 'Home', to: '/' },
  { label: 'Tournament', to: '/tournament' },
  { label: 'My Squad', to: '/status' },
  { label: 'Leaderboard', to: '/leaderboard' },
  { label: 'Live', to: '/live' },
  { label: 'Rules', to: '/rules' },
  { label: 'About', to: '/about' },
];

export function Navbar() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const eventSettings = useEventSettings();
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const drawerRef = useRef<HTMLDivElement | null>(null);

  // Lock background scrolling, trap focus, support Escape, and restore focus.
  useEffect(() => {
    if (!mobileOpen) return;

    const trigger = triggerRef.current;
    document.body.classList.add('nav-locked');

    const getFocusable = () => {
      const drawer = drawerRef.current;
      if (!drawer) return [] as HTMLElement[];
      return Array.from(
        drawer.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])'
        )
      ).filter((el) => el.offsetParent !== null);
    };

    const firstFocusable = getFocusable()[0];
    firstFocusable?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setMobileOpen(false);
        return;
      }

      if (event.key !== 'Tab') return;

      const focusable = getFocusable();
      if (focusable.length === 0) return;

      const first = focusable[0];
      const last = focusable[focusable.length - 1];

      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', onKeyDown);

    return () => {
      document.body.classList.remove('nav-locked');
      document.removeEventListener('keydown', onKeyDown);
      trigger?.focus();
    };
  }, [mobileOpen]);

  const closeMenu = () => setMobileOpen(false);

  return (
    <>
      <header
        className="fixed inset-x-0 top-0 z-50 border-b border-white/[0.07] bg-[#0A0A0A]/95 sm:bg-[#0A0A0A]/85 sm:backdrop-blur-xl"
        style={{ paddingTop: 'var(--safe-top)' }}
      >
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
          {/* Brand */}
          <Link
            to="/"
            onClick={closeMenu}
            className="group flex min-h-[44px] shrink-0 items-center gap-2.5"
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#FFBA00] text-[#0A0A0A] transition-transform group-hover:scale-[1.03]">
              <Flame className="h-5 w-5 fill-[#0A0A0A]" />
            </span>
            <span className="leading-none">
              <span className="font-display block text-lg tracking-[0.08em] text-white">
                RAGNAROK
              </span>
              <span className="mt-0.5 block text-[10px] font-semibold tracking-[0.16em] text-muted">
                {EVENT_CONFIG.brand.presenterShort}
              </span>
            </span>
          </Link>

          {/* Desktop navigation */}
          <nav className="hidden items-center gap-5 lg:flex" aria-label="Main navigation">
            {NAV_ITEMS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                className={({ isActive }) =>
                  `relative py-1 text-[12px] font-medium tracking-[0.04em] uppercase transition-colors after:absolute after:-bottom-1 after:left-0 after:h-px after:w-full after:origin-left after:bg-[#FFBA00] after:transition-transform after:duration-200 ${
                    isActive
                      ? 'text-white after:scale-x-100'
                      : 'text-zinc-400 after:scale-x-0 hover:text-white'
                  }`
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>

          {/* Actions */}
          <div className="flex items-center gap-2">
            <div className="hidden sm:block">
              <NeonButton to="/register" variant="primary" size="sm">
                <Zap className="h-3.5 w-3.5 fill-[#0A0A0A]" />
                Register · {EVENT_CONFIG.tournament.entryFeeDisplay}
              </NeonButton>
            </div>

            <button
              ref={triggerRef}
              type="button"
              aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileOpen}
              aria-controls="mobile-navigation"
              onClick={() => setMobileOpen((prev) => !prev)}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/[0.03] text-white transition hover:border-white/20 hover:bg-white/[0.06] lg:hidden"
            >
              <span className="flex w-5 flex-col items-center gap-[5px]">
                <span
                  className={`block h-[2px] w-5 rounded-full bg-current transition-transform duration-300 ${
                    mobileOpen ? 'translate-y-[7px] rotate-45' : ''
                  }`}
                />
                <span
                  className={`block h-[2px] w-5 rounded-full bg-current transition-opacity duration-200 ${
                    mobileOpen ? 'opacity-0' : 'opacity-100'
                  }`}
                />
                <span
                  className={`block h-[2px] w-5 rounded-full bg-current transition-transform duration-300 ${
                    mobileOpen ? '-translate-y-[7px] -rotate-45' : ''
                  }`}
                />
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* Mobile drawer: full-height panel with focus management and scroll lock. */}
      {mobileOpen && (
        <div className="fixed inset-0 z-[60] lg:hidden">
          <button
            type="button"
            aria-label="Close navigation menu"
            tabIndex={-1}
            onClick={closeMenu}
            className="absolute inset-0 h-full w-full cursor-default bg-[#05060A]/80 backdrop-blur-sm"
          />

          <div
            ref={drawerRef}
            id="mobile-navigation"
            role="dialog"
            aria-modal="true"
            aria-label="Site navigation"
            className="absolute inset-y-0 right-0 flex w-full max-w-[22rem] flex-col border-l border-white/10 bg-[#0A0A0A] shadow-[-24px_0_60px_-30px_rgba(0,0,0,0.95)]"
            style={{
              paddingTop: 'var(--safe-top)',
              paddingBottom: 'var(--safe-bottom)',
            }}
          >
            <div className="flex h-16 items-center justify-between gap-3 border-b border-white/[0.07] px-4">
              <span className="font-display text-lg tracking-[0.08em] text-white">MENU</span>
              <button
                type="button"
                onClick={closeMenu}
                aria-label="Close navigation menu"
                className="flex h-11 w-11 items-center justify-center rounded-xl border border-white/10 bg-white/[0.03] text-white transition hover:border-white/20 hover:bg-white/[0.06]"
              >
                <span className="relative block h-5 w-5">
                  <span className="absolute left-0 top-1/2 block h-[2px] w-5 -translate-y-1/2 rotate-45 rounded-full bg-current" />
                  <span className="absolute left-0 top-1/2 block h-[2px] w-5 -translate-y-1/2 -rotate-45 rounded-full bg-current" />
                </span>
              </button>
            </div>

            <nav aria-label="Mobile navigation" className="flex-1 overflow-y-auto px-3 py-4">
              <ul className="space-y-1">
                {NAV_ITEMS.map((item) => (
                  <li key={item.to}>
                    <NavLink
                      to={item.to}
                      end={item.to === '/'}
                      onClick={closeMenu}
                      className={({ isActive }) =>
                        `flex min-h-[52px] items-center justify-between rounded-xl px-4 text-[15px] font-medium transition-colors ${
                          isActive
                            ? 'bg-[#FFBA00]/10 text-white'
                            : 'text-zinc-300 hover:bg-white/[0.04] hover:text-white'
                        }`
                      }
                    >
                      {({ isActive }) => (
                        <>
                          <span className="flex items-center gap-3">
                            <span
                              className={`h-1.5 w-1.5 rounded-full transition-colors ${
                                isActive ? 'bg-[#FFBA00]' : 'bg-white/20'
                              }`}
                            />
                            {item.label}
                          </span>
                          <ArrowRight
                            className={`h-4 w-4 ${
                              isActive ? 'text-[#FFBA00]' : 'text-muted-dim'
                            }`}
                          />
                        </>
                      )}
                    </NavLink>
                  </li>
                ))}
              </ul>
            </nav>

            <div className="border-t border-white/[0.07] px-4 py-4">
              <NeonButton
                to="/register"
                variant="primary"
                size="lg"
                className="w-full"
                onClick={closeMenu}
              >
                <Zap className="h-4 w-4 fill-[#0A0A0A]" />
                Register squad — {EVENT_CONFIG.tournament.entryFeeDisplay}
              </NeonButton>

              <div className="mt-3 flex items-center justify-between gap-3 text-[11px] text-muted">
                <span>Closes {formatDeadlineCompact(eventSettings.deadline)}</span>
                <a
                  href={EVENT_CONFIG.contact.whatsappSupportUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[44px] items-center gap-1.5 px-1 font-medium text-emerald-300"
                >
                  <MessageCircle className="h-3.5 w-3.5" />
                  Help
                </a>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
