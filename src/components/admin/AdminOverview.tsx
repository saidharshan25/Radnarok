import { useMemo } from 'react';
import { BarChart3, CheckCircle2, Clock, IndianRupee, Users } from 'lucide-react';
import type { AdminPayment, AdminSettings, AdminSquad } from '../../types/admin';
import { Card } from '../ui';

interface AdminOverviewProps {
  squads: AdminSquad[];
  payments: AdminPayment[];
  settings: AdminSettings | null;
}

export function AdminOverview({ squads, payments, settings }: AdminOverviewProps) {
  const confirmedCount = squads.filter((s) => s.status === 'confirmed').length;
  const pendingCount = squads.filter((s) => s.status === 'pending_payment').length;
  const maxSquads = settings?.max_squads ?? 32;
  const slotsLeft = Math.max(0, maxSquads - confirmedCount);

  const paidRevenueInr = useMemo(() => {
    const paidSumPaise = payments
      .filter((p) => p.status === 'paid' || p.status === 'captured')
      .reduce((acc, p) => acc + (p.amount || 0), 0);
    return Math.round(paidSumPaise / 100);
  }, [payments]);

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
            <span>Total squads</span>
            <Users className="h-4 w-4 text-muted" />
          </div>
          <div className="font-stat mt-2 text-4xl text-white">{squads.length}</div>
          <div className="mt-1 text-xs text-muted">All statuses combined</div>
        </Card>

        <Card>
          <div className="flex items-center justify-between text-[11px] font-medium tracking-[0.1em] text-muted uppercase">
            <span>Confirmed vs pending</span>
            <CheckCircle2 className="h-4 w-4 text-muted" />
          </div>
          <div className="font-stat mt-2 text-4xl text-[#FFE600]">
            {confirmedCount}{' '}
            <span className="font-ui text-lg font-semibold text-muted">
              / {pendingCount} pending
            </span>
          </div>
          <div className="mt-1 flex items-center gap-1 text-xs text-emerald-300">
            <Clock className="h-3.5 w-3.5" />
            Live verification ratio
          </div>
        </Card>

        <Card>
          <div className="flex items-center justify-between text-[11px] font-medium tracking-[0.1em] text-muted uppercase">
            <span>Revenue collected</span>
            <IndianRupee className="h-4 w-4 text-muted" />
          </div>
          <div className="font-stat mt-2 text-4xl text-emerald-300">
            ₹{paidRevenueInr.toLocaleString('en-IN')}
          </div>
          <div className="mt-1 text-xs text-muted">Verified Razorpay entries</div>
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
