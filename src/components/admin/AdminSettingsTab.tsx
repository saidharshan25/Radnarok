import { useCallback, useEffect, useState } from 'react';
import { Activity, RefreshCw, Save, Settings } from 'lucide-react';
import {
  API_BASE,
  ApiError,
  SITE_URL,
  apiFetch,
  getApiUrlMisconfiguration,
} from '../../lib/api';
import type { AdminSettings } from '../../types/admin';
import { Card, NeonButton } from '../ui';

interface HealthDiagnostic {
  ok: boolean;
  label: string;
  allowedOriginsCount: number | null;
}

async function fetchHealthDiagnostic(): Promise<HealthDiagnostic> {
  try {
    const data = await apiFetch<{
      ok?: boolean;
      supabase?: string;
      allowedOriginsCount?: number;
    }>('/api/health', { cache: 'no-store' });

    const healthy = Boolean(data.ok) && data.supabase === 'connected';
    return {
      ok: healthy,
      label: healthy
        ? `200 OK · Supabase ${data.supabase}`
        : `Unhealthy (${data.supabase ?? 'unknown'})`,
      allowedOriginsCount:
        typeof data.allowedOriginsCount === 'number' ? data.allowedOriginsCount : null,
    };
  } catch (err) {
    return {
      ok: false,
      label: err instanceof ApiError ? err.detail : 'Request failed',
      allowedOriginsCount: null,
    };
  }
}

interface AdminSettingsTabProps {
  settings: AdminSettings | null;
  onSaveSettings: (patch: Partial<AdminSettings>) => Promise<void>;
}

