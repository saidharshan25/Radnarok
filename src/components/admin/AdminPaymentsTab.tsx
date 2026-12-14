import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  Download,
  ExternalLink,
  Search,
  XCircle,
} from 'lucide-react';
import { downloadCsv, formatCsvTextCell } from '../../lib/csv';
import { ENTRY_FEE } from '../../config/event';
import type { AdminOrphanPayment, AdminPayment, AdminSquad } from '../../types/admin';
import { Badge, Card } from '../ui';

export interface ConfirmPaymentPayload {
  amount_received: number;
  confirm_anyway?: boolean;
  note?: string;
}

interface AdminPaymentsTabProps {
  payments: AdminPayment[];
  orphanPayments?: AdminOrphanPayment[];
  squads: AdminSquad[];
  maxSquads?: number;
  onConfirmPayment: (
    paymentId: string,
    payload: ConfirmPaymentPayload
  ) => Promise<{ ok: boolean; error?: string; amountMismatch?: boolean }>;
  onRejectPayment: (
    paymentId: string,
    reason: string
  ) => Promise<{ ok: boolean; error?: string }>;
  onResolveOrphanPayment?: (id: string, note?: string) => Promise<boolean>;
}

type FilterStatus = 'all' | 'pending' | 'confirmed' | 'rejected';

function whatsappUrl(phone: string): string | null {
  const digits = phone.replace(/\D/g, '').slice(-10);
  return digits.length === 10 ? `https://wa.me/91${digits}` : null;
}

