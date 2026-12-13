import { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Clock, CreditCard, Download, XCircle } from 'lucide-react';
import { downloadCsv } from '../../lib/csv';
import type { AdminOrphanPayment, AdminPayment, AdminSquad } from '../../types/admin';
import { Badge, Card } from '../ui';

interface AdminPaymentsTabProps {
  payments: AdminPayment[];
  orphanPayments?: AdminOrphanPayment[];
  squads: AdminSquad[];
  onConfirmManualPayment: (squadId: string, paymentId: string) => Promise<boolean>;
  onRejectManualPayment: (squadId: string, reason?: string) => Promise<boolean>;
  onResolveOrphanPayment?: (id: string, note?: string) => Promise<boolean>;
}

export function AdminPaymentsTab({
  payments,
  orphanPayments = [],
  squads,
  onConfirmManualPayment,
  onRejectManualPayment,
  onResolveOrphanPayment,
}: AdminPaymentsTabProps) {
  const squadMap = new Map(squads.map((s) => [s.id, s]));
  const [paymentIdInputs, setPaymentIdInputs] = useState<Record<string, string>>({});
  const [rowError, setRowError] = useState<Record<string, string>>({});
  const [busySquadId, setBusySquadId] = useState<string | null>(null);
  const [orphanNoteInputs, setOrphanNoteInputs] = useState<Record<string, string>>({});
  const [busyOrphanId, setBusyOrphanId] = useState<string | null>(null);

  const unresolvedOrphans = useMemo(
    () => orphanPayments.filter((o) => !o.resolved),
    [orphanPayments]
  );

  const sortedOrphanPayments = useMemo(() => {
    const rank = (o: AdminOrphanPayment) => {
      if (o.resolved) return 2;
      return o.reason.toLowerCase().includes('no slot') ? 0 : 1;
    };
    return [...orphanPayments].sort((a, b) => rank(a) - rank(b));
  }, [orphanPayments]);

  const pendingManualSquads = useMemo(
    () =>
      squads.filter(
        (s) =>
          s.status === 'pending_payment' &&
          (s.manual_payment_status === 'under_review' ||
            Boolean(s.manual_payment_claimed_at) ||
            s.squad_code.startsWith('RGN-'))
      ),
    [squads]
  );

  const handleMarkPaid = async (squadId: string) => {
    const pid = (paymentIdInputs[squadId] ?? '').trim();
    if (!/^pay_[A-Za-z0-9]{8,40}$/.test(pid)) {
      setRowError((prev) => ({
        ...prev,
        [squadId]: 'Enter a valid Razorpay Payment ID (starts with pay_).',
      }));
      return;
    }

    setRowError((prev) => {
      const next = { ...prev };
      delete next[squadId];
      return next;
    });
    setBusySquadId(squadId);
    try {
      const ok = await onConfirmManualPayment(squadId, pid);
      if (ok) {
        setPaymentIdInputs((prev) => {
          const next = { ...prev };
          delete next[squadId];
          return next;
        });
      }
    } finally {
      setBusySquadId(null);
    }
  };

  const handleReject = async (squadId: string) => {
    setBusySquadId(squadId);
    try {
      await onRejectManualPayment(squadId);
    } finally {
      setBusySquadId(null);
    }
  };

  const handleResolveOrphan = async (id: string) => {
    if (!onResolveOrphanPayment) return;
    setBusyOrphanId(id);
    try {
      const ok = await onResolveOrphanPayment(id, orphanNoteInputs[id]?.trim() || undefined);
      if (ok) {
        setOrphanNoteInputs((prev) => {
          const next = { ...prev };
          delete next[id];
          return next;
        });
      }
    } finally {
      setBusyOrphanId(null);
    }
  };

  const exportPaymentsCsv = () => {
    downloadCsv(
      'ragnarok-payments.csv',
      ['Squad Code', 'Squad Name', 'Order ID', 'Payment ID', 'Amount INR', 'Status', 'Verified At', 'Created At'],
      payments.map((p) => {
        const sq = squadMap.get(p.squad_id);
        return [
          sq?.squad_code ?? '',
          sq?.squad_name ?? 'Unknown',
          p.razorpay_order_id ?? '',
          p.razorpay_payment_id ?? '',
          Math.round((p.amount || 0) / 100),
          p.status,
          p.verified_at ?? '',
          p.created_at,
        ];
      })
    );
  };

  return (
    <div className="space-y-6">
      {orphanPayments.length > 0 && (
        <Card className="border-amber-500/30 p-0">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.07] bg-amber-500/[0.07] px-5 py-4">
            <div className="flex items-center gap-2 text-[11px] font-medium tracking-[0.1em] text-amber-200 uppercase">
              <AlertTriangle className="h-4 w-4 text-[#FFE600]" />
              Orphan &amp; recovery payments ({unresolvedOrphans.length} unresolved)
            </div>
            <span className="text-xs text-amber-100/80">
              Verified Razorpay payments needing manual squad recovery or refund
            </span>
          </div>

          <div className="divide-y divide-white/[0.06]">
            {sortedOrphanPayments.map((op) => {
              const isBusy = busyOrphanId === op.id;
              const needsRefund = !op.resolved && op.reason.toLowerCase().includes('no slot');
              return (
                <div
                  key={op.id}
                  className="flex flex-col gap-3 px-5 py-4 lg:flex-row lg:items-center lg:justify-between"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-[#FFE600]">
                        {op.razorpay_payment_id}
                      </span>
                      {needsRefund && <Badge variant="orange">Needs refund</Badge>}
                      <Badge variant={op.resolved ? 'live' : 'yellow'}>
                        {op.resolved ? 'Resolved' : op.reason}
                      </Badge>
                      <Badge variant="neutral">{op.source}</Badge>
                      <span className="font-mono text-xs text-white">
                        ₹{Math.round((op.amount || 0) / 100)}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
                      {op.razorpay_order_id && <span>Order: {op.razorpay_order_id}</span>}
                      {op.squad_code && <span>Code: {op.squad_code}</span>}
                      {op.payer_email && <span>Email: {op.payer_email}</span>}
                      {op.payer_phone && <span>Phone: {op.payer_phone}</span>}
                      <span>
                        {new Date(op.created_at).toLocaleString('en-IN', {
                          timeZone: 'Asia/Kolkata',
                        })}
                      </span>
                    </div>
                    {op.resolved && op.resolution_note && (
                      <div className="text-xs text-emerald-300">Note: {op.resolution_note}</div>
                    )}
                  </div>

                  {!op.resolved && onResolveOrphanPayment && (
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                      <input
                        value={orphanNoteInputs[op.id] ?? ''}
                        disabled={isBusy}
                        onChange={(e) =>
                          setOrphanNoteInputs((prev) => ({ ...prev, [op.id]: e.target.value }))
                        }
                        placeholder="Resolution note (e.g. Refunded)"
                        className="input-field min-w-[200px] text-xs"
                      />
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleResolveOrphan(op.id)}
                        className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/15 px-3.5 text-xs font-semibold text-emerald-200 transition-colors hover:bg-emerald-500/25 disabled:opacity-45"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Mark resolved
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </Card>
      )}

      {/* Pending Manual Payments */}
      <Card className="p-0">
        <div className="flex items-center justify-between border-b border-white/[0.07] px-5 py-4">
          <div className="flex items-center gap-2 text-[11px] font-medium tracking-[0.1em] text-zinc-300 uppercase">
            <Clock className="h-4 w-4 text-[#FFE600]" />
            Pending manual payments ({pendingManualSquads.length})
          </div>
        </div>

        {pendingManualSquads.length === 0 ? (
          <div className="py-10 text-center text-sm text-muted">
            Nothing here yet — no squads waiting for manual payment review.
          </div>
        ) : (
          <div className="divide-y divide-white/[0.06]">
            {pendingManualSquads.map((sq) => {
              const claimTime = sq.manual_payment_claimed_at || sq.created_at;
              const isBusy = busySquadId === sq.id;
              const typedId = paymentIdInputs[sq.id] ?? '';

              return (
                <div
                  key={sq.id}
                  className="flex flex-col gap-4 px-5 py-4 lg:flex-row lg:items-center lg:justify-between"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-[#FFE600]">
                        {sq.squad_code}
                      </span>
                      <span className="font-heading text-base font-semibold text-white">
                        {sq.squad_name}
                      </span>
                      <Badge
                        variant={
                          sq.manual_payment_status === 'under_review'
                            ? 'yellow'
                            : sq.manual_payment_status === 'rejected'
                              ? 'orange'
                              : 'neutral'
                        }
                      >
                        {sq.manual_payment_status === 'under_review'
                          ? 'Under review'
                          : sq.manual_payment_status === 'rejected'
                            ? 'Rejected / re-pay'
                            : 'Awaiting claim'}
                      </Badge>
                    </div>
                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
                      <span>{sq.captain_name}</span>
                      <span>Phone: {sq.captain_phone}</span>
                      <span>Email: {sq.captain_email}</span>
                      <span>
                        {new Date(claimTime).toLocaleString('en-IN', {
                          timeZone: 'Asia/Kolkata',
                        })}
                      </span>
                    </div>
                    {rowError[sq.id] && (
                      <div className="text-xs font-medium text-red-300">{rowError[sq.id]}</div>
                    )}
                  </div>

                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                    <input
                      value={typedId}
                      disabled={isBusy}
                      onChange={(e) =>
                        setPaymentIdInputs((prev) => ({
                          ...prev,
                          [sq.id]: e.target.value.trim(),
                        }))
                      }
                      placeholder="pay_XXXXXXXXXXXXXX"
                      aria-label={`Razorpay payment ID for ${sq.squad_name}`}
                      className="input-field min-w-[210px] font-mono text-xs"
                    />
                    <button
                      type="button"
                      disabled={isBusy || !typedId}
                      onClick={() => void handleMarkPaid(sq.id)}
                      className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/15 px-3.5 text-xs font-semibold text-emerald-200 transition-colors hover:bg-emerald-500/25 disabled:opacity-45"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Mark as paid
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleReject(sq.id)}
                      className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-red-500/25 bg-red-500/10 px-3.5 text-xs font-medium text-red-200 transition-colors hover:bg-red-500/20 disabled:opacity-45"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      Reject / ask to re-pay
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      {/* Existing Payments Ledger */}
      <Card className="overflow-x-auto p-0">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.07] px-5 py-4">
          <div className="flex items-center gap-2 text-[11px] font-medium tracking-[0.1em] text-zinc-300 uppercase">
            <CreditCard className="h-4 w-4 text-muted" />
            Razorpay payments ({payments.length})
          </div>
          <button
            type="button"
            onClick={exportPaymentsCsv}
            disabled={payments.length === 0}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.03] px-3 py-1.5 text-[11px] font-medium tracking-[0.04em] text-zinc-300 transition-colors hover:border-white/20 hover:text-white disabled:opacity-45"
          >
            <Download className="h-3.5 w-3.5" />
            Payments CSV
          </button>
        </div>

        {payments.length === 0 ? (
          <div className="py-12 text-center text-sm text-muted">No payment orders created yet.</div>
        ) : (
          <table className="w-full min-w-[780px] text-left text-xs">
            <thead className="border-b border-white/[0.07] bg-white/[0.02] text-[10px] font-medium tracking-[0.1em] text-muted uppercase">
              <tr>
                <th className="px-4 py-3">Squad</th>
                <th className="px-4 py-3">Order ID</th>
                <th className="px-4 py-3">Payment ID</th>
                <th className="px-4 py-3">Amount</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Verified at</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06]">
              {payments.map((p) => {
                const sq = squadMap.get(p.squad_id);
                return (
                  <tr key={p.id} className="hover:bg-white/[0.02]">
                    <td className="px-4 py-3">
                      <div className="font-medium text-white">{sq?.squad_name ?? 'Unknown'}</div>
                      <div className="font-mono text-[11px] text-muted">{sq?.squad_code}</div>
                    </td>
                    <td className="px-4 py-3 font-mono text-zinc-400">
                      {p.razorpay_order_id || '—'}
                    </td>
                    <td className="px-4 py-3 font-mono text-zinc-400">
                      {p.razorpay_payment_id || '—'}
                    </td>
                    <td className="px-4 py-3 font-medium text-[#FFE600]">
                      ₹{Math.round((p.amount || 0) / 100)}
                    </td>
                    <td className="px-4 py-3">
                      <Badge
                        variant={
                          p.status === 'paid' || p.status === 'captured'
                            ? 'live'
                            : p.status === 'failed'
                              ? 'orange'
                              : 'yellow'
                        }
                      >
                        {p.status}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-muted">
                      {p.verified_at
                        ? new Date(p.verified_at).toLocaleString('en-IN', {
                            timeZone: 'Asia/Kolkata',
                          })
                        : '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  );
}
