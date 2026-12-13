import { useMemo, useState } from 'react';
import { BarChart3, CheckCircle2, Clock, Copy, IndianRupee, Users } from 'lucide-react';
import type { AdminPayment, AdminSettings, AdminSquad } from '../../types/admin';
import { Badge, Card } from '../ui';

interface AdminOverviewProps {
  squads: AdminSquad[];
  payments: AdminPayment[];
  settings: AdminSettings | null;
}

export function AdminOverview({ squads, payments, settings }: AdminOverviewProps) {
  const confirmedCount = squads.filter((s) => s.status === 'confirmed').length;
  const pendingVerificationCount = useMemo(
    () => payments.filter((p) => p.status === 'submitted').length,
    [payments]
  );
  const maxSquads = settings?.max_squads ?? 32;
  const slotsLeft = Math.max(0, maxSquads - confirmedCount);
  const [copiedSquadId, setCopiedSquadId] = useState<string | null>(null);
  const [codeQuery, setCodeQuery] = useState('');

  const totalCollectedInr = useMemo(() => {
    return payments
      .filter((p) => p.status === 'paid' || p.status === 'captured')
      .reduce(
        (acc, p) =>
          acc +
          (typeof p.amount_received === 'number'
            ? p.amount_received
            : Math.round((p.amount || 0) / 100)),
        0
      );
  }, [payments]);

  // Squads prioritizing pending/under_review first to quickly copy squad codes against bank statements
  const quickCopySquads = useMemo(() => {
    const q = codeQuery.trim().toLowerCase();
    const list = q
      ? squads.filter(
          (s) =>
            s.squad_code.toLowerCase().includes(q) ||
            s.squad_name.toLowerCase().includes(q) ||
            s.captain_name.toLowerCase().includes(q)
        )
      : [...squads].sort((a, b) => {
          const score = (s: AdminSquad) =>
            s.manual_payment_status === 'under_review'
              ? 0
              : s.status === 'pending_payment'
                ? 1
                : 2;
          return score(a) - score(b);
        });
    return list.slice(0, 12);
  }, [squads, codeQuery]);

  const handleCopyCode = async (squad: AdminSquad) => {
    try {
      await navigator.clipboard.writeText(squad.squad_code);
      setCopiedSquadId(squad.id);
      window.setTimeout(() => setCopiedSquadId(null), 2000);
    } catch {
      // Ignore clipboard failures
    }
  };

  // Group registrations per day (IST)
  const dailyChart = useMemo(() => {
    const counts = new Map<string, number>();
    for (const sq of squads) {
      const dayKey = new Date(sq.created_at).toLocaleDateString('en-CA', {
        timeZone: 'Asia/Kolkata',
      });
      counts.set(dayKey, (counts.get(dayKey) ?? 0) + 1);
    }
    const entries = Array.from(counts.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-14);
    const maxVal = Math.max(1, ...entries.map(([, v]) => v));
    return { entries, maxVal };
  }, [squads]);

  return (
    <div className="space-y-6">
      {/* KPI Grid */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <div className="flex items-center justify-between text-[11px] font-medium tracking-[0.1em] text-muted uppercase">
            <span>Confirmed squads</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-400" />
          </div>
          <div className="font-stat mt-2 text-4xl text-white">
            {confirmedCount}{' '}
            <span className="font-ui text-base font-medium text-muted">/ {maxSquads}</span>
          </div>
          <div className="mt-1 text-xs text-muted">Locked tournament slots</div>
        </Card>

        <Card>
          <div className="flex items-center justify-between text-[11px] font-medium tracking-[0.1em] text-muted uppercase">
            <span>Pending verification</span>
            <Clock className="h-4 w-4 text-[#FFE600]" />
          </div>
          <div className="font-stat mt-2 text-4xl text-[#FFE600]">
            {pendingVerificationCount}
          </div>
          <div className="mt-1 text-xs text-zinc-400">Submitted UTRs awaiting check</div>
        </Card>

        <Card>
          <div className="flex items-center justify-between text-[11px] font-medium tracking-[0.1em] text-muted uppercase">
            <span>Total collected</span>
            <IndianRupee className="h-4 w-4 text-emerald-400" />
          </div>
          <div className="font-stat mt-2 text-4xl text-emerald-300">
            ₹{totalCollectedInr.toLocaleString('en-IN')}
          </div>
          <div className="mt-1 text-xs text-muted">Sum of confirmed UPI receipts</div>
        </Card>

        <Card>
          <div className="flex items-center justify-between text-[11px] font-medium tracking-[0.1em] text-muted uppercase">
            <span>Slots left</span>
            <Users className="h-4 w-4 text-muted" />
          </div>
          <div className="font-stat mt-2 text-4xl text-white">
            {slotsLeft}{' '}
            <span className="font-ui text-base font-medium text-muted">/ {maxSquads}</span>
          </div>
          <div className="mt-1 text-xs text-muted">
            {settings?.registration_open ? 'Registration open' : 'Registration paused'}
          </div>
        </Card>
      </div>

      {/* Quick Squad Code Copy for Bank Statement Matching */}
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.07] pb-3">
          <div>
            <div className="text-[11px] font-medium tracking-[0.1em] text-zinc-300 uppercase">
              Quick copy squad code (bank statement matching)
            </div>
            <div className="mt-0.5 text-xs text-muted">
              Click any squad to copy its RGN code and search in your UPI/bank statement.
            </div>
          </div>
          <input
            type="search"
            value={codeQuery}
            onChange={(e) => setCodeQuery(e.target.value)}
            placeholder="Filter squad or code…"
            className="input-field max-w-xs text-xs"
          />
        </div>

        {quickCopySquads.length === 0 ? (
          <div className="py-6 text-center text-xs text-muted">No matching squads found.</div>
        ) : (
          <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {quickCopySquads.map((sq) => (
              <div
                key={sq.id}
                className="flex items-center justify-between gap-2 rounded-lg border border-white/[0.07] bg-white/[0.02] px-3 py-2"
              >
                <div className="min-w-0">
                  <div className="truncate text-xs font-medium text-white">{sq.squad_name}</div>
                  <div className="mt-0.5 flex items-center gap-1.5">
                    <span className="font-mono text-[11px] text-[#FFE600]">{sq.squad_code}</span>
                    {sq.manual_payment_status === 'under_review' && (
                      <Badge variant="yellow">Review</Badge>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void handleCopyCode(sq)}
                  className="inline-flex h-8 shrink-0 items-center gap-1 rounded-md border border-white/10 bg-white/[0.04] px-2.5 text-[11px] font-medium text-zinc-200 transition-colors hover:border-white/20 hover:bg-white/[0.08]"
                >
                  <Copy className="h-3 w-3" />
                  {copiedSquadId === sq.id ? 'Copied!' : 'Copy squad code'}
                </button>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Registrations Per Day Chart */}
      <Card>
        <div className="flex items-center justify-between border-b border-white/[0.07] pb-3">
          <div className="flex items-center gap-2 text-[11px] font-medium tracking-[0.1em] text-zinc-300 uppercase">
            <BarChart3 className="h-4 w-4 text-muted" />
            Registrations per day (IST)
          </div>
          <span className="text-xs text-muted">Last 14 active days</span>
        </div>

        {dailyChart.entries.length === 0 ? (
          <div className="py-12 text-center text-sm text-muted">
            No registrations recorded yet.
          </div>
        ) : (
          <div className="mt-6 flex h-52 items-end gap-2 overflow-x-auto pb-2 sm:gap-3">
            {dailyChart.entries.map(([day, count]) => {
              const heightPct = Math.max(10, Math.round((count / dailyChart.maxVal) * 100));
              const shortLabel = day.slice(5); // MM-DD
              return (
                <div key={day} className="flex min-w-[44px] flex-1 flex-col items-center gap-2">
                  <span className="text-xs font-bold text-[#FFE600]">{count}</span>
                  <div className="flex h-36 w-full items-end rounded-md bg-white/[0.04] p-1">
                    <div
                      className="w-full rounded-sm bg-[#FF5A1F] transition-all duration-300"
                      style={{ height: `${heightPct}%` }}
                      title={`${day}: ${count} squads`}
                    />
                  </div>
                  <span className="font-mono text-[10px] text-zinc-400">{shortLabel}</span>
                </div>
              );
            })}
          </div>
        )}
      </Card>
    </div>
  );
}
