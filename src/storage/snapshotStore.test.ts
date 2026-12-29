import * as fs from 'fs/promises';
import { mkdtemp } from 'fs/promises';
import { tmpdir } from 'os';
import path from 'path';
import { describe, expect, it } from 'vitest';
import type { PersistedSessionState, SessionTotals } from '../types';
import { SnapshotStore } from './snapshotStore';

describe('SnapshotStore', () => {
  it('writes only active sessions to monitor-state.json and shards archived sessions by month', async () => {
    const storagePath = await mkdtemp(path.join(tmpdir(), 'antigravity-snapshot-store-'));
    const store = new SnapshotStore(storagePath);

    await store.save({
      lastPollAt: 1_710_000_000_000,
      sessions: {
        active: buildPersistedSession('active', 100, 'active', Date.UTC(2026, 2, 20)),
        archivedMarch: buildPersistedSession('archivedMarch', 200, 'archived', Date.UTC(2026, 2, 15)),
        archivedApril: buildPersistedSession('archivedApril', 300, 'archived', Date.UTC(2026, 3, 2))
      }
    });

    const activeState = await readJson(path.join(storagePath, 'monitor-state.json'));
    expect(Object.keys(activeState.sessions)).toEqual(['active']);
    expect(activeState.lastPollAt).toBe(1_710_000_000_000);

    const marchShard = await readJson(path.join(storagePath, 'monitor-state.archive-2026-03.json'));
    expect(Object.keys(marchShard.sessions)).toEqual(['archivedMarch']);
    expect(marchShard.lastPollAt).toBeUndefined();

    const aprilShard = await readJson(path.join(storagePath, 'monitor-state.archive-2026-04.json'));
    expect(Object.keys(aprilShard.sessions)).toEqual(['archivedApril']);
    expect(aprilShard.lastPollAt).toBeUndefined();
  });

  it('loads and merges active state with all archive shards', async () => {
    const storagePath = await mkdtemp(path.join(tmpdir(), 'antigravity-snapshot-store-'));
    await fs.writeFile(path.join(storagePath, 'monitor-state.json'), JSON.stringify({
      lastPollAt: 1_710_000_000_000,
      sessions: {
        active: buildPersistedSession('active', 100, 'active', Date.UTC(2026, 2, 20))
      }
    }, null, 2), 'utf8');
    await fs.writeFile(path.join(storagePath, 'monitor-state.archive-2026-03.json'), JSON.stringify({
      sessions: {
        archivedMarch: buildPersistedSession('archivedMarch', 200, 'archived', Date.UTC(2026, 2, 15))
      }
    }, null, 2), 'utf8');
    await fs.writeFile(path.join(storagePath, 'monitor-state.archive-2026-04.json'), JSON.stringify({
      sessions: {
        archivedApril: buildPersistedSession('archivedApril', 300, 'archived', Date.UTC(2026, 3, 2))
      }
    }, null, 2), 'utf8');

    const store = new SnapshotStore(storagePath);
    const loaded = await store.load();

    expect(loaded.lastPollAt).toBe(1_710_000_000_000);
    expect(Object.keys(loaded.sessions).sort()).toEqual(['active', 'archivedApril', 'archivedMarch']);
    expect(loaded.sessions.archivedMarch?.lifecycle.status).toBe('archived');
  });

  it('prefers active state when a session exists in both active and archive files', async () => {
    const storagePath = await mkdtemp(path.join(tmpdir(), 'antigravity-snapshot-store-'));
    await fs.writeFile(path.join(storagePath, 'monitor-state.json'), JSON.stringify({
      sessions: {
        duplicated: buildPersistedSession('duplicated', 500, 'active', Date.UTC(2026, 2, 20))
      }
    }, null, 2), 'utf8');
    await fs.writeFile(path.join(storagePath, 'monitor-state.archive-2026-03.json'), JSON.stringify({
      sessions: {
        duplicated: buildPersistedSession('duplicated', 100, 'archived', Date.UTC(2026, 2, 1))
      }
    }, null, 2), 'utf8');

    const store = new SnapshotStore(storagePath);
    const loaded = await store.load();

    expect(loaded.sessions.duplicated?.lifecycle.status).toBe('active');
    expect(loaded.sessions.duplicated?.latest.totalTokens).toBe(500);
  });

  it('removes obsolete archive shards when archived sessions reactivate into active state', async () => {
    const storagePath = await mkdtemp(path.join(tmpdir(), 'antigravity-snapshot-store-'));
    const store = new SnapshotStore(storagePath);

    await store.save({
      sessions: {
        archived: buildPersistedSession('archived', 150, 'archived', Date.UTC(2026, 2, 15))
      }
    });

    await store.save({
      sessions: {
        archived: buildPersistedSession('archived', 175, 'active', Date.UTC(2026, 2, 20))
      }
    });

    const activeState = await readJson(path.join(storagePath, 'monitor-state.json'));
    expect(Object.keys(activeState.sessions)).toEqual(['archived']);
    await expect(fs.stat(path.join(storagePath, 'monitor-state.archive-2026-03.json'))).rejects.toMatchObject({ code: 'ENOENT' });
  });

  it('rewrites legacy monolithic state into split active and archived files on save', async () => {
    const storagePath = await mkdtemp(path.join(tmpdir(), 'antigravity-snapshot-store-'));
    await fs.writeFile(path.join(storagePath, 'monitor-state.json'), JSON.stringify({
      lastPollAt: 1_710_000_000_000,
      sessions: {
        active: buildPersistedSession('active', 100, 'active', Date.UTC(2026, 2, 20)),
        archived: buildPersistedSession('archived', 200, 'archived', Date.UTC(2026, 1, 1))
      }
    }, null, 2), 'utf8');

    const store = new SnapshotStore(storagePath);
    const loaded = await store.load();
    await store.save(loaded);

    const activeState = await readJson(path.join(storagePath, 'monitor-state.json'));
    expect(Object.keys(activeState.sessions)).toEqual(['active']);

    const archiveState = await readJson(path.join(storagePath, 'monitor-state.archive-2026-02.json'));
    expect(Object.keys(archiveState.sessions)).toEqual(['archived']);
  });

  it('skips rewriting unchanged historical archive shards on subsequent saves', async () => {
    const storagePath = await mkdtemp(path.join(tmpdir(), 'antigravity-snapshot-skip-'));
    const store = new SnapshotStore(storagePath);

    const active = buildPersistedSession('active', 100, 'active', Date.UTC(2026, 2, 20));
    const archivedMarch = buildPersistedSession('archivedMarch', 200, 'archived', Date.UTC(2026, 2, 15));

    await store.save({
      lastPollAt: 1_710_000_000_000,
      sessions: { active, archivedMarch }
    });

    const shardPath = path.join(storagePath, 'monitor-state.archive-2026-03.json');
    const oldTime = new Date(Date.now() - 120_000);
    await fs.utimes(shardPath, oldTime, oldTime);
    const beforeStat = await fs.stat(shardPath);

    // Save with updated active session only -> historical 2026-03 shard should not be touched
    await store.save({
      lastPollAt: 1_710_000_060_000,
      sessions: {
        active: buildPersistedSession('active', 180, 'active', Date.UTC(2026, 2, 21)),
        archivedMarch
      }
    });

    const afterStat = await fs.stat(shardPath);
    expect(Math.trunc(afterStat.mtimeMs)).toBe(Math.trunc(beforeStat.mtimeMs));
  });

  it('queues concurrent saves without dropping the latest state and clears all shards on clearAll()', async () => {
    const storagePath = await mkdtemp(path.join(tmpdir(), 'antigravity-snapshot-queue-'));
    const store = new SnapshotStore(storagePath);

    await Promise.all([
      store.save({
        lastPollAt: 1_710_000_001_000,
        sessions: {
          active: buildPersistedSession('active', 100, 'active', Date.UTC(2026, 2, 20)),
          archivedOld: buildPersistedSession('archivedOld', 200, 'archived', Date.UTC(2026, 1, 10))
        }
      }),
      store.save({
        lastPollAt: 1_710_000_002_000,
        sessions: {
          active: buildPersistedSession('active', 999, 'active', Date.UTC(2026, 2, 21)),
          archivedOld: buildPersistedSession('archivedOld', 200, 'archived', Date.UTC(2026, 1, 10))
        }
      })
    ]);

    const loaded = await store.load();
    expect(loaded.lastPollAt).toBe(1_710_000_002_000);
    expect(loaded.sessions.active?.latest.totalTokens).toBe(999);
    expect(loaded.sessions.archivedOld?.lifecycle.status).toBe('archived');

    await store.clearAll();
    const afterClear = await store.load();
    expect(Object.keys(afterClear.sessions)).toEqual([]);
    const files = await fs.readdir(storagePath);
    expect(files.some((f) => f.startsWith('monitor-state'))).toBe(false);
  });

  it('writes compact JSON, trims snapshots to max retention, and reports disk stats', async () => {
    const storagePath = await mkdtemp(path.join(tmpdir(), 'antigravity-snapshot-compact-'));
    const store = new SnapshotStore(storagePath);
    const session = buildPersistedSession('busy', 500, 'active', Date.UTC(2026, 11, 20));
    session.snapshots = Array.from({ length: 60 }, (_, idx) => ({
      capturedAt: Date.UTC(2026, 11, 20) + idx * 1000,
      mode: 'reported' as const,
      inputTokens: idx,
      outputTokens: 1,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      reasoningTokens: 0,
      totalTokens: idx + 1
    }));

    await store.save({
      lastPollAt: Date.UTC(2026, 11, 20),
      sessions: { busy: session }
    });

    const raw = await fs.readFile(path.join(storagePath, 'monitor-state.json'), 'utf8');
    expect(raw.includes('\n  ')).toBe(false);

    const loaded = await store.load();
    expect(loaded.sessions.busy?.snapshots.length).toBe(12);
    expect(loaded.sessions.busy?.snapshots[11]?.totalTokens).toBe(60);

    const stats = await store.getDiskStats();
    expect(stats.stateFileBytes).toBe(Buffer.byteLength(raw, 'utf8'));
    expect(stats.archiveFileCount).toBe(0);
  });

  it('shards archived sessions by local calendar month across New Year boundary and removes old shard duplicates on month migration', async () => {
    const storagePath = await mkdtemp(path.join(tmpdir(), 'antigravity-snapshot-newyear-'));
    const store = new SnapshotStore(storagePath);

    // Local 2027-01-01 00:30:00 (which is 2026-12-31 in UTC for UTC+8)
    const localNewYearMs = new Date(2027, 0, 1, 0, 30, 0).getTime();
    const localDecMs = new Date(2026, 11, 20, 12, 0, 0).getTime();

    await store.save({
      lastPollAt: localNewYearMs,
      sessions: {
        stayDec: buildPersistedSession('stayDec', 100, 'archived', localDecMs),
        migrated: buildPersistedSession('migrated', 200, 'archived', localDecMs),
        newYearOnly: buildPersistedSession('newYearOnly', 300, 'archived', localNewYearMs)
      }
    });

    const dec1 = await readJson(path.join(storagePath, 'monitor-state.archive-2026-12.json'));
    const jan1 = await readJson(path.join(storagePath, 'monitor-state.archive-2027-01.json'));
    expect(Object.keys(dec1.sessions).sort()).toEqual(['migrated', 'stayDec']);
    expect(Object.keys(jan1.sessions)).toEqual(['newYearOnly']);

    // Migrate `migrated` session to 2027-01 (e.g. reactivated & re-archived in January)
    await store.save({
      lastPollAt: localNewYearMs + 60_000,
      sessions: {
        stayDec: buildPersistedSession('stayDec', 100, 'archived', localDecMs),
        migrated: buildPersistedSession('migrated', 250, 'archived', localNewYearMs + 10_000),
        newYearOnly: buildPersistedSession('newYearOnly', 300, 'archived', localNewYearMs)
      }
    });

    const dec2 = await readJson(path.join(storagePath, 'monitor-state.archive-2026-12.json'));
    const jan2 = await readJson(path.join(storagePath, 'monitor-state.archive-2027-01.json'));
    expect(Object.keys(dec2.sessions)).toEqual(['stayDec']);
    expect(Object.keys(jan2.sessions).sort()).toEqual(['migrated', 'newYearOnly']);
  });
});

