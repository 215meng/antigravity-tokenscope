import { mkdtemp } from 'fs/promises';
import * as fs from 'fs/promises';
import { tmpdir } from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MonitorConfig } from '../core/config';
import type { MonitorLogger } from '../core/types';
import { AntigravitySessionParser } from '../parser/antigravitySessionParser';
import { SnapshotStore } from '../storage/snapshotStore';
import type { PersistedSessionState, SessionParsePlan, SessionScanCandidate, SessionScanResult, SessionTotals } from '../types';
import { TokenMonitorService } from './tokenMonitorService';
import { SessionScanner } from './sessionScanner';
import { SessionUsageCalculator } from './sessionUsageCalculator';

describe('TokenMonitorService', () => {
  const services: TokenMonitorService[] = [];

  beforeEach(() => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'));
  });

  afterEach(() => {
    vi.restoreAllMocks();
    while (services.length > 0) {
      services.pop()?.dispose();
    }
  });

  it('archives persisted sessions when they disappear from the brain scan', async () => {
    const sessionRoot = await mkdtemp(path.join(tmpdir(), 'antigravity-monitor-'));
    const harness = await createStoreHarness();
    await harness.store.save({
      sessions: {
        'session-1': buildPersistedSession('session-1', 100, 'active')
      }
    });

    const service = createService({
      sessionRoot,
      store: harness.store,
      scannerResults: [{ sessions: [], complete: true }],
      parseResults: []
    });
    services.push(service);

    await service.initialize();

    const state = service.getDashboardState();
    expect(state.syncStatus).toBe('idle');
    expect(state.summary.sessionCount).toBe(1);
    expect(state.summary.activeSessionCount).toBe(0);
    expect(state.summary.archivedSessionCount).toBe(1);
    expect(state.summary.changedSessionCount).toBe(0);
    expect(state.sessions[0]?.status).toBe('archived');
    expect(state.sessions[0]?.latest.totalTokens).toBe(100);
    expect(state.sessions[0]?.latestDelta.totalTokens).toBe(0);

    const persisted = await harness.store.load();
    expect(persisted.sessions['session-1']?.lifecycle.status).toBe('archived');
    expect(persisted.sessions['session-1']?.lifecycle.archivedAt).toBeGreaterThan(0);
    expect(Object.keys((await readStoreFile(harness.storagePath, 'monitor-state.json')).sessions)).toEqual([]);
    expect(Object.keys((await readStoreFile(harness.storagePath, archiveFileNameFor(persisted.sessions['session-1']!))).sessions)).toEqual(['session-1']);
  });

  it('reactivates archived sessions when they reappear in a later scan', async () => {
    const sessionRoot = await mkdtemp(path.join(tmpdir(), 'antigravity-monitor-'));
    const harness = await createStoreHarness();
    await harness.store.save({
      sessions: {
        'session-1': buildPersistedSession('session-1', 100, 'active')
      }
    });

    const service = createService({
      sessionRoot,
      store: harness.store,
      scannerResults: [
        { sessions: [], complete: true },
        { sessions: [buildCandidate(sessionRoot)], complete: true }
      ],
      parseResults: [buildTotals('session-1', 125)]
    });
    services.push(service);

    await service.initialize();
    await service.refresh({ force: true, skipExport: true });

    const state = service.getDashboardState();
    expect(state.summary.activeSessionCount).toBe(1);
    expect(state.summary.archivedSessionCount).toBe(0);
    expect(state.summary.changedSessionCount).toBe(1);
    expect(state.sessions[0]?.status).toBe('active');
    expect(state.sessions[0]?.latest.totalTokens).toBe(125);
    expect(state.sessions[0]?.latestDelta.totalTokens).toBe(25);
    expect(state.sessions[0]?.archivedAt).toBeUndefined();
    expect(Object.keys((await readStoreFile(harness.storagePath, 'monitor-state.json')).sessions)).toEqual(['session-1']);
    expect((await listArchiveFiles(harness.storagePath)).length).toBe(0);
  });

  it('does not resurrect stale positive delta when an archived session reappears unchanged', async () => {
    const sessionRoot = await mkdtemp(path.join(tmpdir(), 'antigravity-monitor-'));
    const harness = await createStoreHarness();
    await harness.store.save({
      sessions: {
        'session-1': buildPersistedSession('session-1', 100, 'active')
      }
    });

    const service = createService({
      sessionRoot,
      store: harness.store,
      scannerResults: [
        { sessions: [], complete: true },
        { sessions: [buildCandidate(sessionRoot)], complete: true }
      ],
      parseResults: [buildTotals('session-1', 100)]
    });
    services.push(service);

    await service.initialize();
    await service.refresh({ force: true, skipExport: true });

    const state = service.getDashboardState();
    expect(state.summary.activeSessionCount).toBe(1);
    expect(state.summary.changedSessionCount).toBe(0);
    expect(state.sessions[0]?.status).toBe('active');
    expect(state.sessions[0]?.latestDelta.totalTokens).toBe(0);
    expect(state.analytics.rpcCoverage.changedSessions).toBe(0);
  });

  it('treats a missing brain directory as an empty scan and archives persisted sessions', async () => {
    const sessionRoot = await mkdtemp(path.join(tmpdir(), 'antigravity-monitor-'));
    const harness = await createStoreHarness();
    await harness.store.save({
      sessions: {
        'session-1': buildPersistedSession('session-1', 100, 'active')
      }
    });

    const service = createService({
      sessionRoot,
      store: harness.store,
      scannerResults: [
        {
          sessions: [],
          complete: false,
          error: `ENOENT: no such file or directory, scandir '${path.join(sessionRoot, 'brain')}'`
        }
      ],
      parseResults: []
    });
    services.push(service);

    await service.initialize();

    const state = service.getDashboardState();
    expect(state.syncStatus).toBe('idle');
    expect(state.syncMessage).toBe('');
    expect(state.summary.activeSessionCount).toBe(0);
    expect(state.summary.archivedSessionCount).toBe(1);
    expect(state.sessions[0]?.status).toBe('archived');
  });

  it('keeps scan errors when ENOENT does not come from the brain root', async () => {
    const sessionRoot = await mkdtemp(path.join(tmpdir(), 'antigravity-monitor-'));
    const harness = await createStoreHarness();
    await harness.store.save({
      sessions: {
        'session-1': buildPersistedSession('session-1', 100, 'active')
      }
    });

    const service = createService({
      sessionRoot,
      store: harness.store,
      scannerResults: [
        {
          sessions: [],
          complete: false,
          error: `ENOENT: no such file or directory, stat '${path.join(sessionRoot, 'brain', 'session-1', 'usage.jsonl')}'`
        }
      ],
      parseResults: []
    });
    services.push(service);

    await service.initialize();

    const state = service.getDashboardState();
    expect(state.syncStatus).toBe('error');
    expect(state.syncMessage).toContain('ENOENT');
    expect(state.summary.activeSessionCount).toBe(1);
    expect(state.summary.archivedSessionCount).toBe(0);
    expect(state.sessions[0]?.status).toBe('active');
  });

  it('computes per-day heatmap costUsd from daily model breakdowns instead of global average cost per token', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({
      'gemini/gemini-4-hydrogen': {
        input_cost_per_token: 0.000001,
        output_cost_per_token: 0.000005,
        cache_read_input_token_cost: 0.0000001
      },
      'gemini/gemini-4-neon': {
        input_cost_per_token: 0.00001,
        output_cost_per_token: 0.00005,
        cache_read_input_token_cost: 0.000001
      }
    }), { status: 200 }));

    const now = new Date();
    const todayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const yesterday = new Date(now);
    yesterday.setDate(yesterday.getDate() - 1);
    const yesterdayKey = `${yesterday.getFullYear()}-${String(yesterday.getMonth() + 1).padStart(2, '0')}-${String(yesterday.getDate()).padStart(2, '0')}`;

    const sessionRoot = await mkdtemp(path.join(tmpdir(), 'antigravity-monitor-daily-cost-'));
    const harness = await createStoreHarness();

    const parsedTotals: SessionTotals = {
      sessionId: 'session-1',
      label: 'Session 1',
      filePath: path.join(sessionRoot, 'brain', 'session-1'),
      lastModifiedMs: now.getTime(),
      mode: 'reported',
      source: 'filesystem',
      evidenceCount: 2,
      messageCount: 2,
      inputTokens: 200_000,
      outputTokens: 20_000,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      reasoningTokens: 0,
      totalTokens: 220_000,
      modelBreakdowns: {
        'gemini-4-hydrogen': {
          inputTokens: 100_000,
          outputTokens: 10_000,
          cacheReadTokens: 0,
          cacheWriteTokens: 0,
          reasoningTokens: 0,
          totalTokens: 110_000
        },
        'orchestrator-neon': {
          inputTokens: 100_000,
          outputTokens: 10_000,
          cacheReadTokens: 0,
          cacheWriteTokens: 0,
          reasoningTokens: 0,
          totalTokens: 110_000
        }
      },
      dailyBreakdowns: {
        [yesterdayKey]: {
          inputTokens: 100_000,
          outputTokens: 10_000,
          cacheReadTokens: 0,
          cacheWriteTokens: 0,
          reasoningTokens: 0,
          totalTokens: 110_000,
          messageCount: 1,
          modelBreakdowns: {
            'gemini-4-hydrogen': {
              inputTokens: 100_000,
              outputTokens: 10_000,
              cacheReadTokens: 0,
              cacheWriteTokens: 0,
              reasoningTokens: 0,
              totalTokens: 110_000
            }
          }
        },
        [todayKey]: {
          inputTokens: 100_000,
          outputTokens: 10_000,
          cacheReadTokens: 0,
          cacheWriteTokens: 0,
          reasoningTokens: 0,
          totalTokens: 110_000,
          messageCount: 1,
          modelBreakdowns: {
            'orchestrator-neon': {
              inputTokens: 100_000,
              outputTokens: 10_000,
              cacheReadTokens: 0,
              cacheWriteTokens: 0,
              reasoningTokens: 0,
              totalTokens: 110_000
            }
          }
        }
      }
    };

    const service = createService({
      sessionRoot,
      store: harness.store,
      scannerResults: [{ sessions: [buildCandidate(sessionRoot)], complete: true }],
      parseResults: [parsedTotals]
    });
    services.push(service);

    await service.initialize();

    const state = service.getDashboardState();
    const yesterdayBin = state.analytics.activityHeatmap.find((bin) => bin.date === yesterdayKey);
    const todayBin = state.analytics.activityHeatmap.find((bin) => bin.date === todayKey);

    // Hydrogen day: 100k * 1e-6 + 10k * 5e-6 = $0.15
    expect(yesterdayBin?.costUsd).toBeCloseTo(0.15);
    // Neon day: 100k * 1e-5 + 10k * 5e-5 = $1.50 (10x higher despite identical token count)
    expect(todayBin?.costUsd).toBeCloseTo(1.50);
    expect(state.pricing.totalCostUsd).toBeCloseTo(1.65);
  });

  it('reuses cached getDashboardState analytics/sessions across repeated reads and skips store.save when zero changes occur', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}', { status: 200 }));
    const sessionRoot = await mkdtemp(path.join(tmpdir(), 'antigravity-cache-hit-'));
    const harness = await createStoreHarness();
    const saveSpy = vi.spyOn(harness.store, 'save');
    const totals = buildTotals('session-1', 250);
    totals.dailyBreakdowns = {
      '2026-11-26': {
        inputTokens: totals.inputTokens,
        outputTokens: totals.outputTokens,
        cacheReadTokens: totals.cacheReadTokens,
        cacheWriteTokens: totals.cacheWriteTokens,
        reasoningTokens: totals.reasoningTokens,
        totalTokens: totals.totalTokens,
        messageCount: 1,
        modelBreakdowns: totals.modelBreakdowns
      }
    };

    const service = createService({
      sessionRoot,
      store: harness.store,
      scannerResults: [
        { sessions: [buildCandidate(sessionRoot)], complete: true },
        { sessions: [buildCandidate(sessionRoot)], complete: true }
      ],
      parseResults: [totals]
    });
    services.push(service);

    await service.initialize();
    expect(saveSpy).toHaveBeenCalledTimes(1);

    const view1 = service.getDashboardState();
    const view2 = service.getDashboardState();
    expect(view2.sessions).toBe(view1.sessions);
    expect(view2.analytics).toBe(view1.analytics);

    // Forced refresh with identical scan signature and zero delta should short-circuit store.save
    await service.refresh({ force: true, skipExport: true });
    expect(service.getDashboardState().syncStatus).toBe('idle');
    expect(saveSpy).toHaveBeenCalledTimes(1);
  });

  it('invalidates cachedDashboardBase across midnight, uses baseline pricing when offline, and reports true rpc exportedSessions', async () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date(2026, 11, 7, 23, 59, 0));
      const sessionRoot = await mkdtemp(path.join(tmpdir(), 'antigravity-midnight-'));
      const harness = await createStoreHarness();

      const totals = buildTotals('session-1', 1_000_000);
      totals.source = 'filesystem';
      const service = createService({
        sessionRoot,
        store: harness.store,
        scannerResults: [{ sessions: [buildCandidate(sessionRoot)], complete: true }],
        parseResults: [totals]
      });
      services.push(service);

      // Force offline pricing failure
      vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'));

      await service.initialize();
      const beforeMidnight = service.getDashboardState();
      expect(beforeMidnight.analytics.activityHeatmap.at(-1)?.date).toBe('2026-12-07');
      // Offline pricing must still fall back to BASELINE_MODEL_PRICING
      expect(beforeMidnight.pricing.totalCostUsd).toBeGreaterThan(0);
      expect(beforeMidnight.pricing.pricedModelCount).toBe(1);
      // exportedSessions must reflect real rpc-artifact count (0 for filesystem)
      expect(beforeMidnight.analytics.rpcCoverage.trackedSessions).toBe(1);
      expect(beforeMidnight.analytics.rpcCoverage.exportedSessions).toBe(0);

      // Advance across midnight -> cachedDashboardBase must invalidate without refresh
      vi.setSystemTime(new Date(2026, 11, 8, 0, 1, 0));
      const afterMidnight = service.getDashboardState();
      expect(afterMidnight.analytics.activityHeatmap.at(-1)?.date).toBe('2026-12-08');
    } finally {
      vi.useRealTimers();
    }
  });

  it('enriches modelUsage details, workspaceUsage, subagent rollups, and querySessions from conversation_summaries.db', async () => {
    let DatabaseSyncCtor: any;
    try {
      DatabaseSyncCtor = require('node:sqlite')?.DatabaseSync;
    } catch {
      return;
    }
    if (typeof DatabaseSyncCtor !== 'function') {
      return;
    }

    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'));
    const sessionRoot = await mkdtemp(path.join(tmpdir(), 'antigravity-v15-enrich-'));
    const dbPath = path.join(sessionRoot, 'conversation_summaries.db');
    const db = new DatabaseSyncCtor(dbPath);
    db.exec(`
      CREATE TABLE conversation_summaries (
        conversation_id TEXT PRIMARY KEY,
        title TEXT NOT NULL DEFAULT '',
        workspace_uris TEXT NOT NULL DEFAULT '',
        project_id TEXT NOT NULL DEFAULT '',
        agent_name TEXT NOT NULL DEFAULT '',
        parent_conversation_id TEXT NOT NULL DEFAULT '',
        nesting_depth INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT ''
      );
      CREATE TABLE conversation_parents (
        conversation_id TEXT PRIMARY KEY,
        parent_id TEXT NOT NULL
      );
    `);
    const parentId = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
    const childId = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
    db.prepare(`
      INSERT INTO conversation_summaries (
        conversation_id, title, workspace_uris, project_id, agent_name, parent_conversation_id, nesting_depth, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(parentId, 'Main Feature Chat', '["file:///e%3A/py/antigravity/plugin"]', 'p1', '', '', 0, 'CASCADE_RUN_STATUS_IDLE');
    db.prepare(`INSERT INTO conversation_parents (conversation_id, parent_id) VALUES (?, ?)`).run(childId, parentId);
    db.close();

    const harness = await createStoreHarness();
    const parentTotals = buildTotals(parentId, 1_000_000);
    parentTotals.label = parentId; // Bare UUID should be replaced with native title
    const childTotals = buildTotals(childId, 500_000);
    childTotals.label = childId;

    await harness.store.save({
      lastPollAt: Date.now(),
      sessions: {
        [parentId]: {
          signature: 'p',
          latest: parentTotals,
          snapshots: [],
          lifecycle: { status: 'active', lastSeenAt: parentTotals.lastModifiedMs }
        },
        [childId]: {
          signature: 'c',
          latest: childTotals,
          snapshots: [],
          lifecycle: { status: 'active', lastSeenAt: childTotals.lastModifiedMs }
        }
      }
    });

    const service = createService({
      sessionRoot,
      store: harness.store,
      scannerResults: [{ sessions: [], complete: true }],
      parseResults: []
    });
    services.push(service);
    await service.initialize({ skipInitialSync: true });

    const state = service.getDashboardState();
    const parentDash = state.sessions.find((s) => s.sessionId === parentId);
    const childDash = state.sessions.find((s) => s.sessionId === childId);
    expect(parentDash?.label).toBe('Main Feature Chat');
    expect(parentDash?.workspaceName).toBe('antigravity/plugin');
    expect(parentDash?.subagentCount).toBe(1);
    expect(parentDash?.rollupTokens).toBe(1_500_000);
    expect(childDash?.isSubagent).toBe(true);
    expect(childDash?.label).toContain('Main Feature Chat');

    const modelEntry = state.analytics.modelUsage[0];
    expect(modelEntry?.cacheHitRate).toBeCloseTo(23.1, 0);
    expect(modelEntry?.effectiveUsdPer1M).toBeGreaterThan(0);
    expect(modelEntry?.estimatedCacheSavingsUsd).toBeGreaterThan(0);

    expect(state.analytics.workspaceUsage?.[0]?.workspaceName).toBe('antigravity/plugin');
    expect(state.analytics.workspaceUsage?.[0]?.totalTokens).toBe(1_500_000);

    const grouped = service.querySessions({ viewMode: 'grouped' });
    expect(grouped.totalFiltered).toBe(1);
    expect(grouped.items[0]?.sessionId).toBe(parentId);
    expect(state.diagnostics?.titleCoveragePct).toBe(100);
  });

  it('computes snapshot deltas after cross-session deduplication, sanitizes corrupted legacy snapshots on load, short-circuits emit with 0 listeners, and filters querySessions by date', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'));
    const sessionRoot = await mkdtemp(path.join(tmpdir(), 'antigravity-p0-postdedup-'));
    const parentId = 'parent-s';
    const childId = 'child-s';
    await fs.mkdir(path.join(sessionRoot, '.token-monitor', 'rpc-cache', 'v1', parentId), { recursive: true });
    await fs.mkdir(path.join(sessionRoot, '.token-monitor', 'rpc-cache', 'v1', childId), { recursive: true });

    const ts1 = Date.parse('2026-12-28T10:00:00+08:00');
    const ts2 = Date.parse('2026-12-29T10:00:00+08:00');
    const parentShared = JSON.stringify({
      recordType: 'usage',
      sessionId: parentId,
      timestamp: ts1,
      raw: {
        chatModel: {
          responseModel: 'gemini-4-helium',
          customMetadata: { cascade_id: parentId },
          usage: { inputTokens: '500000', outputTokens: '50000', responseId: 'resp-shared-big' }
        }
      }
    });
    const childOwn = JSON.stringify({
      recordType: 'usage',
      sessionId: childId,
      timestamp: ts2,
      raw: {
        chatModel: {
          responseModel: 'gemini-4-helium',
          customMetadata: { cascade_id: childId },
          usage: { inputTokens: '1000', outputTokens: '200', responseId: 'resp-child-small' }
        }
      }
    });
    await fs.writeFile(path.join(sessionRoot, '.token-monitor', 'rpc-cache', 'v1', parentId, 'usage.jsonl'), `${parentShared}\n`, 'utf8');
    await fs.writeFile(path.join(sessionRoot, '.token-monitor', 'rpc-cache', 'v1', childId, 'usage.jsonl'), `${parentShared}\n${childOwn}\n`, 'utf8');

    const harness = await createStoreHarness();
    // Seed legacy corrupted snapshots: zero-total with positive reasoning, spike > total, and consecutive zeros
    const seededChild = buildPersistedSession(childId, 1000, 'active');
    seededChild.latest = {
      ...seededChild.latest,
      inputTokens: 800,
      outputTokens: 200,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      reasoningTokens: 0,
      totalTokens: 1000
    };
    seededChild.snapshots = [
      { capturedAt: ts1, mode: 'reported', inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, reasoningTokens: 341, totalTokens: 0 },
      { capturedAt: ts1 + 1000, mode: 'reported', inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, reasoningTokens: 0, totalTokens: 0 },
      { capturedAt: ts1 + 2000, mode: 'reported', inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, reasoningTokens: 0, totalTokens: 0 },
      { capturedAt: ts1 + 3000, mode: 'reported', inputTokens: 999999, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, reasoningTokens: 0, totalTokens: 999999 }
    ];
    await harness.store.save({
      lastPollAt: ts1,
      sessions: {
        [parentId]: buildPersistedSession(parentId, 550000, 'active'),
        [childId]: seededChild
      }
    });

    const service = createService({
      sessionRoot,
      store: harness.store,
      scannerResults: [{
        sessions: [
          { ...buildCandidate(sessionRoot), sessionId: parentId, signature: 'sig-p-new' },
          { ...buildCandidate(sessionRoot), sessionId: childId, signature: 'sig-c-new' }
        ],
        complete: true
      }],
      // Parser returns UN-DEDUPED totals for child (551,200); post-dedup total must be 1,200 so net delta is 200 (not 550,200!)
      parseResults: [
        buildTotals(parentId, 550000),
        buildTotals(childId, 551200)
      ]
    });
    services.push(service);

    const getStateSpy = vi.spyOn(service, 'getDashboardState');
    await service.initialize();
    // With 0 listeners registered, emit() must not trigger getDashboardState()
    await new Promise((r) => setTimeout(r, 200));
    expect(getStateSpy).not.toHaveBeenCalled();

    const state = service.getDashboardState();
    const childView = state.sessions.find((s) => s.sessionId === childId);
    expect(childView?.latest.totalTokens).toBe(1200);
    expect(childView?.latestDelta.totalTokens).toBe(200);
    expect(childView?.snapshotCount).toBeLessThanOrEqual(2);

    // Date filter queries sessions active on the selected day
    const day1 = service.querySessions({ date: '2026-12-28' });
    expect(day1.items.map((s) => s.sessionId)).toEqual([parentId]);
    const day2 = service.querySessions({ date: '2026-12-29' });
    expect(day2.items.map((s) => s.sessionId)).toEqual([childId]);
  });
});

function createService(options: {
  sessionRoot: string;
  store: SnapshotStore;
  scannerResults: SessionScanResult[];
  parseResults: SessionTotals[];
}): TokenMonitorService {
  const scanner = new StubSessionScanner(options.scannerResults);
  const parser = new StubParser(options.parseResults);
  return new TokenMonitorService(
    () => buildConfig(options.sessionRoot),
    scanner,
    () => parser,
    new SessionUsageCalculator(),
    options.store,
    createLogger()
  );
}

function buildConfig(sessionRoot: string): MonitorConfig {
  return {
    sessionRoot,
    debug: false,
    pollIntervalMs: 60_000,
    historyLimit: 120,
    maxFileBytes: 1024,
    useRpcExport: false,
    exportStepsJsonl: false,
    rpcExportIntervalMs: 300_000,
    rpcTimeoutMs: 5_000
  };
}

async function createStoreHarness(): Promise<{ store: SnapshotStore; storagePath: string }> {
  const storagePath = await mkdtemp(path.join(tmpdir(), 'antigravity-state-'));
  return {
    store: new SnapshotStore(storagePath),
    storagePath
  };
}

async function readStoreFile(filePathRoot: string, fileName: string): Promise<{ lastPollAt?: number; sessions: Record<string, PersistedSessionState> }> {
  return JSON.parse(await fs.readFile(path.join(filePathRoot, fileName), 'utf8')) as {
    lastPollAt?: number;
    sessions: Record<string, PersistedSessionState>;
  };
}

function archiveFileNameFor(session: PersistedSessionState): string {
  const archivedAt = session.lifecycle.archivedAt ?? session.lifecycle.lastSeenAt;
  const date = new Date(archivedAt);
  return `monitor-state.archive-${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}.json`;
}

async function listArchiveFiles(storagePath: string): Promise<string[]> {
  return (await fs.readdir(storagePath)).filter((entry) => entry.startsWith('monitor-state.archive-'));
}

function buildPersistedSession(
  sessionId: string,
  totalTokens: number,
  status: 'active' | 'archived'
): PersistedSessionState {
  const latest = buildTotals(sessionId, totalTokens);
  return {
    signature: `signature-${sessionId}`,
    latest,
    snapshots: [
      {
        capturedAt: latest.lastModifiedMs,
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
      lastSeenAt: latest.lastModifiedMs,
      archivedAt: status === 'archived' ? latest.lastModifiedMs : undefined
    }
  };
}

function buildTotals(sessionId: string, totalTokens: number): SessionTotals {
  return {
    sessionId,
    label: `Session ${sessionId}`,
    filePath: `/mock/${sessionId}`,
    lastModifiedMs: 1_700_000_000_000 + totalTokens,
    mode: 'reported',
    source: 'filesystem',
    evidenceCount: 1,
    messageCount: 4,
    inputTokens: Math.floor(totalTokens * 0.5),
    outputTokens: Math.floor(totalTokens * 0.25),
    cacheReadTokens: Math.floor(totalTokens * 0.15),
    cacheWriteTokens: Math.floor(totalTokens * 0.05),
    reasoningTokens: totalTokens - Math.floor(totalTokens * 0.5) - Math.floor(totalTokens * 0.25) - Math.floor(totalTokens * 0.15) - Math.floor(totalTokens * 0.05),
    totalTokens,
    modelBreakdowns: {
      'gemini-2.5-pro': {
        inputTokens: Math.floor(totalTokens * 0.5),
        outputTokens: Math.floor(totalTokens * 0.25),
        cacheReadTokens: Math.floor(totalTokens * 0.15),
        cacheWriteTokens: Math.floor(totalTokens * 0.05),
        reasoningTokens: totalTokens - Math.floor(totalTokens * 0.5) - Math.floor(totalTokens * 0.25) - Math.floor(totalTokens * 0.15) - Math.floor(totalTokens * 0.05),
        totalTokens
      }
    }
  };
}

function buildCandidate(sessionRoot: string): SessionScanCandidate {
  return {
    sessionId: 'session-1',
    sessionDir: path.join(sessionRoot, 'brain', 'session-1'),
    filePaths: [],
    labelHint: 'Session session-1',
    lastModifiedMs: 1_700_000_000_125,
    signature: 'signature-session-1'
  };
}

class StubSessionScanner extends SessionScanner {
  constructor(private readonly results: SessionScanResult[]) {
    super();
  }

  override async scan(): Promise<SessionScanResult> {
    return this.results.shift() ?? { sessions: [], complete: true };
  }
}

class StubParser extends AntigravitySessionParser {
  constructor(private readonly results: SessionTotals[]) {
    super(0);
  }

  override async parse(_candidate: SessionParsePlan): Promise<SessionTotals> {
    const next = this.results.shift();
    if (!next) {
      throw new Error('No parser result queued for test.');
    }

    return next;
  }
}

function createLogger(): MonitorLogger {
  return {
    appendLine() {}
  };
}
