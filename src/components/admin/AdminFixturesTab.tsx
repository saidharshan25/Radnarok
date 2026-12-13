import { useState } from 'react';
import { GitBranch, Plus, Save, Trash2 } from 'lucide-react';
import type { AdminMatch, AdminSquad } from '../../types/admin';
import { Badge, Card, NeonButton } from '../ui';

interface AdminFixturesTabProps {
  matches: AdminMatch[];
  squads: AdminSquad[];
  onCreateMatch: (payload: Omit<AdminMatch, 'id'>) => Promise<void>;
  onUpdateMatch: (id: string, patch: Partial<AdminMatch>) => Promise<void>;
  onDeleteMatch: (id: string) => Promise<void>;
}

const ROUNDS = ['ROUND OF 32', 'ROUND OF 16', 'QUARTERFINALS', 'SEMIFINALS', 'GRAND FINAL'];

export function AdminFixturesTab({
  matches,
  squads,
  onCreateMatch,
  onUpdateMatch,
  onDeleteMatch,
}: AdminFixturesTabProps) {
  const confirmedSquads = squads.filter((s) => s.status === 'confirmed');

  const [round, setRound] = useState('QUARTERFINALS');
  const [matchOrder, setMatchOrder] = useState(1);
  const [squadA, setSquadA] = useState('');
  const [squadB, setSquadB] = useState('');
  const [scheduledAt, setScheduledAt] = useState('');
  const [roomId, setRoomId] = useState('');
  const [roomPassword, setRoomPassword] = useState('');
  const [creating, setCreating] = useState(false);

  const [drafts, setDrafts] = useState<Record<string, Partial<AdminMatch>>>({});
  const [savingId, setSavingId] = useState<string | null>(null);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      await onCreateMatch({
        round,
        match_order: matchOrder,
        status: 'scheduled',
        squad_a: squadA || null,
        squad_b: squadB || null,
        winner: null,
        squad_a_kills: 0,
        squad_b_kills: 0,
        scheduled_at: scheduledAt ? new Date(scheduledAt).toISOString() : null,
        room_id: roomId.trim() || null,
        room_password: roomPassword.trim() || null,
        stream_url: null,
      });
      setMatchOrder((n) => n + 1);
      setSquadA('');
      setSquadB('');
      setRoomId('');
      setRoomPassword('');
    } finally {
      setCreating(false);
    }
  };

  const setField = (id: string, patch: Partial<AdminMatch>) => {
    setDrafts((prev) => ({ ...prev, [id]: { ...prev[id], ...patch } }));
  };

  const handleSaveMatch = async (match: AdminMatch) => {
    const patch = drafts[match.id];
    if (!patch) return;
    setSavingId(match.id);
    try {
      await onUpdateMatch(match.id, patch);
      setDrafts((prev) => {
        const next = { ...prev };
        delete next[match.id];
        return next;
      });
    } finally {
      setSavingId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Create Fixture Form */}
      <Card>
        <h3 className="font-heading flex items-center gap-2 text-lg font-semibold tracking-tight text-white">
          <Plus className="h-4 w-4 text-muted" />
          Create new fixture
        </h3>

        <form onSubmit={handleCreate} className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="mb-1 block text-[10px] font-medium tracking-[0.08em] text-muted uppercase">
              ROUND
            </label>
            <select
              value={round}
              onChange={(e) => setRound(e.target.value)}
              className="input-field text-xs"
            >
              {ROUNDS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-[10px] font-medium tracking-[0.08em] text-muted uppercase">
              MATCH #
            </label>
            <input
              type="number"
              min={1}
              value={matchOrder}
              onChange={(e) => setMatchOrder(Number(e.target.value) || 1)}
              className="input-field text-xs"
            />
          </div>

          <div>
            <label className="mb-1 block text-[10px] font-medium tracking-[0.08em] text-muted uppercase">
              SQUAD A (CONFIRMED)
            </label>
            <select
              value={squadA}
              onChange={(e) => setSquadA(e.target.value)}
              className="input-field text-xs"
            >
              <option value="">-- TBD --</option>
              {confirmedSquads.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.squad_name} ({s.squad_code})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-[10px] font-medium tracking-[0.08em] text-muted uppercase">
              SQUAD B (CONFIRMED)
            </label>
            <select
              value={squadB}
              onChange={(e) => setSquadB(e.target.value)}
              className="input-field text-xs"
            >
              <option value="">-- TBD --</option>
              {confirmedSquads.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.squad_name} ({s.squad_code})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-[10px] font-medium tracking-[0.08em] text-muted uppercase">
              SCHEDULED TIME
            </label>
            <input
              type="datetime-local"
              value={scheduledAt}
              onChange={(e) => setScheduledAt(e.target.value)}
              className="input-field text-xs"
            />
          </div>

          <div>
            <label className="mb-1 block text-[10px] font-medium tracking-[0.08em] text-muted uppercase">
              ROOM ID
            </label>
            <input
              value={roomId}
              onChange={(e) => setRoomId(e.target.value)}
              placeholder="Optional Room ID"
              className="input-field text-xs"
            />
          </div>

          <div>
            <label className="mb-1 block text-[10px] font-medium tracking-[0.08em] text-muted uppercase">
              ROOM PASSWORD
            </label>
            <input
              value={roomPassword}
              onChange={(e) => setRoomPassword(e.target.value)}
              placeholder="Optional Password"
              className="input-field text-xs"
            />
          </div>

          <div className="flex items-end">
            <NeonButton
              type="submit"
              disabled={creating}
              variant="primary"
              size="sm"
              className="w-full"
            >
              {creating ? 'Creating…' : 'Add fixture'}
            </NeonButton>
          </div>
        </form>
      </Card>

      {/* Existing Matches */}
      <div className="space-y-4">
        <div className="flex items-center gap-2 text-[11px] font-medium tracking-[0.1em] text-zinc-300 uppercase">
          <GitBranch className="h-4 w-4 text-muted" />
          Fixtures &amp; results ({matches.length})
        </div>

        {matches.length === 0 && (
          <Card className="py-10 text-center text-sm text-muted">
            Nothing here yet.
          </Card>
        )}

        {matches.map((m) => {
          const merged = { ...m, ...drafts[m.id] };
          const hasDirty = Boolean(drafts[m.id]);

          return (
            <Card key={m.id} className="space-y-4 p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.07] pb-3">
                <div className="flex items-center gap-2.5">
                  <span className="font-heading text-xl font-semibold tracking-tight text-white">
                    {merged.round} · MATCH #{merged.match_order}
                  </span>
                  <Badge
                    variant={
                      merged.status === 'live'
                        ? 'live'
                        : merged.status === 'completed'
                          ? 'yellow'
                          : 'neutral'
                    }
                  >
                    {merged.status}
                  </Badge>
                </div>

                <div className="flex items-center gap-2">
                  {hasDirty && (
                    <button
                      type="button"
                      disabled={savingId === m.id}
                      onClick={() => handleSaveMatch(m)}
                      className="inline-flex items-center gap-1.5 rounded-md bg-[#FFE600] px-3.5 py-1.5 text-xs font-semibold text-[#08090C] transition hover:brightness-105"
                    >
                      <Save className="h-3.5 w-3.5" />
                      {savingId === m.id ? 'Saving…' : 'Save changes'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onDeleteMatch(m.id)}
                    aria-label="Delete fixture"
                    className="rounded-lg border border-red-500/25 bg-red-500/10 p-2 text-red-300 transition-colors hover:bg-red-500/20"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <label className="mb-1 block text-[10px] font-medium tracking-[0.08em] text-muted uppercase">SQUAD A</label>
                  <select
                    value={merged.squad_a ?? ''}
                    onChange={(e) => setField(m.id, { squad_a: e.target.value || null })}
                    className="input-field text-xs"
                  >
                    <option value="">-- TBD --</option>
                    {confirmedSquads.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.squad_name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-[10px] font-medium tracking-[0.08em] text-muted uppercase">SQUAD B</label>
                  <select
                    value={merged.squad_b ?? ''}
                    onChange={(e) => setField(m.id, { squad_b: e.target.value || null })}
                    className="input-field text-xs"
                  >
                    <option value="">-- TBD --</option>
                    {confirmedSquads.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.squad_name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-[10px] font-medium tracking-[0.08em] text-muted uppercase">STATUS</label>
                  <select
                    value={merged.status}
                    onChange={(e) =>
                      setField(m.id, { status: e.target.value as AdminMatch['status'] })
                    }
                    className="input-field text-xs"
                  >
                    <option value="scheduled">scheduled</option>
                    <option value="live">live</option>
                    <option value="completed">completed</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-[10px] font-medium tracking-[0.08em] text-muted uppercase">WINNER</label>
                  <select
                    value={merged.winner ?? ''}
                    onChange={(e) =>
                      setField(m.id, {
                        winner: e.target.value || null,
                        status: e.target.value ? 'completed' : merged.status,
                      })
                    }
                    className="input-field text-xs text-[#FFE600]"
                  >
                    <option value="">-- Pending Result --</option>
                    {confirmedSquads
                      .filter((s) => s.id === merged.squad_a || s.id === merged.squad_b)
                      .map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.squad_name}
                        </option>
                      ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-[10px] font-medium tracking-[0.08em] text-muted uppercase">
                    SQUAD A KILLS
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={merged.squad_a_kills}
                    onChange={(e) =>
                      setField(m.id, { squad_a_kills: Number(e.target.value) || 0 })
                    }
                    className="input-field text-xs"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-[10px] font-medium tracking-[0.08em] text-muted uppercase">
                    SQUAD B KILLS
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={merged.squad_b_kills}
                    onChange={(e) =>
                      setField(m.id, { squad_b_kills: Number(e.target.value) || 0 })
                    }
                    className="input-field text-xs"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-[10px] font-medium tracking-[0.08em] text-muted uppercase">ROOM ID</label>
                  <input
                    value={merged.room_id ?? ''}
                    onChange={(e) => setField(m.id, { room_id: e.target.value || null })}
                    className="input-field font-mono text-xs text-[#FFE600]"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-[10px] font-medium tracking-[0.08em] text-muted uppercase">
                    ROOM PASSWORD
                  </label>
                  <input
                    value={merged.room_password ?? ''}
                    onChange={(e) => setField(m.id, { room_password: e.target.value || null })}
                    className="input-field font-mono text-xs"
                  />
                </div>
              </div>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
