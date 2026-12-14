import { useCallback, useEffect, useRef, useState } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import {
  AlertCircle,
  BarChart3,
  Bell,
  CreditCard,
  GitBranch,
  Loader2,
  Lock,
  LogOut,
  RefreshCw,
  Settings,
  Shield,
  Users,
} from 'lucide-react';
import { AdminAnnouncementsTab } from '../components/admin/AdminAnnouncementsTab';
import { AdminFixturesTab } from '../components/admin/AdminFixturesTab';
import { AdminOverview } from '../components/admin/AdminOverview';
import {
  AdminPaymentsTab,
  type ConfirmPaymentPayload,
} from '../components/admin/AdminPaymentsTab';
import { AdminSettingsTab } from '../components/admin/AdminSettingsTab';
import { AdminSquadsTab } from '../components/admin/AdminSquadsTab';
import { PageTransition } from '../components/layout/PageTransition';
import { PageMeta } from '../components/seo/PageMeta';
import { Badge, Card, NeonButton } from '../components/ui';
import { API_ERROR_MESSAGES, ApiError, apiFetch } from '../lib/api';
import { refreshEventSettings } from '../lib/eventSettings';
import { supabase } from '../lib/supabase';
import { UnauthorizedPage } from './UnauthorizedPage';
import type {
  AdminAnnouncement,
  AdminMatch,
  AdminOrphanPayment,
  AdminPayment,
  AdminPlayer,
  AdminSettings,
  AdminSquad,
  SaveSettingsResult,
} from '../types/admin';

type TabKey = 'overview' | 'squads' | 'payments' | 'fixtures' | 'announcements' | 'settings';

interface SectionError {
  message: string;
  detail: string;
  retry?: () => void;
}

function AdminSectionErrorAlert({
  error,
  loading,
}: {
  error?: SectionError;
  loading?: boolean;
}) {
  if (!error) return null;
  return (
    <div
      role="alert"
      className="mb-4 flex flex-col justify-between gap-3 rounded-xl border border-red-500/25 bg-red-500/10 p-4 text-sm text-red-100 sm:flex-row sm:items-center"
    >
      <div className="flex items-start gap-2.5">
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
        <div>
          <div className="font-medium text-red-100">{error.message}</div>
          <div className="mt-0.5 font-mono text-[11px] text-red-200/75">{error.detail}</div>
        </div>
      </div>
      {error.retry && (
        <NeonButton
          onClick={error.retry}
          disabled={loading}
          variant="secondary"
          size="sm"
          className="shrink-0 self-start sm:self-center"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Retry
        </NeonButton>
      )}
    </div>
  );
}

function hasAdminRole(user: User | null | undefined): boolean {
  if (!user) return false;
  return user.app_metadata?.role === 'admin';
}

const TABS: Array<{ key: TabKey; label: string; icon: typeof BarChart3 }> = [
  { key: 'overview', label: 'OVERVIEW', icon: BarChart3 },
  { key: 'squads', label: 'SQUADS', icon: Users },
  { key: 'payments', label: 'PAYMENTS', icon: CreditCard },
  { key: 'fixtures', label: 'FIXTURES', icon: GitBranch },
  { key: 'announcements', label: 'ANNOUNCEMENTS', icon: Bell },
  { key: 'settings', label: 'SETTINGS', icon: Settings },
];

