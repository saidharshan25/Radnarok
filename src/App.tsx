import { lazy, Suspense, useEffect } from 'react';
import { MotionConfig } from 'framer-motion';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { ErrorBoundary } from './components/layout/ErrorBoundary';
import { Footer } from './components/layout/Footer';
import { Navbar } from './components/layout/Navbar';
import { ScrollToTop } from './components/layout/ScrollToTop';
import {
  ApiConfigBanner,
  FloatingWhatsAppButton,
  OfflineBanner,
  StickyRegisterButton,
} from './components/ui';
import { EVENT_CONFIG } from './config/event';

const routeImports = {
  home: () => import('./pages/HomePage'),
  tournament: () => import('./pages/TournamentPage'),
  rules: () => import('./pages/RulesPage'),
  about: () => import('./pages/AboutPage'),
  register: () => import('./pages/RegisterPage'),
  status: () => import('./pages/StatusPage'),
  leaderboard: () => import('./pages/LeaderboardPage'),
  live: () => import('./pages/LiveArenaPage'),
  admin: () => import('./pages/AdminPage'),
  styleguide: () => import('./pages/StyleguidePage'),
  terms: () => import('./pages/TermsPage'),
  privacy: () => import('./pages/PrivacyPage'),
  refund: () => import('./pages/RefundPolicyPage'),
  contact: () => import('./pages/ContactPage'),
  pending: () => import('./pages/PaymentPendingPage'),
  maintenance: () => import('./pages/MaintenancePage'),
  unauthorized: () => import('./pages/UnauthorizedPage'),
  notFound: () => import('./pages/NotFoundPage'),
} as const;

const HomePage = lazy(() => routeImports.home().then((m) => ({ default: m.HomePage })));
const TournamentPage = lazy(() => routeImports.tournament().then((m) => ({ default: m.TournamentPage })));
const RulesPage = lazy(() => routeImports.rules().then((m) => ({ default: m.RulesPage })));
const AboutPage = lazy(() => routeImports.about().then((m) => ({ default: m.AboutPage })));
const RegisterPage = lazy(() => routeImports.register().then((m) => ({ default: m.RegisterPage })));
const StatusPage = lazy(() => routeImports.status().then((m) => ({ default: m.StatusPage })));
const LeaderboardPage = lazy(() => routeImports.leaderboard().then((m) => ({ default: m.LeaderboardPage })));
const LiveArenaPage = lazy(() => routeImports.live().then((m) => ({ default: m.LiveArenaPage })));
const AdminPage = lazy(() => routeImports.admin().then((m) => ({ default: m.AdminPage })));
const StyleguidePage = lazy(() => routeImports.styleguide().then((m) => ({ default: m.StyleguidePage })));
const TermsPage = lazy(() => routeImports.terms().then((m) => ({ default: m.TermsPage })));
const PrivacyPage = lazy(() => routeImports.privacy().then((m) => ({ default: m.PrivacyPage })));
const RefundPolicyPage = lazy(() => routeImports.refund().then((m) => ({ default: m.RefundPolicyPage })));
const ContactPage = lazy(() => routeImports.contact().then((m) => ({ default: m.ContactPage })));
const PaymentPendingPage = lazy(() => routeImports.pending().then((m) => ({ default: m.PaymentPendingPage })));
const MaintenancePage = lazy(() => routeImports.maintenance().then((m) => ({ default: m.MaintenancePage })));
const UnauthorizedPage = lazy(() => routeImports.unauthorized().then((m) => ({ default: m.UnauthorizedPage })));
const NotFoundPage = lazy(() => routeImports.notFound().then((m) => ({ default: m.NotFoundPage })));

const prefetched = new Set<string>();

/** Prefetch a route chunk on hover/focus so navigation feels instant. */
export function prefetchRoute(path: string): void {
  const key =
    path === '/' ? 'home'
    : path.startsWith('/tournament') ? 'tournament'
    : path.startsWith('/rules') ? 'rules'
    : path.startsWith('/about') ? 'about'
    : path.startsWith('/register') ? 'register'
    : path.startsWith('/status') ? 'status'
    : path.startsWith('/leaderboard') ? 'leaderboard'
    : path.startsWith('/live') ? 'live'
    : path.startsWith('/admin') ? 'admin'
    : path.startsWith('/contact') ? 'contact'
    : path.startsWith('/terms') ? 'terms'
    : path.startsWith('/privacy') ? 'privacy'
    : path.startsWith('/refund-policy') ? 'refund'
    : path.startsWith('/payment-pending') ? 'pending'
    : path.startsWith('/styleguide') ? 'styleguide'
    : path.startsWith('/maintenance') ? 'maintenance'
    : path.startsWith('/unauthorized') || path.startsWith('/403') ? 'unauthorized'
    : null;

  if (!key || prefetched.has(key)) return;
  prefetched.add(key);
  void routeImports[key as keyof typeof routeImports]().catch(() => {
    prefetched.delete(key);
  });
}

