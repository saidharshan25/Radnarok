import test from 'node:test';
import assert from 'node:assert/strict';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createApp } from '../app.js';

const ADMIN_AUTH = { Authorization: 'Bearer admin-jwt', 'Content-Type': 'application/json' };

function createEventSettingsMock(
  settings: Record<string, unknown>,
  opts?: { missingNewColumns?: boolean }
) {
  const state = { settings };

  const mock = {
    settings,
    auth: {
      async getUser() {
        return {
          data: { user: { id: 'admin-1', app_metadata: { role: 'admin' } } },
          error: null,
        };
      },
    },
    from(table: string) {
      let op: 'select' | 'update' = 'select';
      let payload: Record<string, unknown> = {};
      let selected = '';
      const filters: Array<(row: Record<string, unknown>) => boolean> = [];

      const exec = (): { data: unknown; error: unknown; count?: number | null } => {
        if (table === 'settings') {
          const wantsNewColumns = selected.includes('tournament_start_at');
          const writesNewColumns =
            op === 'update' &&
            ('tournament_start_at' in payload ||
              'registration_deadline' in payload ||
              'match_timings' in payload);

          if (opts?.missingNewColumns && (wantsNewColumns || writesNewColumns)) {
            return {
              data: null,
              error: {
                code: 'PGRST204',
                message:
                  "Could not find the 'tournament_start_at' column of 'settings' in the schema cache",
              },
            };
          }

          if (op === 'update') Object.assign(state.settings, payload);
          return { data: state.settings, error: null };
        }

        if (table === 'squads') {
          const rows = [
            { id: 'sq-1', status: 'confirmed' },
            { id: 'sq-2', status: 'pending_payment' },
          ].filter((row) => filters.every((filter) => filter(row)));
          return { data: rows, error: null, count: rows.length };
        }

        return { data: [], error: null, count: 0 };
      };

      const builder = {
        select(columns?: string) {
          selected = columns ?? '';
          return builder;
        },
        update(patch: Record<string, unknown>) {
          op = 'update';
          payload = patch;
          return builder;
        },
        insert() {
          return builder;
        },
        delete() {
          return builder;
        },
        eq(column: string, value: unknown) {
          filters.push((row) => row[column] === value);
          return builder;
        },
        single() {
          const result = exec();
          return Promise.resolve({
            data: Array.isArray(result.data) ? result.data[0] ?? null : result.data,
            error: result.error,
          });
        },
        maybeSingle() {
          const result = exec();
          return Promise.resolve({
            data: Array.isArray(result.data) ? result.data[0] ?? null : result.data,
            error: result.error,
          });
        },
        then<T>(fn: (value: { data: unknown; error: unknown; count?: number | null }) => T) {
          return Promise.resolve(exec()).then(fn);
        },
      };

      return builder;
    },
  };

  return mock;
}

async function withServer(
  mock: ReturnType<typeof createEventSettingsMock>,
  run: (base: string) => Promise<void>
) {
  const app = createApp({ supabaseClient: mock as unknown as SupabaseClient });
  const server = app.listen(0);
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');

  try {
    await run(`http://127.0.0.1:${addr.port}`);
  } finally {
    server.close();
  }
}

test('SEC-13: availability exposes admin-configured date, timings and capacity', async () => {
  const mock = createEventSettingsMock({
    id: 1,
    registration_open: true,
    max_squads: 48,
    registration_deadline: '2026-12-20T18:30:00+05:30',
    tournament_start_at: '2026-12-21T18:00:00+05:30',
    match_timings: '6:00 PM IST onwards',
  });

  await withServer(mock, async (base) => {
    const res = await fetch(`${base}/api/registration/availability`);
    assert.equal(res.status, 200);
    const data = (await res.json()) as Record<string, unknown>;

    assert.equal(data.maxSquads, 48);
    assert.equal(data.confirmedCount, 1);
    assert.equal(data.remainingSlots, 47);
    assert.equal(data.deadline, '2026-12-20T13:00:00.000Z');
    assert.equal(data.tournamentStartAt, '2026-12-21T12:30:00.000Z');
    assert.equal(data.matchTimings, '6:00 PM IST onwards');
    assert.equal(data.isOpen, true);
  });
});

test('SEC-13: a past registration deadline closes registration everywhere', async () => {
  const mock = createEventSettingsMock({
    id: 1,
    registration_open: true,
    max_squads: 48,
    registration_deadline: '2020-01-01T00:00:00+05:30',
  });

  await withServer(mock, async (base) => {
    const res = await fetch(`${base}/api/registration/availability`);
    const data = (await res.json()) as Record<string, unknown>;
    assert.equal(data.isOpen, false);
    assert.equal(data.reason, 'deadline_passed');
  });
});

test('SEC-13: admin settings validate and persist match day fields', async () => {
  const mock = createEventSettingsMock({
    id: 1,
    registration_open: true,
    max_squads: 32,
    registration_deadline: null,
    tournament_start_at: null,
    match_timings: null,
  });

  await withServer(mock, async (base) => {
    const badDate = await fetch(`${base}/api/admin/settings`, {
      method: 'PATCH',
      headers: ADMIN_AUTH,
      body: JSON.stringify({
        registration_open: true,
        max_squads: 32,
        registration_deadline: 'not-a-date',
      }),
    });
    assert.equal(badDate.status, 400);

    const good = await fetch(`${base}/api/admin/settings`, {
      method: 'PATCH',
      headers: ADMIN_AUTH,
      body: JSON.stringify({
        registration_open: false,
        max_squads: 64,
        registration_deadline: '2026-12-19T21:00:00+05:30',
        tournament_start_at: '2026-12-20T18:00:00+05:30',
        match_timings: '7:00 PM IST onwards',
      }),
    });
    assert.equal(good.status, 200);
    const body = (await good.json()) as { settings: Record<string, unknown> };
    assert.equal(body.settings.max_squads, 64);
    assert.equal(body.settings.registration_open, false);
    assert.equal(body.settings.tournament_start_at, '2026-12-20T12:30:00.000Z');
    assert.equal(body.settings.match_timings, '7:00 PM IST onwards');
  });
});

test('SEC-13: server still works before migration 012 is applied', async () => {
  const mock = createEventSettingsMock(
    {
      id: 1,
      registration_open: true,
      max_squads: 32,
    },
    { missingNewColumns: true }
  );

  await withServer(mock, async (base) => {
    const availability = await fetch(`${base}/api/registration/availability`);
    assert.equal(availability.status, 200);
    const data = (await availability.json()) as Record<string, unknown>;
    assert.equal(data.maxSquads, 32);
    assert.equal(data.deadline, '2026-12-18T23:59:00+05:30');

    const save = await fetch(`${base}/api/admin/settings`, {
      method: 'PATCH',
      headers: ADMIN_AUTH,
      body: JSON.stringify({
        registration_open: true,
        max_squads: 40,
        tournament_start_at: '2026-12-20T18:00:00+05:30',
      }),
    });
    assert.equal(save.status, 200);
    const body = (await save.json()) as { settings: Record<string, unknown>; warning?: string };
    assert.equal(body.settings.max_squads, 40);
    assert.ok(body.warning);
  });
});