export function AdminPage() {
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [session, setSession] = useState<Session | null>(null);
  const [sessionExpired, setSessionExpired] = useState(false);
  const hadAdminSessionRef = useRef(false);
  const manualSignOutRef = useRef(false);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<TabKey>('overview');
  const [loadingData, setLoadingData] = useState(false);
  const [sectionErrors, setSectionErrors] = useState<Partial<Record<TabKey, SectionError>>>({});

  const [squads, setSquads] = useState<AdminSquad[]>([]);
  const [players, setPlayers] = useState<AdminPlayer[]>([]);
  const [payments, setPayments] = useState<AdminPayment[]>([]);
  const [orphanPayments, setOrphanPayments] = useState<AdminOrphanPayment[]>([]);
  const [matches, setMatches] = useState<AdminMatch[]>([]);
  const [announcements, setAnnouncements] = useState<AdminAnnouncement[]>([]);
  const [settings, setSettings] = useState<AdminSettings | null>(null);

  const clearSectionError = useCallback((tab: TabKey) => {
    setSectionErrors((prev) => {
      if (!prev[tab]) return prev;
      const next = { ...prev };
      delete next[tab];
      return next;
    });
  }, []);

  const toSectionError = useCallback(
    (err: unknown, fallbackPath: string, retry?: () => void): SectionError => {
      if (err instanceof ApiError) {
        return { message: err.message, detail: err.detail, retry };
      }
      return {
        message: API_ERROR_MESSAGES.SERVER_ERROR,
        detail: `Request failed · ${fallbackPath}`,
        retry,
      };
    },
    []
  );

  const handleSignOut = useCallback(async () => {
    manualSignOutRef.current = true;
    hadAdminSessionRef.current = false;
    setSessionExpired(false);
    await supabase.auth.signOut();
    setSession(null);
  }, []);

  const adminFetch = useCallback(
    async <T,>(url: string, init: RequestInit = {}, explicitToken?: string): Promise<T> => {
      const token = explicitToken ?? session?.access_token;
      if (!token) {
        throw new ApiError(API_ERROR_MESSAGES.UNAUTHORIZED, 401, url);
      }

      try {
        return await apiFetch<T>(url, {
          ...init,
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
            ...(init.headers ?? {}),
          },
        });
      } catch (err) {
        if (err instanceof ApiError && err.status === 401 && hadAdminSessionRef.current) {
          hadAdminSessionRef.current = false;
          setSessionExpired(true);
          await supabase.auth.signOut();
          setSession(null);
        }
        throw err;
      }
    },
    [session?.access_token]
  );

  const loadAllAdminData = useCallback(
    async (explicitToken?: string) => {
      setLoadingData(true);
      setSectionErrors({});
      try {
        const data = await adminFetch<{
          squads: AdminSquad[];
          players: AdminPlayer[];
          payments: AdminPayment[];
          orphanPayments?: AdminOrphanPayment[];
          matches: AdminMatch[];
          announcements: AdminAnnouncement[];
          settings: AdminSettings | null;
        }>('/api/admin/overview', {}, explicitToken);

        setSquads(data.squads ?? []);
        setPlayers(data.players ?? []);
        setPayments(data.payments ?? []);
        setOrphanPayments(data.orphanPayments ?? []);
        setMatches(data.matches ?? []);
        setAnnouncements(data.announcements ?? []);
        setSettings(data.settings ?? null);
      } catch (err) {
        const sectionErr = toSectionError(err, '/api/admin/overview', () => {
          void loadAllAdminData(explicitToken);
        });
        setSectionErrors({
          overview: sectionErr,
          squads: sectionErr,
          payments: sectionErr,
          fixtures: sectionErr,
          announcements: sectionErr,
          settings: sectionErr,
        });
      } finally {
        setLoadingData(false);
      }
    },
    [adminFetch, toSectionError]
  );

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      const current = data.session;
      setSession(current);
      setCheckingAuth(false);
      if (current && hasAdminRole(current.user)) {
        hadAdminSessionRef.current = true;
        setSessionExpired(false);
        loadAllAdminData(current.access_token);
      }
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      if (nextSession && hasAdminRole(nextSession.user)) {
        hadAdminSessionRef.current = true;
        setSessionExpired(false);
        loadAllAdminData(nextSession.access_token);
      } else if (!nextSession) {
        if (hadAdminSessionRef.current && !manualSignOutRef.current) {
          setSessionExpired(true);
        }
        hadAdminSessionRef.current = false;
        manualSignOutRef.current = false;
      }
    });

    return () => {
      listener.subscription.unsubscribe();
    };
  }, [loadAllAdminData]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    setSessionExpired(false);
    setLoginLoading(true);
    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (error || !data.user) {
        throw new Error(error?.message || 'Sign-in failed.');
      }
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setLoginLoading(false);
    }
  };

  const broadcastBracketUpdate = async () => {
    await supabase.channel('leaderboard-realtime').send({
      type: 'broadcast',
      event: 'bracket_updated',
      payload: { at: Date.now() },
    });
  };

  const handleUpdateSquad = async (
    squadId: string,
    patch: Partial<Pick<AdminSquad, 'status' | 'admin_notes'>>
  ) => {
    clearSectionError('squads');
    const path = `/api/admin/squads/${squadId}`;
    try {
      const data = await adminFetch<{ squad: AdminSquad }>(path, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      setSquads((prev) => prev.map((s) => (s.id === squadId ? data.squad : s)));
    } catch (err) {
      setSectionErrors((prev) => ({
        ...prev,
        squads: toSectionError(err, path, () => {
          void handleUpdateSquad(squadId, patch);
        }),
      }));
    }
  };

  const handleVerifyPlayer = async (playerId: string, verified: boolean) => {
    clearSectionError('squads');
    const path = `/api/admin/players/${playerId}`;
    try {
      const data = await adminFetch<{ player: AdminPlayer }>(path, {
        method: 'PATCH',
        body: JSON.stringify({ verified }),
      });
      setPlayers((prev) =>
        prev.map((p) => (p.id === playerId ? { ...p, verified: data.player.verified } : p))
      );
    } catch (err) {
      setSectionErrors((prev) => ({
        ...prev,
        squads: toSectionError(err, path, () => {
          void handleVerifyPlayer(playerId, verified);
        }),
      }));
    }
  };

  const handleCreateMatch = async (payload: Omit<AdminMatch, 'id'>) => {
    clearSectionError('fixtures');
    const path = '/api/admin/matches';
    try {
      const data = await adminFetch<{ match: AdminMatch }>(path, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setMatches((prev) => [...prev, data.match]);
      await broadcastBracketUpdate();
    } catch (err) {
      setSectionErrors((prev) => ({
        ...prev,
        fixtures: toSectionError(err, path, () => {
          void handleCreateMatch(payload);
        }),
      }));
    }
  };

  const handleUpdateMatch = async (id: string, patch: Partial<AdminMatch>) => {
    clearSectionError('fixtures');
    const path = `/api/admin/matches/${id}`;
    try {
      const data = await adminFetch<{ match: AdminMatch }>(path, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      setMatches((prev) => prev.map((m) => (m.id === id ? data.match : m)));
      await broadcastBracketUpdate();
    } catch (err) {
      setSectionErrors((prev) => ({
        ...prev,
        fixtures: toSectionError(err, path, () => {
          void handleUpdateMatch(id, patch);
        }),
      }));
    }
  };

  const handleDeleteMatch = async (id: string) => {
    clearSectionError('fixtures');
    const path = `/api/admin/matches/${id}`;
    try {
      await adminFetch(path, { method: 'DELETE' });
      setMatches((prev) => prev.filter((m) => m.id !== id));
      await broadcastBracketUpdate();
    } catch (err) {
      setSectionErrors((prev) => ({
        ...prev,
        fixtures: toSectionError(err, path, () => {
          void handleDeleteMatch(id);
        }),
      }));
    }
  };

  const handleCreateAnnouncement = async (
    payload: Omit<AdminAnnouncement, 'id' | 'created_at'>
  ) => {
    clearSectionError('announcements');
    const path = '/api/admin/announcements';
    try {
      const data = await adminFetch<{ announcement: AdminAnnouncement }>(path, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setAnnouncements((prev) => [data.announcement, ...prev]);
    } catch (err) {
      setSectionErrors((prev) => ({
        ...prev,
        announcements: toSectionError(err, path, () => {
          void handleCreateAnnouncement(payload);
        }),
      }));
    }
  };

  const handleUpdateAnnouncement = async (id: string, patch: Partial<AdminAnnouncement>) => {
    clearSectionError('announcements');
    const path = `/api/admin/announcements/${id}`;
    try {
      const data = await adminFetch<{ announcement: AdminAnnouncement }>(path, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      setAnnouncements((prev) => prev.map((a) => (a.id === id ? data.announcement : a)));
    } catch (err) {
      setSectionErrors((prev) => ({
        ...prev,
        announcements: toSectionError(err, path, () => {
          void handleUpdateAnnouncement(id, patch);
        }),
      }));
    }
  };

  const handleDeleteAnnouncement = async (id: string) => {
    clearSectionError('announcements');
    const path = `/api/admin/announcements/${id}`;
    try {
      await adminFetch(path, { method: 'DELETE' });
      setAnnouncements((prev) => prev.filter((a) => a.id !== id));
    } catch (err) {
      setSectionErrors((prev) => ({
        ...prev,
        announcements: toSectionError(err, path, () => {
          void handleDeleteAnnouncement(id);
        }),
      }));
    }
  };

  const handleSaveSettings = async (
    patch: Partial<AdminSettings>
  ): Promise<SaveSettingsResult> => {
    clearSectionError('settings');
    const path = '/api/admin/settings';
    try {
      const data = await adminFetch<{ settings: AdminSettings; warning?: string | null }>(path, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      setSettings(data.settings);
      // Refresh the shared public event cache so date/capacity changes are
      // reflected immediately on the next public page render.
      void refreshEventSettings();
      return { ok: true, warning: data.warning ?? null };
    } catch (err) {
      setSectionErrors((prev) => ({
        ...prev,
        settings: toSectionError(err, path, () => {
          void handleSaveSettings(patch);
        }),
      }));
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to save settings.',
      };
    }
  };

  const handleConfirmPayment = async (
    paymentId: string,
    payload: ConfirmPaymentPayload
  ): Promise<{ ok: boolean; error?: string; amountMismatch?: boolean }> => {
    clearSectionError('payments');
    const path = `/api/admin/payments/${paymentId}/confirm`;
    try {
      const data = await adminFetch<{
        ok: boolean;
        squad?: AdminSquad;
        payment?: AdminPayment;
      }>(path, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      if (data.squad) {
        setSquads((prev) => prev.map((s) => (s.id === data.squad!.id ? data.squad! : s)));
      }
      if (data.payment) {
        setPayments((prev) =>
          prev.some((p) => p.id === data.payment!.id)
            ? prev.map((p) => (p.id === data.payment!.id ? data.payment! : p))
            : [data.payment!, ...prev]
        );
      }
      return { ok: true };
    } catch (err) {
      setSectionErrors((prev) => ({
        ...prev,
        payments: toSectionError(err, path),
      }));
      // Reload overview in case a no_slot orphan payment was created on 409
      if (err instanceof ApiError && err.status === 409) {
        void loadAllAdminData();
      }
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to confirm payment.',
      };
    }
  };

  const handleResolveOrphanPayment = async (
    id: string,
    resolutionNote?: string
  ): Promise<boolean> => {
    clearSectionError('payments');
    const path = `/api/admin/orphan-payments/${id}/resolve`;
    try {
      const data = await adminFetch<{ ok: boolean; orphanPayment?: AdminOrphanPayment }>(path, {
        method: 'POST',
        body: JSON.stringify(resolutionNote ? { resolution_note: resolutionNote } : {}),
      });
      if (data.orphanPayment) {
        setOrphanPayments((prev) =>
          prev.map((o) => (o.id === id ? data.orphanPayment! : o))
        );
      }
      return true;
    } catch (err) {
      setSectionErrors((prev) => ({
        ...prev,
        payments: toSectionError(err, path),
      }));
      return false;
    }
  };

  const handleRejectPayment = async (
    paymentId: string,
    reason: string
  ): Promise<{ ok: boolean; error?: string }> => {
    clearSectionError('payments');
    const path = `/api/admin/payments/${paymentId}/reject`;
    try {
      const data = await adminFetch<{
        ok: boolean;
        squad?: AdminSquad;
        payment?: AdminPayment;
      }>(path, {
        method: 'POST',
        body: JSON.stringify({ reason }),
      });
      if (data.squad) {
        setSquads((prev) => prev.map((s) => (s.id === data.squad!.id ? data.squad! : s)));
      }
      if (data.payment) {
        setPayments((prev) =>
          prev.map((p) => (p.id === data.payment!.id ? data.payment! : p))
        );
      }
      return { ok: true };
    } catch (err) {
      setSectionErrors((prev) => ({
        ...prev,
        payments: toSectionError(err, path),
      }));
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to reject payment.',
      };
    }
  };

  const handleRetryCaptainLogin = async (squadId: string) => {
    clearSectionError('squads');
    const path = `/api/admin/squads/${squadId}/captain-login`;
    try {
      const data = await adminFetch<{ ok: boolean; squad?: AdminSquad }>(path, {
        method: 'POST',
      });
      if (data.squad) {
        setSquads((prev) => prev.map((s) => (s.id === squadId ? data.squad! : s)));
      } else {
        await loadAllAdminData();
      }
    } catch (err) {
      setSectionErrors((prev) => ({
        ...prev,
        squads: toSectionError(err, path, () => {
          void handleRetryCaptainLogin(squadId);
        }),
      }));
    }
  };

  const handleBackfillCaptainLogins = async () => {
    clearSectionError('squads');
    const path = '/api/admin/squads/backfill-captain-logins';
    try {
      const data = await adminFetch<{
        processed: number;
        succeeded: number;
        failed: number;
        squads?: AdminSquad[];
      }>(path, { method: 'POST' });
      if (data.squads) {
        setSquads(data.squads);
      } else {
        await loadAllAdminData();
      }
      return {
        processed: data.processed,
        succeeded: data.succeeded,
        failed: data.failed,
      };
    } catch (err) {
      setSectionErrors((prev) => ({
        ...prev,
        squads: toSectionError(err, path, () => {
          void handleBackfillCaptainLogins();
        }),
      }));
      return { processed: 0, succeeded: 0, failed: 0 };
    }
  };

  if (!checkingAuth && session && !hasAdminRole(session.user)) {
    return <UnauthorizedPage onSignOut={handleSignOut} />;
  }

  return (
    <PageTransition>
      <PageMeta
        title="Admin Console"
        description="Protected tournament management console for Velom Visuals organizers."
        path="/admin"
        noIndex
      />
      <div className="min-h-screen pb-24 pt-24 sm:pt-28">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/[0.07] pb-6">
            <div>
              <Badge variant="neutral">
                <Shield className="h-3 w-3" />
                Velom Visuals · Admin console
              </Badge>
              <h1 className="font-heading mt-2.5 text-2xl font-semibold tracking-tight text-white sm:text-3xl">
                Tournament admin
              </h1>
            </div>

            {session && hasAdminRole(session.user) && (
              <div className="flex flex-wrap items-center gap-2.5">
                <NeonButton
                  onClick={() => loadAllAdminData()}
                  disabled={loadingData}
                  variant="secondary"
                  size="sm"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${loadingData ? 'animate-spin' : ''}`} />
                  Refresh
                </NeonButton>
                <NeonButton onClick={handleSignOut} variant="secondary" size="sm">
                  <LogOut className="h-3.5 w-3.5" />
                  Sign out
                </NeonButton>
              </div>
            )}
          </div>

          {checkingAuth ? (
            <div className="flex items-center justify-center py-24 text-sm text-muted">
              <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#FF5A1F]" />
              Verifying admin session…
            </div>
          ) : !session ? (
            <Card className="mx-auto mt-10 max-w-md p-6 sm:p-8">
              <div className="flex items-center gap-2 text-[11px] font-semibold tracking-[0.12em] text-zinc-400 uppercase">
                <Lock className="h-3.5 w-3.5" />
                Admin role required
              </div>
              <p className="mt-2 text-xs leading-relaxed text-muted">
                Sign in with your Velom Visuals Supabase Auth admin account. Non-admin users see a
                403 not-authorised notice.
              </p>

              {sessionExpired && (
                <div
                  role="alert"
                  className="mt-4 rounded-lg border border-[#FFE600]/30 bg-[#FFE600]/10 p-3 text-xs text-amber-100"
                >
                  Your session expired. Please sign in again.
                </div>
              )}

              {loginError && (
                <div className="mt-4 rounded-lg border border-red-500/25 bg-red-500/10 p-3 text-xs text-red-200">
                  {loginError}
                </div>
              )}

              <form onSubmit={handleLogin} className="mt-5 space-y-4">
                <div>
                  <label className="mb-1.5 block text-[11px] font-semibold tracking-[0.1em] text-zinc-400 uppercase">
                    Admin email
                  </label>
                  <input
                    required
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="hello@velomvisuals.com"
                    className="input-field"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-[11px] font-semibold tracking-[0.1em] text-zinc-400 uppercase">
                    Password
                  </label>
                  <input
                    required
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="input-field"
                  />
                </div>
                <NeonButton
                  type="submit"
                  disabled={loginLoading}
                  variant="primary"
                  size="lg"
                  className="w-full"
                >
                  {loginLoading ? 'Signing in…' : 'Sign in to admin console'}
                </NeonButton>
              </form>
            </Card>
          ) : (
            <div className="mt-6 space-y-6">
              {/* Tab Bar */}
              <div className="flex gap-2 overflow-x-auto border-b border-white/[0.07] pb-3">
                {TABS.map(({ key, label, icon: Icon }) => {
                  const active = activeTab === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setActiveTab(key)}
                      className={`inline-flex shrink-0 items-center gap-2 rounded-lg px-4 py-2.5 text-[11px] font-semibold tracking-[0.06em] uppercase transition ${
                        active
                          ? 'bg-[#FF5A1F] text-[#08090C]'
                          : 'border border-white/10 bg-white/[0.03] text-zinc-400 hover:border-white/20 hover:text-white'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      {label}
                    </button>
                  );
                })}
              </div>

              {activeTab === 'overview' && (
                <>
                  <AdminSectionErrorAlert error={sectionErrors.overview} loading={loadingData} />
                  <AdminOverview squads={squads} payments={payments} settings={settings} />
                </>
              )}

              {activeTab === 'squads' && (
                <>
                  <AdminSectionErrorAlert error={sectionErrors.squads} loading={loadingData} />
                  <AdminSquadsTab
                    squads={squads}
                    players={players}
                    onUpdateSquad={handleUpdateSquad}
                    onVerifyPlayer={handleVerifyPlayer}
                    onRetryCaptainLogin={handleRetryCaptainLogin}
                    onBackfillCaptainLogins={handleBackfillCaptainLogins}
                  />
                </>
              )}

              {activeTab === 'payments' && (
                <>
                  <AdminSectionErrorAlert error={sectionErrors.payments} loading={loadingData} />
                  <AdminPaymentsTab
                    payments={payments}
                    orphanPayments={orphanPayments}
                    squads={squads}
                    maxSquads={settings?.max_squads ?? 32}
                    onConfirmPayment={handleConfirmPayment}
                    onRejectPayment={handleRejectPayment}
                    onResolveOrphanPayment={handleResolveOrphanPayment}
                  />
                </>
              )}

              {activeTab === 'fixtures' && (
                <>
                  <AdminSectionErrorAlert error={sectionErrors.fixtures} loading={loadingData} />
                  <AdminFixturesTab
                    matches={matches}
                    squads={squads}
                    onCreateMatch={handleCreateMatch}
                    onUpdateMatch={handleUpdateMatch}
                    onDeleteMatch={handleDeleteMatch}
                  />
                </>
              )}

              {activeTab === 'announcements' && (
                <>
                  <AdminSectionErrorAlert
                    error={sectionErrors.announcements}
                    loading={loadingData}
                  />
                  <AdminAnnouncementsTab
                    announcements={announcements}
                    onCreate={handleCreateAnnouncement}
                    onUpdate={handleUpdateAnnouncement}
                    onDelete={handleDeleteAnnouncement}
                  />
                </>
              )}

              {activeTab === 'settings' && (
                <>
                  <AdminSectionErrorAlert error={sectionErrors.settings} loading={loadingData} />
                  {settings ? (
                    <AdminSettingsTab settings={settings} onSaveSettings={handleSaveSettings} />
                  ) : null}
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </PageTransition>
  );
}