async function readJson(filePath: string): Promise<{ lastPollAt?: number; sessions: Record<string, PersistedSessionState> }> {
  return JSON.parse(await fs.readFile(filePath, 'utf8')) as { lastPollAt?: number; sessions: Record<string, PersistedSessionState> };
}

function buildPersistedSession(
  sessionId: string,
  totalTokens: number,
  status: 'active' | 'archived',
  capturedAt: number
): PersistedSessionState {
  const latest = buildTotals(sessionId, totalTokens, capturedAt);
  return {
    signature: `signature-${sessionId}`,
    latest,
    snapshots: [
      {
        capturedAt,
        mode: latest.mode,
        inputTokens: latest.inputTokens,
        outputTokens: latest.outputTokens,
        cacheReadTokens: latest.cacheReadTokens,
        cacheWriteTokens: latest.cacheWriteTokens,
        reasoningTokens: latest.reasoningTokens,
        totalTokens: latest.totalTokens
      }
    ],
    lifecycle: {
      status,
      lastSeenAt: capturedAt,
      archivedAt: status === 'archived' ? capturedAt : undefined
    }
  };
}

function buildTotals(sessionId: string, totalTokens: number, capturedAt: number): SessionTotals {
  return {
    sessionId,
    label: `Session ${sessionId}`,
    filePath: `/mock/${sessionId}`,
    lastModifiedMs: capturedAt,
    mode: 'reported',
    source: 'filesystem',
    evidenceCount: 1,
    messageCount: 4,
    inputTokens: Math.floor(totalTokens * 0.5),
    outputTokens: Math.floor(totalTokens * 0.25),
    cacheReadTokens: Math.floor(totalTokens * 0.15),
    cacheWriteTokens: Math.floor(totalTokens * 0.05),
    reasoningTokens: totalTokens - Math.floor(totalTokens * 0.5) - Math.floor(totalTokens * 0.25) - Math.floor(totalTokens * 0.15) - Math.floor(totalTokens * 0.05),
    totalTokens
  };
}