export function AdminSettingsTab({ settings, onSaveSettings }: AdminSettingsTabProps) {
  const [registrationOpen, setRegistrationOpen] = useState(
    settings?.registration_open ?? true
  );
  const [maxSquads, setMaxSquads] = useState(settings?.max_squads ?? 32);
  const [streamUrl, setStreamUrl] = useState(settings?.stream_url ?? '');
  const [useManualPayment, setUseManualPayment] = useState(
    Boolean(settings?.use_manual_payment)
  );
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  const [checkingHealth, setCheckingHealth] = useState(false);
  const [healthResult, setHealthResult] = useState<HealthDiagnostic | null>(null);

  const runConnectionCheck = useCallback(async () => {
    setCheckingHealth(true);
    try {
      setHealthResult(await fetchHealthDiagnostic());
    } finally {
      setCheckingHealth(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    void fetchHealthDiagnostic().then((result) => {
      if (active) setHealthResult(result);
    });
    return () => {
      active = false;
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedNotice(false);
    try {
      await onSaveSettings({
        registration_open: registrationOpen,
        max_squads: Math.max(2, maxSquads),
        stream_url: streamUrl.trim() || null,
        use_manual_payment: useManualPayment,
      });
      setSavedNotice(true);
      window.setTimeout(() => setSavedNotice(false), 3000);
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
    <Card className="max-w-2xl">
      <div className="flex items-center gap-2 text-[11px] font-medium tracking-[0.1em] text-zinc-300 uppercase">
        <Settings className="h-4 w-4 text-muted" />
        Tournament settings
      </div>

      <form onSubmit={handleSubmit} className="mt-5 space-y-5">
        <label className="flex cursor-pointer items-center justify-between rounded-xl border border-white/[0.07] bg-white/[0.02] p-4">
          <div>
            <div className="text-sm font-medium text-white">Registration open</div>
            <div className="text-xs text-muted">
              Turn off to immediately pause all new squad registrations.
            </div>
          </div>
          <input
            type="checkbox"
            checked={registrationOpen}
            onChange={(e) => setRegistrationOpen(e.target.checked)}
            className="h-5 w-5 accent-[#FF5A1F]"
          />
        </label>

        <label className="flex cursor-pointer items-center justify-between rounded-xl border border-white/[0.07] bg-white/[0.02] p-4">
          <div>
            <div className="text-sm font-medium text-white">Use manual payment page</div>
            <div className="text-xs text-muted">
              Fallback mode: sends captains to the Razorpay Payment Page with a 48h hold instead of
              inline Checkout. Leave OFF for normal automated Checkout.
            </div>
          </div>
          <input
            type="checkbox"
            checked={useManualPayment}
            onChange={(e) => setUseManualPayment(e.target.checked)}
            className="h-5 w-5 accent-[#FF5A1F]"
          />
        </label>

        <div>
          <label className="mb-1.5 block text-[11px] font-semibold tracking-[0.1em] text-zinc-400 uppercase">
            Max squad capacity
          </label>
          <input
            type="number"
            min={2}
            max={256}
            value={maxSquads}
            onChange={(e) => setMaxSquads(Number(e.target.value) || 32)}
            className="input-field"
          />
        </div>

        <div>
          <label className="mb-1.5 block text-[11px] font-semibold tracking-[0.1em] text-zinc-400 uppercase">
            Live stream YouTube URL or video ID
          </label>
          <input
            value={streamUrl}
            onChange={(e) => setStreamUrl(e.target.value)}
            placeholder="e.g. https://www.youtube.com/watch?v=xxxx"
            className="input-field"
          />
          <p className="mt-1.5 text-xs text-muted">
            Overrides the fallback stream embed on <code className="text-zinc-300">/live</code>.
          </p>
        </div>

        {savedNotice && (
          <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-4 py-2.5 text-xs font-medium text-emerald-200">
            Settings saved successfully!
          </div>
        )}

        <NeonButton type="submit" disabled={saving} variant="primary" size="md">
          <Save className="h-4 w-4" />
          {saving ? 'Saving settings…' : 'Save settings'}
        </NeonButton>
      </form>
    </Card>

    <Card className="mt-6 max-w-2xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-[11px] font-medium tracking-[0.1em] text-zinc-300 uppercase">
          <Activity className="h-4 w-4 text-muted" />
          Connection check
        </div>
        <button
          type="button"
          onClick={() => void runConnectionCheck()}
          disabled={checkingHealth}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-3 text-xs font-medium text-zinc-200 transition-colors hover:border-white/20 hover:bg-white/[0.08] disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${checkingHealth ? 'animate-spin' : ''}`} />
          {checkingHealth ? 'Checking…' : 'Run check'}
        </button>
      </div>

      {(() => {
        const apiMisconfig = getApiUrlMisconfiguration();
        const apiOk = !apiMisconfig;
        const healthOk = Boolean(healthResult?.ok);
        const originsCount = healthResult?.allowedOriginsCount ?? null;
        const originsOk = typeof originsCount === 'number' && originsCount > 0;
        const siteUrlOk = Boolean(SITE_URL);

        const rows = [
          {
            label: 'API base URL (VITE_API_URL)',
            value: API_BASE || '(empty — using same origin)',
            ok: apiOk,
          },
          {
            label: 'GET /api/health',
            value: healthResult ? healthResult.label : 'Checking…',
            ok: healthOk,
          },
          {
            label: 'Server allowed origins count',
            value:
              originsCount !== null
                ? `${originsCount} origin${originsCount === 1 ? '' : 's'} allowed`
                : 'Unavailable',
            ok: originsOk,
          },
          {
            label: 'Build VITE_SITE_URL',
            value: SITE_URL || '(not set)',
            ok: siteUrlOk,
          },
        ];

        return (
          <div className="divide-y divide-white/[0.06] rounded-xl border border-white/[0.07] bg-white/[0.02]">
            {rows.map((row) => (
              <div
                key={row.label}
                className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs"
              >
                <span className="text-zinc-400">{row.label}</span>
                <span
                  className={`inline-flex items-center gap-2 font-mono ${
                    row.ok ? 'text-emerald-300' : 'text-red-300'
                  }`}
                >
                  <span
                    className={`h-2 w-2 rounded-full ${
                      row.ok ? 'bg-emerald-400' : 'bg-red-400'
                    }`}
                  />
                  {row.value}
                </span>
              </div>
            ))}
          </div>
        );
      })()}
    </Card>
  </>
  );
}
