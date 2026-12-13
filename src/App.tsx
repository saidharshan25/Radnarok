import { lazy, Suspense } from 'react';
import { AnimatePresence, MotionConfig } from 'framer-motion';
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

const HomePage = lazy(() =>
  import('./pages/HomePage').then((m) => ({ default: m.HomePage }))
);
const TournamentPage = lazy(() =>
  import('./pages/TournamentPage').then((m) => ({ default: m.TournamentPage }))
);
const RulesPage = lazy(() =>
  import('./pages/RulesPage').then((m) => ({ default: m.RulesPage }))
);
const AboutPage = lazy(() =>
  import('./pages/AboutPage').then((m) => ({ default: m.AboutPage }))
);
const RegisterPage = lazy(() =>
  import('./pages/RegisterPage').then((m) => ({ default: m.RegisterPage }))
);
const StatusPage = lazy(() =>
  import('./pages/StatusPage').then((m) => ({ default: m.StatusPage }))
);
const LeaderboardPage = lazy(() =>
  import('./pages/LeaderboardPage').then((m) => ({ default: m.LeaderboardPage }))
);
const LiveArenaPage = lazy(() =>
  import('./pages/LiveArenaPage').then((m) => ({ default: m.LiveArenaPage }))
);
const AdminPage = lazy(() =>
  import('./pages/AdminPage').then((m) => ({ default: m.AdminPage }))
);
const StyleguidePage = lazy(() =>
  import('./pages/StyleguidePage').then((m) => ({ default: m.StyleguidePage }))
);
const TermsPage = lazy(() =>
  import('./pages/TermsPage').then((m) => ({ default: m.TermsPage }))
);
const PrivacyPage = lazy(() =>
  import('./pages/PrivacyPage').then((m) => ({ default: m.PrivacyPage }))
);
const RefundPolicyPage = lazy(() =>
  import('./pages/RefundPolicyPage').then((m) => ({ default: m.RefundPolicyPage }))
);
const ContactPage = lazy(() =>
  import('./pages/ContactPage').then((m) => ({ default: m.ContactPage }))
);
const PaymentPendingPage = lazy(() =>
  import('./pages/PaymentPendingPage').then((m) => ({ default: m.PaymentPendingPage }))
);
const MaintenancePage = lazy(() =>
  import('./pages/MaintenancePage').then((m) => ({ default: m.MaintenancePage }))
);
const UnauthorizedPage = lazy(() =>
  import('./pages/UnauthorizedPage').then((m) => ({ default: m.UnauthorizedPage }))
);
const NotFoundPage = lazy(() =>
  import('./pages/NotFoundPage').then((m) => ({ default: m.NotFoundPage }))
);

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

  if (EVENT_CONFIG.maintenanceMode) {
    return (
      <Suspense fallback={<RouteFallback />}>
        <Routes location={location} key={location.pathname}>
          <Route path="/contact" element={<ContactPage />} />
          <Route path="*" element={<MaintenancePage />} />
        </Routes>
      </Suspense>
    );
  }

  return (
    <AnimatePresence mode="wait">
      <Suspense fallback={<RouteFallback />}>
        <Routes location={location} key={location.pathname}>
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
    </AnimatePresence>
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