export function AdminPaymentsTab({
  payments,
  orphanPayments = [],
  squads,
  maxSquads = 32,
  onConfirmPayment,
  onRejectPayment,
  onResolveOrphanPayment,
}: AdminPaymentsTabProps) {
  const squadMap = useMemo(() => new Map(squads.map((s) => [s.id, s])), [squads]);
  const confirmedSquadCount = useMemo(
    () => squads.filter((s) => s.status === 'confirmed').length,
    [squads]
  );
  const noSlotLeft = confirmedSquadCount >= maxSquads;

  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [nowMs] = useState(() => Date.now());
  const [amountInputs, setAmountInputs] = useState<Record<string, string>>({});
  const [confirmAnywayIds, setConfirmAnywayIds] = useState<Record<string, boolean>>({});
  const [overrideNotes, setOverrideNotes] = useState<Record<string, string>>({});
  const [rejectOpenIds, setRejectOpenIds] = useState<Record<string, boolean>>({});
  const [rejectReasons, setRejectReasons] = useState<Record<string, string>>({});
  const [rowError, setRowError] = useState<Record<string, string>>({});
  const [busyPaymentId, setBusyPaymentId] = useState<string | null>(null);

  const [statusFilter, setStatusFilter] = useState<FilterStatus>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const [orphanNoteInputs, setOrphanNoteInputs] = useState<Record<string, string>>({});
  const [busyOrphanId, setBusyOrphanId] = useState<string | null>(null);

  const utrCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of payments) {
      const u = (p.utr ?? '').trim().toLowerCase();
      if (u) counts.set(u, (counts.get(u) ?? 0) + 1);
    }
    return counts;
  }, [payments]);

  const pendingPayments = useMemo(
    () => payments.filter((p) => p.status === 'submitted'),
    [payments]
  );

  const filteredLedgerPayments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return payments.filter((p) => {
      if (statusFilter === 'pending' && p.status !== 'submitted') return false;
      if (statusFilter === 'confirmed' && p.status !== 'paid' && p.status !== 'captured')
        return false;
      if (statusFilter === 'rejected' && p.status !== 'rejected') return false;

      if (!q) return true;
      const sq = squadMap.get(p.squad_id);
      return (
        (sq?.squad_name ?? '').toLowerCase().includes(q) ||
        (sq?.squad_code ?? '').toLowerCase().includes(q) ||
        (p.utr ?? '').toLowerCase().includes(q) ||
        (p.payer_note ?? '').toLowerCase().includes(q)
      );
    });
  }, [payments, statusFilter, searchQuery, squadMap]);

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

  const handleCopy = async (value: string, key: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleConfirm = async (p: AdminPayment) => {
    const rawAmount = amountInputs[p.id] ?? String(ENTRY_FEE);
    const parsedAmount = Number(rawAmount);
    if (!Number.isInteger(parsedAmount) || parsedAmount < 0) {
      setRowError((prev) => ({
        ...prev,
        [p.id]: 'Enter a valid whole-rupee amount (e.g. 149).',
      }));
      return;
    }

    const isMismatch = parsedAmount !== ENTRY_FEE;
    const confirmAnyway = Boolean(confirmAnywayIds[p.id]);
    const note = (overrideNotes[p.id] ?? '').trim();

    if (isMismatch && (!confirmAnyway || note.length < 3)) {
      setRowError((prev) => ({
        ...prev,
        [p.id]: `Amount ₹${parsedAmount} differs from ₹${ENTRY_FEE}. Check "Confirm anyway" with a written note (min 3 chars), or Reject.`,
      }));
      return;
    }

    setRowError((prev) => {
      const next = { ...prev };
      delete next[p.id];
      return next;
    });
    setBusyPaymentId(p.id);
    try {
      const res = await onConfirmPayment(p.id, {
        amount_received: parsedAmount,
        ...(isMismatch ? { confirm_anyway: true, note } : {}),
      });
      if (!res.ok) {
        setRowError((prev) => ({
          ...prev,
          [p.id]: res.error || 'Could not confirm payment.',
        }));
      }
    } finally {
      setBusyPaymentId(null);
    }
  };

  const handleReject = async (p: AdminPayment) => {
    const reason = (rejectReasons[p.id] ?? '').trim();
    if (reason.length < 3) {
      setRowError((prev) => ({
        ...prev,
        [p.id]: 'Enter a rejection reason (at least 3 characters).',
      }));
      return;
    }

    setRowError((prev) => {
      const next = { ...prev };
      delete next[p.id];
      return next;
    });
    setBusyPaymentId(p.id);
    try {
      const res = await onRejectPayment(p.id, reason);
      if (!res.ok) {
        setRowError((prev) => ({
          ...prev,
          [p.id]: res.error || 'Could not reject payment.',
        }));
      } else {
        setRejectOpenIds((prev) => ({ ...prev, [p.id]: false }));
      }
    } finally {
      setBusyPaymentId(null);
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
      [
        'Squad Code',
        'Squad Name',
        'Captain Name',
        'Captain Phone',
        'Method',
        'UTR',
        'Payer Note',
        'Expected INR',
        'Received INR',
        'Status',
        'Reject Reason',
        'Reviewed By',
        'Reviewed At',
        'Submitted At',
      ],
      filteredLedgerPayments.map((p) => {
        const sq = squadMap.get(p.squad_id);
        return [
          sq?.squad_code ?? '',
          sq?.squad_name ?? 'Unknown',
          sq?.captain_name ?? '',
          formatCsvTextCell(sq?.captain_phone),
          p.payment_method ?? 'upi_qr',
          formatCsvTextCell(p.utr ?? p.razorpay_payment_id ?? ''),
          p.payer_note ?? '',
          Math.round((p.amount || 0) / 100),
          typeof p.amount_received === 'number'
            ? p.amount_received
            : p.status === 'paid' || p.status === 'captured'
              ? Math.round((p.amount || 0) / 100)
              : '',
          p.status,
          p.reject_reason ?? '',
          p.confirmed_by ?? '',
          p.confirmed_at ?? p.verified_at ?? '',
          p.submitted_at ?? p.created_at,
        ];
      })
    );
  };

  return (
    <div className="space-y-6">
      {/* Orphan / Needs refund panel */}
      {orphanPayments.length > 0 && (
        <Card className="border-amber-500/30 p-0">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.07] bg-amber-500/[0.07] px-5 py-4">
            <div className="flex items-center gap-2 text-[11px] font-medium tracking-[0.1em] text-amber-200 uppercase">
              <AlertTriangle className="h-4 w-4 text-[#FFD34D]" />
              Orphan &amp; Needs refund payments ({unresolvedOrphans.length} unresolved)
            </div>
            <span className="text-xs text-amber-100/80">
              Paid-no-slot and recovery entries requiring refund or manual resolution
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
                      <span className="font-mono text-xs font-semibold text-[#FFD34D]">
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
                        placeholder="Resolution note (e.g. Refunded via UPI)"
                        className="input-field min-w-[210px] text-xs"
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

      {/* Pending Verification List */}
      <Card className="p-0">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.07] px-5 py-4">
          <div className="flex items-center gap-2 text-[11px] font-medium tracking-[0.1em] text-zinc-300 uppercase">
            <Clock className="h-4 w-4 text-[#FFD34D]" />
            Pending verification ({pendingPayments.length})
          </div>
          <span className="text-xs text-muted">
            Match UTR + remarks against your bank statement, then Confirm or Reject
          </span>
        </div>

        {pendingPayments.length === 0 ? (
          <div className="py-10 text-center text-sm text-muted">
            No submitted UPI payments waiting for verification.
          </div>
        ) : (
          <div className="divide-y divide-white/[0.06]">
            {pendingPayments.map((p) => {
              const sq = squadMap.get(p.squad_id);
              const isBusy = busyPaymentId === p.id;
              const rawAmt = amountInputs[p.id] ?? String(ENTRY_FEE);
              const parsedAmt = Number(rawAmountOrZero(rawAmt));
              const isMismatch = parsedAmt !== ENTRY_FEE;
              const utrKey = (p.utr ?? '').trim().toLowerCase();
              const utrReused = Boolean(utrKey && (utrCounts.get(utrKey) ?? 0) > 1);
              const rowNoSlot = noSlotLeft && sq?.status !== 'confirmed';
              const receiptNeedsReconcile =
                sq?.status === 'confirmed' && p.status !== 'paid' && p.status !== 'captured';
              const submittedIso = p.submitted_at || p.created_at;
              const staleOver24h =
                nowMs - new Date(submittedIso).getTime() > 24 * 60 * 60 * 1000;
              const waHref = sq?.captain_phone ? whatsappUrl(sq.captain_phone) : null;
              const isRejectOpen = Boolean(rejectOpenIds[p.id]);

              return (
                <div key={p.id} className="space-y-4 px-5 py-5">
                  <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-heading text-base font-semibold text-white">
                          {sq?.squad_name ?? 'Unknown squad'}
                        </span>
                        {sq?.squad_code && (
                          <button
                            type="button"
                            onClick={() => void handleCopy(sq.squad_code, `sq-${p.id}`)}
                            className="inline-flex items-center gap-1 rounded-md border border-[#FFD34D]/30 bg-[#FFD34D]/10 px-2 py-0.5 font-mono text-xs font-semibold text-[#FFD34D] hover:bg-[#FFD34D]/20"
                          >
                            {sq.squad_code}
                            <Copy className="h-3 w-3" />
                            {copiedKey === `sq-${p.id}` && (
                              <span className="text-[10px]">Copied</span>
                            )}
                          </button>
                        )}
                        <Badge variant="neutral">Expected ₹{ENTRY_FEE}</Badge>
                      </div>

                      {/* Warnings */}
                      {(utrReused || rowNoSlot || staleOver24h || receiptNeedsReconcile) && (
                        <div className="flex flex-wrap gap-2">
                          {utrReused && <Badge variant="orange">Warning: UTR reused</Badge>}
                          {rowNoSlot && <Badge variant="orange">Warning: No slot left</Badge>}
                          {staleOver24h && <Badge variant="yellow">Warning: Submitted &gt; 24h ago</Badge>}
                          {receiptNeedsReconcile && (
                            <Badge variant="frost">
                              Squad already admitted — Confirm records the receipt
                            </Badge>
                          )}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-zinc-300">
                        <span>
                          Captain: <strong className="text-white">{sq?.captain_name ?? '—'}</strong>
                        </span>
                        {sq?.captain_phone && (
                          <span className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => void handleCopy(sq.captain_phone, `ph-${p.id}`)}
                              className="inline-flex items-center gap-1 font-mono text-zinc-200 underline decoration-dotted underline-offset-2 hover:text-white"
                            >
                              {sq.captain_phone}
                              <Copy className="h-3 w-3 text-muted" />
                              {copiedKey === `ph-${p.id}` && (
                                <span className="text-[10px] text-emerald-300">Copied</span>
                              )}
                            </button>
                            {waHref && (
                              <a
                                href={waHref}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-0.5 text-emerald-300 hover:underline"
                              >
                                WhatsApp
                                <ExternalLink className="h-3 w-3" />
                              </a>
                            )}
                          </span>
                        )}
                        <span className="text-muted">
                          Submitted:{' '}
                          {new Date(submittedIso).toLocaleString('en-IN', {
                            timeZone: 'Asia/Kolkata',
                          })}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-3 text-xs">
                        <span className="text-muted">UTR:</span>
                        {p.utr ? (
                          <button
                            type="button"
                            data-testid={`utr-copy-${p.id}`}
                            onClick={() => void handleCopy(p.utr!, `utr-${p.id}`)}
                            className="inline-flex items-center gap-1.5 rounded-md border border-white/15 bg-white/[0.04] px-2.5 py-1 font-mono text-sm font-semibold text-white hover:bg-white/[0.08]"
                          >
                            {p.utr}
                            <Copy className="h-3.5 w-3.5 text-muted" />
                            {copiedKey === `utr-${p.id}` && (
                              <span className="text-[10px] text-emerald-300">Copied</span>
                            )}
                          </button>
                        ) : (
                          <span className="font-mono text-zinc-500">—</span>
                        )}
                        {p.payer_note && (
                          <span className="text-zinc-300">
                            Payer note: <strong className="text-white">{p.payer_note}</strong>
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Confirm / Amount Received / Reject controls */}
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                      <div className="flex items-center gap-1.5">
                        <label
                          htmlFor={`amt-${p.id}`}
                          className="text-[11px] font-medium text-muted"
                        >
                          Received ₹
                        </label>
                        <input
                          id={`amt-${p.id}`}
                          type="number"
                          min={0}
                          max={100000}
                          disabled={isBusy}
                          value={rawAmt}
                          onChange={(e) =>
                            setAmountInputs((prev) => ({ ...prev, [p.id]: e.target.value }))
                          }
                          className="input-field w-24 font-mono text-xs"
                        />
                      </div>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleConfirm(p)}
                        className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/15 px-3.5 text-xs font-semibold text-emerald-200 transition-colors hover:bg-emerald-500/25 disabled:opacity-45"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {isMismatch && confirmAnywayIds[p.id] ? 'Confirm anyway' : 'Confirm'}
                      </button>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          setRejectOpenIds((prev) => ({ ...prev, [p.id]: !isRejectOpen }))
                        }
                        className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-red-500/25 bg-red-500/10 px-3.5 text-xs font-medium text-red-200 transition-colors hover:bg-red-500/20 disabled:opacity-45"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        Reject
                      </button>
                    </div>
                  </div>

                  {/* Amount mismatch override controls */}
                  {isMismatch && (
                    <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-100">
                      <div className="font-semibold">
                        Amount mismatch: received ₹{Number.isNaN(parsedAmt) ? '?' : parsedAmt} instead
                        of ₹{ENTRY_FEE}. Reject this payment or check &quot;Confirm anyway&quot;
                        with a written note.
                      </div>
                      <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:items-center">
                        <label className="inline-flex cursor-pointer items-center gap-2">
                          <input
                            type="checkbox"
                            checked={Boolean(confirmAnywayIds[p.id])}
                            onChange={(e) =>
                              setConfirmAnywayIds((prev) => ({
                                ...prev,
                                [p.id]: e.target.checked,
                              }))
                            }
                            className="h-4 w-4 accent-[#FFD34D]"
                          />
                          <span>Confirm anyway</span>
                        </label>
                        {confirmAnywayIds[p.id] && (
                          <input
                            type="text"
                            value={overrideNotes[p.id] ?? ''}
                            onChange={(e) =>
                              setOverrideNotes((prev) => ({ ...prev, [p.id]: e.target.value }))
                            }
                            placeholder="Required note explaining amount difference…"
                            className="input-field flex-1 text-xs"
                          />
                        )}
                      </div>
                    </div>
                  )}

                  {/* Reject reason input */}
                  {isRejectOpen && (
                    <div className="flex flex-col gap-2 rounded-lg border border-red-500/25 bg-red-500/10 p-3 sm:flex-row sm:items-center">
                      <input
                        type="text"
                        value={rejectReasons[p.id] ?? ''}
                        disabled={isBusy}
                        onChange={(e) =>
                          setRejectReasons((prev) => ({ ...prev, [p.id]: e.target.value }))
                        }
                        placeholder="Required rejection reason (e.g. UTR not found in bank statement)"
                        className="input-field flex-1 text-xs"
                      />
                      <button
                        type="button"
                        disabled={isBusy || (rejectReasons[p.id] ?? '').trim().length < 3}
                        onClick={() => void handleReject(p)}
                        className="inline-flex h-9 shrink-0 items-center justify-center rounded-lg bg-red-600 px-3.5 text-xs font-semibold text-white transition hover:bg-red-500 disabled:opacity-45"
                      >
                        Confirm rejection
                      </button>
                    </div>
                  )}

                  {rowError[p.id] && (
                    <div className="text-xs font-medium text-red-300">{rowError[p.id]}</div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </Card>

      {/* All Payments Ledger */}
      <Card className="overflow-x-auto p-0">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.07] px-5 py-4">
          <div className="flex items-center gap-2 text-[11px] font-medium tracking-[0.1em] text-zinc-300 uppercase">
            <CreditCard className="h-4 w-4 text-muted" />
            All payments ({filteredLedgerPayments.length} / {payments.length})
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex rounded-lg border border-white/10 bg-white/[0.02] p-0.5 text-[11px]">
              {(['all', 'pending', 'confirmed', 'rejected'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setStatusFilter(tab)}
                  className={`rounded-md px-2.5 py-1 capitalize transition ${
                    statusFilter === tab
                      ? 'bg-[#FFBA00] font-semibold text-[#0A0A0A]'
                      : 'text-zinc-300 hover:text-white'
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>

            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search team, code or UTR…"
                className="input-field w-48 pl-8 text-xs sm:w-56"
              />
            </div>

            <button
              type="button"
              onClick={exportPaymentsCsv}
              disabled={filteredLedgerPayments.length === 0}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.03] px-3 py-1.5 text-[11px] font-medium tracking-[0.04em] text-zinc-300 transition-colors hover:border-white/20 hover:text-white disabled:opacity-45"
            >
              <Download className="h-3.5 w-3.5" />
              Payments CSV
            </button>
          </div>
        </div>

        {filteredLedgerPayments.length === 0 ? (
          <div className="py-12 text-center text-sm text-muted">No matching payments found.</div>
        ) : (
          <table className="w-full min-w-[820px] text-left text-xs">
            <thead className="border-b border-white/[0.07] bg-white/[0.02] text-[10px] font-medium tracking-[0.1em] text-muted uppercase">
              <tr>
                <th className="px-4 py-3">Squad</th>
                <th className="px-4 py-3">UTR / Reference</th>
                <th className="px-4 py-3">Payer note</th>
                <th className="px-4 py-3">Amount</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Reviewed by &amp; details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06]">
              {filteredLedgerPayments.map((p) => {
                const sq = squadMap.get(p.squad_id);
                const received =
                  typeof p.amount_received === 'number'
                    ? p.amount_received
                    : p.status === 'paid' || p.status === 'captured'
                      ? Math.round((p.amount || 0) / 100)
                      : null;
                return (
                  <tr key={p.id} className="hover:bg-white/[0.02]">
                    <td className="px-4 py-3">
                      <div className="font-medium text-white">{sq?.squad_name ?? 'Unknown'}</div>
                      <div className="font-mono text-[11px] text-muted">{sq?.squad_code}</div>
                    </td>
                    <td className="px-4 py-3 font-mono text-zinc-200">
                      {p.utr || p.razorpay_payment_id || '—'}
                    </td>
                    <td className="px-4 py-3 text-zinc-400">{p.payer_note || '—'}</td>
                    <td className="px-4 py-3 font-medium text-[#FFD34D]">
                      ₹{Math.round((p.amount || 0) / 100)}
                      {received !== null && received !== Math.round((p.amount || 0) / 100) && (
                        <div className="text-[11px] text-amber-300">Recd ₹{received}</div>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <Badge
                        variant={
                          p.status === 'paid' || p.status === 'captured'
                            ? 'live'
                            : p.status === 'rejected' || p.status === 'failed'
                              ? 'orange'
                              : 'yellow'
                        }
                      >
                        {p.status}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-muted">
                      {p.confirmed_by && <div className="text-zinc-300">{p.confirmed_by}</div>}
                      {p.reject_reason && (
                        <div className="text-red-300">Reason: {p.reject_reason}</div>
                      )}
                      <div>
                        {p.confirmed_at || p.verified_at
                          ? new Date((p.confirmed_at || p.verified_at)!).toLocaleString('en-IN', {
                              timeZone: 'Asia/Kolkata',
                            })
                          : new Date(p.submitted_at || p.created_at).toLocaleString('en-IN', {
                              timeZone: 'Asia/Kolkata',
                            })}
                      </div>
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

function rawAmountOrZero(raw: string): number {
  if (raw.trim() === '') return -1;
  return Number(raw);
}
