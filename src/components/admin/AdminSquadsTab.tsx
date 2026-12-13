import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  Download,
  KeyRound,
  Mail,
  MessageCircle,
  Phone,
  RefreshCw,
  Save,
  Search,
  Square,
  Users,
} from 'lucide-react';
import type { AdminPlayer, AdminSquad, SquadStatus } from '../../types/admin';
import { downloadCsv, formatCsvPhoneCell } from '../../lib/csv';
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

function toWhatsAppUrl(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.length === 10) return `https://wa.me/91${digits}`;
  return `https://wa.me/${digits}`;
}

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
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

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
          (p) =>
            (p.player_name ?? '').toLowerCase().includes(q) ||
            (p.player_phone ?? '').toLowerCase().includes(q) ||
            (p.player_email ?? '').toLowerCase().includes(q)
        )
      );
    });
  }, [squads, statusFilter, search, playersBySquad]);

  const handleCopy = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2000);
    } catch {
      // Ignore clipboard error
    }
  };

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
        formatCsvPhoneCell(s.captain_phone),
        formatCsvPhoneCell(s.captain_whatsapp),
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
      [
        'Squad Code',
        'Squad Name',
        'Squad Status',
        'Role',
        'Player Name',
        'Mobile',
        'Email',
        'Contact Checked',
      ],
      players.map((p) => {
        const sq = squadMap.get(p.squad_id);
        return [
          sq?.squad_code ?? '',
          sq?.squad_name ?? '',
          sq?.status ?? '',
          p.role,
          p.player_name ?? '',
          formatCsvPhoneCell(p.player_phone),
          p.player_email ?? '',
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
                placeholder="Search squad, code, captain, phone, or player…"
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
            const uncheckedCount = sqPlayers.filter((p) => !p.verified).length;
            const allChecked = sqPlayers.length > 0 && uncheckedCount === 0;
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
                      <Badge variant={allChecked ? 'live' : 'neutral'}>
                        {allChecked
                          ? 'Contacts checked'
                          : `${sqPlayers.length - uncheckedCount}/${sqPlayers.length} checked`}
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
                      {sqPlayers.map((p) => {
                        const phone = p.player_phone ?? '';
                        const email = p.player_email ?? '';
                        const phoneCopyKey = `${p.id}-phone`;
                        const emailCopyKey = `${p.id}-email`;

                        return (
                          <div
                            key={p.id}
                            className="grid items-center gap-3 rounded-xl border border-white/[0.07] bg-white/[0.02] p-3.5 sm:grid-cols-12"
                          >
                            {/* Player Name & Role */}
                            <div className="sm:col-span-3">
                              <span
                                className={
                                  p.role === 'substitute'
                                    ? 'text-[10px] font-medium tracking-[0.08em] text-[#FFE600] uppercase'
                                    : 'text-[10px] font-medium tracking-[0.08em] text-muted uppercase'
                                }
                              >
                                {p.role}
                              </span>
                              <div className="mt-0.5 text-sm font-medium text-white">
                                {p.player_name || '—'}
                              </div>
                            </div>

                            {/* Mobile + Copy + WhatsApp */}
                            <div className="flex flex-wrap items-center gap-2 sm:col-span-3">
                              {phone ? (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => void handleCopy(phoneCopyKey, phone)}
                                    title="Copy mobile number"
                                    className="inline-flex items-center gap-1.5 rounded-md border border-white/10 bg-white/[0.03] px-2.5 py-1.5 font-mono text-xs text-zinc-200 transition-colors hover:border-white/25 hover:text-white"
                                  >
                                    <Phone className="h-3 w-3 text-muted" />
                                    {phone}
                                    {copiedKey === phoneCopyKey ? (
                                      <Check className="h-3 w-3 text-emerald-300" />
                                    ) : (
                                      <Copy className="h-3 w-3 text-muted" />
                                    )}
                                  </button>
                                  <a
                                    href={toWhatsAppUrl(phone)}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    title={`Message ${p.player_name || 'player'} on WhatsApp`}
                                    className="inline-flex items-center gap-1 rounded-md border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-1.5 text-[11px] font-medium text-emerald-300 transition-colors hover:bg-emerald-500/20"
                                  >
                                    <MessageCircle className="h-3 w-3" />
                                    WhatsApp
                                  </a>
                                </>
                              ) : (
                                <span className="text-xs text-muted">No mobile</span>
                              )}
                            </div>

                            {/* Email + Copy */}
                            <div className="sm:col-span-4">
                              {email ? (
                                <button
                                  type="button"
                                  onClick={() => void handleCopy(emailCopyKey, email)}
                                  title="Copy email address"
                                  className="inline-flex max-w-full items-center gap-1.5 rounded-md border border-white/10 bg-white/[0.03] px-2.5 py-1.5 text-xs text-zinc-200 transition-colors hover:border-white/25 hover:text-white"
                                >
                                  <Mail className="h-3 w-3 shrink-0 text-muted" />
                                  <span className="truncate">{email}</span>
                                  {copiedKey === emailCopyKey ? (
                                    <Check className="h-3 w-3 shrink-0 text-emerald-300" />
                                  ) : (
                                    <Copy className="h-3 w-3 shrink-0 text-muted" />
                                  )}
                                </button>
                              ) : (
                                <span className="text-xs text-muted">No email</span>
                              )}
                            </div>

                            {/* Optional "Contact checked" tick */}
                            <div className="flex sm:col-span-2 sm:justify-end">
                              <button
                                type="button"
                                disabled={verifyingPlayerId === p.id}
                                onClick={() => handlePlayerVerify(p.id, !p.verified)}
                                aria-pressed={p.verified}
                                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition-colors disabled:opacity-40 ${
                                  p.verified
                                    ? 'border-emerald-500/30 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
                                    : 'border-white/10 bg-white/[0.03] text-zinc-300 hover:border-white/25 hover:text-white'
                                }`}
                              >
                                {p.verified ? (
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                ) : (
                                  <Square className="h-3.5 w-3.5" />
                                )}
                                Contact checked
                              </button>
                            </div>
                          </div>
                        );
                      })}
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
