import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  Download,
  ExternalLink,
  KeyRound,
  RefreshCw,
  Save,
  Search,
  Users,
  XCircle,
} from 'lucide-react';
import type { AdminPlayer, AdminSquad, SquadStatus } from '../../types/admin';
import { downloadCsv } from '../../lib/csv';
import { Badge, Card } from '../ui';

interface AdminSquadsTabProps {
  squads: AdminSquad[];
  players: AdminPlayer[];
  onUpdateSquad: (
    squadId: string,
    patch: Partial<Pick<AdminSquad, 'status' | 'admin_notes'>>
  ) => Promise<void>;
  onVerifyPlayer: (playerId: string, verified: boolean) => Promise<void>;
  onRetryCaptainLogin: (squadId: string) => Promise<void>;
  onBackfillCaptainLogins: () => Promise<{
    processed: number;
    succeeded: number;
    failed: number;
  }>;
}

const STATUS_BADGE: Record<SquadStatus, 'live' | 'yellow' | 'orange' | 'neutral'> = {
  confirmed: 'live',
  pending_payment: 'yellow',
  disqualified: 'orange',
  cancelled: 'neutral',
};

export function AdminSquadsTab({
  squads,
  players,
  onUpdateSquad,
  onVerifyPlayer,
  onRetryCaptainLogin,
  onBackfillCaptainLogins,
}: AdminSquadsTabProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | SquadStatus>('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [notesDraft, setNotesDraft] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [verifyingPlayerId, setVerifyingPlayerId] = useState<string | null>(null);
  const [retryingLoginId, setRetryingLoginId] = useState<string | null>(null);
  const [backfilling, setBackfilling] = useState(false);
  const [backfillSummary, setBackfillSummary] = useState<string | null>(null);

  const playersBySquad = useMemo(() => {
    const map = new Map<string, AdminPlayer[]>();
    for (const p of players) {
      if (!map.has(p.squad_id)) map.set(p.squad_id, []);
      map.get(p.squad_id)!.push(p);
    }
    return map;
  }, [players]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return squads.filter((sq) => {
      if (statusFilter !== 'all' && sq.status !== statusFilter) return false;
      if (!q) return true;
      const sqPlayers = playersBySquad.get(sq.id) ?? [];
      return (
        sq.squad_name.toLowerCase().includes(q) ||
        sq.squad_code.toLowerCase().includes(q) ||
        sq.captain_name.toLowerCase().includes(q) ||
        sq.captain_phone.toLowerCase().includes(q) ||
        sq.captain_email.toLowerCase().includes(q) ||
        sqPlayers.some(
          (p) => p.ign.toLowerCase().includes(q) || p.ff_uid.toLowerCase().includes(q)
        )
      );
    });
  }, [squads, statusFilter, search, playersBySquad]);

  const handleStatusChange = async (squadId: string, status: SquadStatus) => {
    setSavingId(squadId);
    try {
      await onUpdateSquad(squadId, { status });
    } finally {
      setSavingId(null);
    }
  };

  const handleSaveNotes = async (sq: AdminSquad) => {
    setSavingId(sq.id);
    try {
      const value = notesDraft[sq.id] ?? sq.admin_notes ?? '';
      await onUpdateSquad(sq.id, { admin_notes: value });
    } finally {
      setSavingId(null);
    }
  };

  const handlePlayerVerify = async (playerId: string, verified: boolean) => {
    setVerifyingPlayerId(playerId);
    try {
      await onVerifyPlayer(playerId, verified);
    } finally {
      setVerifyingPlayerId(null);
    }
  };

  const missingCaptainLoginCount = useMemo(
    () =>
      squads.filter(
        (s) => s.status === 'confirmed' && !s.is_test && !s.captain_auth_user_id
      ).length,
    [squads]
  );

  const handleRetryCaptain = async (squadId: string) => {
    setRetryingLoginId(squadId);
    try {
      await onRetryCaptainLogin(squadId);
    } finally {
      setRetryingLoginId(null);
    }
  };

  const handleBackfillAll = async () => {
    setBackfilling(true);
    setBackfillSummary(null);
    try {
      const res = await onBackfillCaptainLogins();
      setBackfillSummary(
        `Processed ${res.processed} confirmed non-test squad(s): ${res.succeeded} provisioned, ${res.failed} failed.`
      );
    } finally {
      setBackfilling(false);
    }
  };

  const exportSquadsCsv = () => {
    downloadCsv(
      'ragnarok-squads.csv',
      [
        'Squad Code',
        'Squad Name',
        'Status',
        'Captain Name',
        'Phone',
        'WhatsApp',
        'Email',
        'Admin Notes',
        'Created At',
      ],
      filtered.map((s) => [
        s.squad_code,
        s.squad_name,
        s.status,
        s.captain_name,
        s.captain_phone,
        s.captain_whatsapp,
        s.captain_email,
        s.admin_notes ?? '',
        s.created_at,
      ])
    );
  };

  const exportPlayersCsv = () => {
    const squadMap = new Map(squads.map((s) => [s.id, s]));
    downloadCsv(
      'ragnarok-players.csv',
      ['Squad Code', 'Squad Name', 'Squad Status', 'Role', 'IGN', 'Free Fire UID', 'Verified'],
      players.map((p) => {
        const sq = squadMap.get(p.squad_id);
        return [
          sq?.squad_code ?? '',
          sq?.squad_name ?? '',
          sq?.status ?? '',
          p.role,
          p.ign,
          p.ff_uid,
          p.verified ? 'yes' : 'no',
        ];
      })
    );
  };

  return (
    <div className="space-y-5">
      {/* Controls */}
      <Card className="p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-1 flex-col gap-3 sm:flex-row">
            <div className="flex flex-1 items-center rounded-xl border border-white/10 bg-white/[0.03] px-3">
              <Search className="h-4 w-4 text-muted" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search squad, code, captain, phone, IGN, or UID…"
                className="w-full bg-transparent px-2.5 py-2.5 text-sm text-white placeholder:text-muted focus:outline-none"
              />
            </div>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | SquadStatus)}
              className="rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5 text-xs font-medium text-white focus:border-[#FF5A1F]/70 focus:outline-none"
            >
              <option value="all">All statuses ({squads.length})</option>
              <option value="confirmed">Confirmed</option>
              <option value="pending_payment">Pending payment</option>
              <option value="disqualified">Disqualified</option>
              <option value="cancelled">Cancelled</option>
            </select>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={backfilling}
              onClick={handleBackfillAll}
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/25 bg-emerald-500/10 px-3.5 py-2 text-[11px] font-medium tracking-[0.04em] text-emerald-300 transition-colors hover:bg-emerald-500/20 disabled:opacity-50"
            >
              <KeyRound className={`h-3.5 w-3.5 ${backfilling ? 'animate-spin' : ''}`} />
              {backfilling
                ? 'Creating captain logins…'
                : `Create captain logins (${missingCaptainLoginCount})`}
            </button>
            <button
              type="button"
              onClick={exportSquadsCsv}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.03] px-3.5 py-2 text-[11px] font-medium tracking-[0.04em] text-zinc-300 transition-colors hover:border-white/20 hover:text-white"
            >
              <Download className="h-3.5 w-3.5" />
              Squads CSV
            </button>
            <button
              type="button"
              onClick={exportPlayersCsv}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.03] px-3.5 py-2 text-[11px] font-medium tracking-[0.04em] text-zinc-300 transition-colors hover:border-white/20 hover:text-white"
            >
              <Download className="h-3.5 w-3.5" />
              Players CSV
            </button>
          </div>
        </div>
        {backfillSummary && (
          <div className="mt-3 rounded-lg border border-emerald-500/25 bg-emerald-500/10 px-3.5 py-2 text-xs text-emerald-200">
            {backfillSummary}
          </div>
        )}
      </Card>

      {/* Squad Rows */}
      <div className="space-y-3">
        {filtered.length === 0 ? (
          <Card className="py-10 text-center text-sm text-muted">
            {squads.length === 0 ? 'Nothing here yet.' : 'No squads match your filter.'}
          </Card>
        ) : (
          filtered.map((sq) => {
            const sqPlayers = playersBySquad.get(sq.id) ?? [];
            const pendingVerifyCount = sqPlayers.filter((p) => !p.verified).length;
            const allVerified = sqPlayers.length > 0 && pendingVerifyCount === 0;
            const isExpanded = expandedId === sq.id;
            const currentNotes = notesDraft[sq.id] ?? sq.admin_notes ?? '';

            return (
              <Card key={sq.id} className="p-4 sm:p-5">
                <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                  <div>
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="font-mono text-xs font-medium text-zinc-400">
                        {sq.squad_code}
                      </span>
                      <span className="font-heading text-xl font-semibold tracking-tight text-white">
                        {sq.squad_name}
                      </span>
                      <Badge variant={STATUS_BADGE[sq.status]}>{sq.status}</Badge>
                      <Badge variant={allVerified ? 'live' : 'yellow'}>
                        {allVerified
                          ? 'All players verified'
                          : `${pendingVerifyCount} pending`}
                      </Badge>
                      {sq.status === 'confirmed' && !sq.is_test && !sq.captain_auth_user_id && (
                        <button
                          type="button"
                          disabled={retryingLoginId === sq.id}
                          onClick={() => handleRetryCaptain(sq.id)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/25 bg-red-500/10 px-2.5 py-1 text-[11px] font-medium text-red-200 transition-colors hover:bg-red-500/20 disabled:opacity-50"
                        >
                          {retryingLoginId === sq.id ? (
                            <RefreshCw className="h-3 w-3 animate-spin" />
                          ) : (
                            <AlertTriangle className="h-3 w-3 text-[#FFE600]" />
                          )}
                          Captain login not set up — retry
                        </button>
                      )}
                    </div>
                    <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
                      <span>Captain: {sq.captain_name}</span>
                      <span>Phone: {sq.captain_phone}</span>
                      <span>WhatsApp: {sq.captain_whatsapp}</span>
                      <span>Email: {sq.captain_email}</span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    <select
                      aria-label={`Status for ${sq.squad_name}`}
                      disabled={savingId === sq.id}
                      value={sq.status}
                      onChange={(e) => handleStatusChange(sq.id, e.target.value as SquadStatus)}
                      className="rounded-lg border border-white/10 bg-white/[0.04] px-3 py-2 text-xs font-medium text-white focus:border-[#FF5A1F]/70 focus:outline-none"
                    >
                      <option value="pending_payment">pending_payment</option>
                      <option value="confirmed">confirmed</option>
                      <option value="disqualified">disqualified</option>
                      <option value="cancelled">cancelled</option>
                    </select>

                    <button
                      type="button"
                      onClick={() => setExpandedId(isExpanded ? null : sq.id)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2 text-xs font-medium text-zinc-300 transition-colors hover:border-white/20 hover:text-white"
                    >
                      <Users className="h-3.5 w-3.5 text-muted" />
                      Players ({sqPlayers.length})
                      <ChevronDown
                        className={`h-3.5 w-3.5 transition-transform ${
                          isExpanded ? 'rotate-180' : ''
                        }`}
                      />
                    </button>
                  </div>
                </div>

                {isExpanded && (
                  <div className="mt-4 space-y-4 border-t border-white/[0.07] pt-4">
                    <div className="space-y-3">
                      {sqPlayers.map((p) => (
                        <div
                          key={p.id}
                          className="grid items-center gap-4 rounded-xl border border-white/[0.07] bg-white/[0.02] p-3.5 sm:grid-cols-12"
                        >
                          {/* Player IGN & UID */}
                          <div className="sm:col-span-4">
                            <div className="flex items-center gap-2">
                              <span
                                className={
                                  p.role === 'substitute'
                                    ? 'text-[10px] font-medium tracking-[0.08em] text-zinc-300 uppercase'
                                    : 'text-[10px] font-medium tracking-[0.08em] text-muted uppercase'
                                }
                              >
                                {p.role}
                              </span>
                              <Badge variant={p.verified ? 'live' : 'neutral'}>
                                {p.verified ? 'Verified' : 'Pending'}
                              </Badge>
                            </div>
                            <div className="mt-1 text-sm font-medium text-white">{p.ign}</div>
                            <div className="font-mono text-xs text-muted">UID: {p.ff_uid}</div>
                          </div>

                          {/* Screenshot Proof */}
                          <div className="sm:col-span-4">
                            {p.proof_signed_url ? (
                              <a
                                href={p.proof_signed_url}
                                target="_blank"
                                rel="noreferrer"
                                className="group inline-flex items-center gap-2.5"
                              >
                                <img
                                  src={p.proof_signed_url}
                                  alt={`${p.ign} profile screenshot`}
                                  loading="lazy"
                                  className="h-16 w-28 rounded-md border border-white/10 object-cover transition group-hover:border-white/30"
                                />
                                <span className="inline-flex items-center gap-1 text-xs font-medium text-zinc-300 group-hover:text-white">
                                  View
                                  <ExternalLink className="h-3 w-3" />
                                </span>
                              </a>
                            ) : (
                              <span className="text-xs text-muted">
                                {p.proof_url ? 'Signed URL unavailable' : 'No screenshot uploaded'}
                              </span>
                            )}
                          </div>

                          {/* Verify / Reject Buttons */}
                          <div className="flex flex-wrap gap-2 sm:col-span-4 sm:justify-end">
                            <button
                              type="button"
                              disabled={verifyingPlayerId === p.id || p.verified}
                              onClick={() => handlePlayerVerify(p.id, true)}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/25 bg-emerald-500/10 px-3 py-2 text-xs font-medium text-emerald-300 transition-colors hover:bg-emerald-500/20 disabled:opacity-40"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Verify
                            </button>
                            <button
                              type="button"
                              disabled={verifyingPlayerId === p.id || !p.verified}
                              onClick={() => handlePlayerVerify(p.id, false)}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/25 bg-red-500/10 px-3 py-2 text-xs font-medium text-red-300 transition-colors hover:bg-red-500/20 disabled:opacity-40"
                            >
                              <XCircle className="h-3.5 w-3.5" />
                              Reject
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="flex flex-col gap-2 sm:flex-row">
                      <input
                        value={currentNotes}
                        onChange={(e) =>
                          setNotesDraft((prev) => ({ ...prev, [sq.id]: e.target.value }))
                        }
                        placeholder="Add organizer notes (e.g. POV verified, slot warning)…"
                        className="input-field flex-1 text-xs"
                      />
                      <button
                        type="button"
                        disabled={savingId === sq.id}
                        onClick={() => handleSaveNotes(sq)}
                        className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#FF5A1F] px-4 py-2 text-xs font-semibold text-[#08090C] transition-colors hover:bg-[#ff7040] disabled:opacity-50"
                      >
                        <Save className="h-3.5 w-3.5" />
                        Save notes
                      </button>
                    </div>
                  </div>
                )}
              </Card>
            );
          })
        )}
      </div>
    </div>
  );
}