function RouteFallback() {
  return (
    <div className="flex min-h-[65vh] items-center justify-center">
      <div className="flex items-center gap-3 text-xs font-medium tracking-[0.18em] text-muted uppercase">
        <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/15 border-t-[#FF5A1F]" />
        Loading
      </div>
    </div>
  );
}

function AnimatedRoutes() {
  const location = useLocation();

  useEffect(() => {
    // Prefetch common routes after first paint so back/forward feels instant.
    const id = window.setTimeout(() => {
      prefetchRoute('/tournament');
      prefetchRoute('/register');
      prefetchRoute('/status');
    }, 1200);
    return () => window.clearTimeout(id);
  }, []);

  useEffect(() => {
    // Prefetch route chunks when a user intends to navigate (hover/focus/touch).
    const resolveHref = (el: EventTarget | null): string | null => {
      if (!(el instanceof Element)) return null;
      const a = el.closest('a[href]') as HTMLAnchorElement | null;
      if (!a) return null;
      if (a.target && a.target !== '_self') return null;
      if (a.hasAttribute('download')) return null;
      const href = a.getAttribute('href');
      if (!href || href.startsWith('#') || href.startsWith('mailto:') || href.startsWith('tel:')) return null;
      try {
        const url = new URL(a.href, window.location.origin);
        if (url.origin !== window.location.origin) return null;
        return url.pathname;
      } catch {
        return null;
      }
    };
    const onIntent = (e: Event) => {
      const path = resolveHref(e.target);
      if (path) prefetchRoute(path);
    };
    document.addEventListener('pointerover', onIntent, { passive: true });
    document.addEventListener('focusin', onIntent);
    document.addEventListener('touchstart', onIntent, { passive: true });
    return () => {
      document.removeEventListener('pointerover', onIntent);
      document.removeEventListener('focusin', onIntent);
      document.removeEventListener('touchstart', onIntent);
    };
  }, []);

  if (EVENT_CONFIG.maintenanceMode) {
    return (
      <Suspense fallback={<RouteFallback />}>
        <Routes location={location}>
          <Route path="/contact" element={<ContactPage />} />
          <Route path="*" element={<MaintenancePage />} />
        </Routes>
      </Suspense>
    );
  }

  return (
    <Suspense fallback={<RouteFallback />}>
      <Routes location={location}>
        <Route path="/" element={<HomePage />} />
        <Route path="/tournament" element={<TournamentPage />} />
        <Route path="/rules" element={<RulesPage />} />
        <Route path="/about" element={<AboutPage />} />
        <Route path="/contact" element={<ContactPage />} />
        <Route path="/terms" element={<TermsPage />} />
        <Route path="/privacy" element={<PrivacyPage />} />
        <Route path="/refund-policy" element={<RefundPolicyPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/payment-pending" element={<PaymentPendingPage />} />
        <Route path="/status" element={<StatusPage />} />
        <Route path="/status/:squadCode" element={<StatusPage />} />
        <Route path="/leaderboard" element={<LeaderboardPage />} />
        <Route path="/live" element={<LiveArenaPage />} />
        <Route path="/prizes" element={<Navigate to="/tournament" replace />} />
        <Route path="/squads" element={<Navigate to="/leaderboard" replace />} />
        <Route path="/admin" element={<AdminPage />} />
        <Route path="/403" element={<UnauthorizedPage />} />
        <Route path="/unauthorized" element={<UnauthorizedPage />} />
        <Route path="/maintenance" element={<MaintenancePage />} />
        <Route path="/styleguide" element={<StyleguidePage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </Suspense>
  );
}

export function App() {
  return (
    <ErrorBoundary>
      <MotionConfig reducedMotion="user">
        <BrowserRouter>
          <ScrollToTop />
          <div className="relative min-h-screen bg-[#08090C] text-white">
            <OfflineBanner />
            <ApiConfigBanner />
            <a
              href="#main-content"
              className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:bg-[#FFE600] focus:px-4 focus:py-2 focus:text-xs focus:font-semibold focus:text-[#08090C]"
            >
              Skip to main content
            </a>
            <Navbar />
            <main id="main-content" className="relative z-20">
              <AnimatedRoutes />
            </main>
            <FloatingWhatsAppButton />
            <StickyRegisterButton />
            <Footer />
          </div>
        </BrowserRouter>
      </MotionConfig>
    </ErrorBoundary>
  );
}

export default App;
