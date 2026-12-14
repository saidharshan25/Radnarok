import { useState } from 'react';
import { Bell, Edit3, Plus, Trash2 } from 'lucide-react';
import type { AdminAnnouncement } from '../../types/admin';
import { Badge, Card, NeonButton } from '../ui';

interface AdminAnnouncementsTabProps {
  announcements: AdminAnnouncement[];
  onCreate: (payload: Omit<AdminAnnouncement, 'id' | 'created_at'>) => Promise<void>;
  onUpdate: (id: string, patch: Partial<AdminAnnouncement>) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

export function AdminAnnouncementsTab({
  announcements,
  onCreate,
  onUpdate,
  onDelete,
}: AdminAnnouncementsTabProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [tag, setTag] = useState<AdminAnnouncement['tag']>('INFO');
  const [pinned, setPinned] = useState(false);
  const [saving, setSaving] = useState(false);

  const resetForm = () => {
    setEditingId(null);
    setTitle('');
    setBody('');
    setTag('INFO');
    setPinned(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (editingId) {
        await onUpdate(editingId, { title: title.trim(), body: body.trim(), tag, pinned });
      } else {
        await onCreate({ title: title.trim(), body: body.trim(), tag, pinned });
      }
      resetForm();
    } finally {
      setSaving(false);
    }
  };

  const startEdit = (item: AdminAnnouncement) => {
    setEditingId(item.id);
    setTitle(item.title);
    setBody(item.body);
    setTag(item.tag);
    setPinned(item.pinned);
  };

  return (
    <div className="space-y-6">
      <Card>
        <h3 className="font-heading flex items-center gap-2 text-lg font-semibold tracking-tight text-white">
          <Plus className="h-4 w-4 text-muted" />
          {editingId ? 'Edit announcement' : 'Publish announcement'}
        </h3>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <input
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Announcement headline…"
                className="input-field"
              />
            </div>
            <div>
              <select
                value={tag}
                onChange={(e) => setTag(e.target.value as AdminAnnouncement['tag'])}
                className="input-field text-xs"
              >
                <option value="INFO">INFO</option>
                <option value="URGENT">URGENT</option>
                <option value="MATCH">MATCH</option>
                <option value="RESULT">RESULT</option>
              </select>
            </div>
          </div>

          <textarea
            required
            rows={3}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Write the live arena update…"
            className="input-field"
          />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-zinc-400">
              <input
                type="checkbox"
                checked={pinned}
                onChange={(e) => setPinned(e.target.checked)}
                className="h-4 w-4 accent-[#FFBA00]"
              />
              Pin to top of live arena feed
            </label>

            <div className="flex gap-2">
              {editingId && (
                <NeonButton type="button" onClick={resetForm} variant="secondary" size="sm">
                  Cancel
                </NeonButton>
              )}
              <NeonButton type="submit" disabled={saving} variant="primary" size="sm">
                {saving ? 'Saving…' : editingId ? 'Update' : 'Publish'}
              </NeonButton>
            </div>
          </div>
        </form>
      </Card>

      <div className="space-y-3">
        <div className="flex items-center gap-2 text-[11px] font-medium tracking-[0.1em] text-zinc-300 uppercase">
          <Bell className="h-4 w-4 text-muted" />
          Live feed ({announcements.length})
        </div>

        {announcements.length === 0 && (
          <Card className="py-10 text-center text-sm text-muted">
            Nothing here yet.
          </Card>
        )}

        {announcements.map((item) => (
          <Card key={item.id} className="flex flex-col justify-between gap-4 p-4 sm:flex-row sm:items-start">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant={item.tag === 'URGENT' ? 'orange' : 'yellow'}>{item.tag}</Badge>
                {item.pinned && <Badge variant="live">Pinned</Badge>}
                <span className="text-[11px] text-muted">
                  {new Date(item.created_at).toLocaleString('en-IN', {
                    timeZone: 'Asia/Kolkata',
                  })}
                </span>
              </div>
              <div className="font-heading mt-2 text-lg font-semibold text-white">
                {item.title}
              </div>
              <p className="mt-1 text-sm leading-relaxed text-zinc-400">{item.body}</p>
            </div>

            <div className="flex shrink-0 gap-2">
              <button
                type="button"
                onClick={() => startEdit(item)}
                aria-label="Edit announcement"
                className="rounded-lg border border-white/10 bg-white/[0.03] p-2 text-zinc-300 transition-colors hover:border-white/20 hover:text-white"
              >
                <Edit3 className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => onDelete(item.id)}
                aria-label="Delete announcement"
                className="rounded-lg border border-red-500/25 bg-red-500/10 p-2 text-red-300 transition-colors hover:bg-red-500/20"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}
