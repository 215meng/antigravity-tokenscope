import * as fs from 'fs';
import * as fsp from 'fs/promises';
import * as path from 'path';
import type { MonitorConfig } from '../core/config';
import type { MonitorDisposable, MonitorLogger } from '../core/types';
import { resolveParsePlan } from './sourceResolver';
import { AntigravitySessionParser, formatLocalDateKey } from '../parser/antigravitySessionParser';
import { TrajectoryExporter } from '../rpc/trajectoryExporter';
import {
  isUuidLabel,
  loadConversationSummariesIndex,
  resolveConversationLabel,
  type ConversationSummariesIndex
} from '../rpc/conversationSummariesReader';
import { RpcArtifactStore } from '../storage/rpcArtifactStore';
import { DEFAULT_PERSISTED_SNAPSHOT_LIMIT, SnapshotStore, type StorageDiskStats } from '../storage/snapshotStore';
import {
  ActivityHeatmapBin,
  DashboardAnalytics,
  DashboardDiagnostics,
  DashboardSession,
  DashboardState,
  PersistedState,
  PersistedSessionState,
  RpcArtifactManifest,
  SessionLifecycle,
  SessionQueryParams,
  SessionQueryResult,
  SessionSnapshot,
  SessionTotals,
  SourceBreakdown,
  ModeBreakdown,
  ModelTokenBreakdown,
  TokenMode,
  TokenSource,
  ModelUsageBreakdown,
  RpcCoverageBreakdown,
  WorkspaceUsageBreakdown
} from '../types';
import { SessionScanner } from './sessionScanner';
import { SessionUsageCalculator } from './sessionUsageCalculator';
import { deduplicateSessionsIncremental } from './responseDeduplicator';
import { clearDedupIndex } from './dedupIndex';
import {
  calculateModelCost,
  LiteLlmPricingCatalog,
  type LiteLlmPricingSnapshot
} from '../pricing/litellmPricing';
import { PollLock } from './pollLock';
import { canonicalizeModelId } from '../modelAliases';

type Listener = (state: DashboardState) => void;

type BucketAccumulator = {
  totalTokens: number;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  reasoningTokens: number;
  costUsd: number;
  messageCount: number;
  sessionIds: Set<string>;
  modelBreakdowns: Map<string, ModelTokenBreakdown>;
};

type ModelAccumulator = {
  totalTokens: number;
  sessionIds: Set<string>;
  breakdownAvailable: boolean;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  reasoningTokens: number;
};

type PricingState = {
  snapshot?: LiteLlmPricingSnapshot;
  error?: string;
};

export class TokenMonitorService implements MonitorDisposable {
  private readonly listeners = new Set<Listener>();
  private timer: NodeJS.Timeout | null = null;
  private exportTimer: NodeJS.Timeout | null = null;
  private emitTimer: NodeJS.Timeout | null = null;
  private manualRefreshTimer: NodeJS.Timeout | null = null;
  private watchDebounceTimer: NodeJS.Timeout | null = null;
  private watchers: fs.FSWatcher[] = [];
  private pendingEmit = false;
  private state: PersistedState = { sessions: {} };
  private running = false;
  private refreshInFlight: Promise<void> | null = null;
  private exportRunning = false;
  private lastError: string | undefined;
  private lastExportError: string | undefined;
  private lastExportAt: number | undefined;
  private lastExportedCount = 0;
  private readonly pricingCatalog = new LiteLlmPricingCatalog();
  private pricingState: PricingState = {};
  private stateVersion = 0;
  private lastPersistedPollAt = 0;
  private hadLoadSanitization = false;
  private diskStats: StorageDiskStats & { dedupIndexBytes: number } = {
    stateFileBytes: 0,
    archiveFileCount: 0,
    archiveTotalBytes: 0,
    dedupIndexBytes: 0
  };
  private cachedDashboardBase?: {
    version: number;
    lastExportedCount: number;
    lastExportAt?: number;
    summariesCount: number;
    summariesDbAvailable: boolean;
    dateKey: string;
    sessions: DashboardState['sessions'];
    summary: DashboardState['summary'];
    pricing: DashboardState['pricing'];
    analytics: DashboardState['analytics'];
    diagnostics: DashboardDiagnostics;
  };

  private static readonly EMIT_DEBOUNCE_MS = 150;
  private static readonly MANUAL_REFRESH_DELAY_MS = TokenMonitorService.EMIT_DEBOUNCE_MS;
  private static readonly WATCH_DEBOUNCE_MS = 15000;
  private static readonly SILENT_POLL_PERSIST_INTERVAL_MS = 60 * 60 * 1000;

  constructor(
    private readonly configProvider: () => MonitorConfig,
    private readonly scanner: SessionScanner,
    private readonly parserFactory: (config: MonitorConfig) => AntigravitySessionParser,
    private readonly calculator: SessionUsageCalculator,
    private readonly store: SnapshotStore,
    private readonly logger: MonitorLogger
  ) {}

  private bumpStateVersion(): void {
    this.stateVersion += 1;
    this.cachedDashboardBase = undefined;
  }

  async initialize(options?: { waitForInitialSync?: boolean; skipInitialSync?: boolean }): Promise<void> {
    const loaded = await this.store.load();
    const normalized = normalizePersistedStateWithReport(loaded);
    this.state = normalized.state;
    this.hadLoadSanitization = normalized.sanitized;
    this.lastPersistedPollAt = this.state.lastPollAt ?? 0;
    await this.refreshDiskStats();
    this.bumpStateVersion();
    this.stopTimer();
    this.stopExportTimer();
    this.startTimer();
    this.startExportTimer();
    this.startWatchers();

    if (options?.skipInitialSync) {
      this.emit();
      return;
    }

    const initialSync = this.exportNow({ force: false, refreshAfter: true }).catch((error) => {
      const message = error instanceof Error ? error.message : String(error);
      this.lastError = message;
      this.log(`Initial sync failed: ${message}`);
      this.emit();
    });

    if (options?.waitForInitialSync !== false) {
      await initialSync;
    }
  }

  onDidChange(listener: Listener): MonitorDisposable {
    this.listeners.add(listener);
    listener(this.getDashboardState());
    return {
      dispose: () => {
        this.listeners.delete(listener);
      }
    };
  }

  private async refreshDiskStats(): Promise<void> {
    try {
      const storeStats = await this.store.getDiskStats();
      const dedupV3Path = path.join(this.configProvider().sessionRoot, '.token-monitor', 'dedup-index.v3.json');
      const dedupV2Path = path.join(this.configProvider().sessionRoot, '.token-monitor', 'dedup-index.v2.json');
      let dedupIndexBytes = 0;
      for (const candidatePath of [dedupV3Path, dedupV2Path]) {
        try {
          const st = await fsp.stat(candidatePath);
          if (st.isFile()) {
            dedupIndexBytes = st.size;
            break;
          }
        } catch {
        }
      }
      this.diskStats = {
        ...storeStats,
        dedupIndexBytes
      };
    } catch {
      // Non-fatal diagnostics failure
    }
  }

  getDashboardState(): DashboardState {
    const config = this.configProvider();
    const todayDateKey = formatLocalDateKey(Date.now());
    const summariesIndex = loadConversationSummariesIndex(config.sessionRoot);
    let base = this.cachedDashboardBase;
    if (
      !base
      || base.version !== this.stateVersion
      || base.lastExportedCount !== this.lastExportedCount
      || base.lastExportAt !== this.lastExportAt
      || base.summariesCount !== summariesIndex.byId.size
      || base.summariesDbAvailable !== summariesIndex.dbAvailable
      || base.dateKey !== todayDateKey
    ) {
      const analyticsBundle = buildDashboardAnalytics(
        this.state.sessions,
        this.lastExportedCount,
        this.lastExportAt,
        this.pricingState.snapshot,
        this.pricingState.error,
        (model) => this.pricingCatalog.resolveModelPricing(model),
        summariesIndex
      );

      const sessions = Object.values(this.state.sessions)
        .map((session) => toDashboardSession(
          session,
          summariesIndex,
          analyticsBundle.avgCostPerToken,
          (model) => this.pricingCatalog.resolveModelPricing(model)
        ))
        .sort(compareDashboardSessions);

      attachSubagentRollups(sessions);
      const workspaceUsage = buildWorkspaceUsage(sessions);
      analyticsBundle.analytics.workspaceUsage = workspaceUsage;

      const activeSessions = sessions.filter((session) => session.status === 'active');
      const archivedSessions = sessions.filter((session) => session.status === 'archived');
      const readableActiveCount = activeSessions.filter((s) => !isUuidLabel(s.label)).length;
      const titleCoveragePct = activeSessions.length > 0
        ? Number(((readableActiveCount / activeSessions.length) * 100).toFixed(1))
        : 100;
      const totalSnapshots = Object.values(this.state.sessions).reduce(
        (sum, s) => sum + (s.snapshots?.length ?? 0),
        0
      );

      const pricingSource: DashboardDiagnostics['pricingSource'] = analyticsBundle.pricing.pricedModelCount === 0
        ? 'unavailable'
        : this.pricingState.snapshot
          ? (analyticsBundle.pricing.unpricedModelCount > 0 ? 'mixed' : 'litellm')
          : 'baseline';

      base = {
        version: this.stateVersion,
        lastExportedCount: this.lastExportedCount,
        lastExportAt: this.lastExportAt,
        summariesCount: summariesIndex.byId.size,
        summariesDbAvailable: summariesIndex.dbAvailable,
        dateKey: todayDateKey,
        sessions,
        summary: {
          sessionCount: sessions.length,
          activeSessionCount: activeSessions.length,
          archivedSessionCount: archivedSessions.length,
          messageCount: sessions.reduce((sum, session) => sum + session.messageCount, 0),
          changedSessionCount: activeSessions.filter((session) => session.latestDelta.totalTokens > 0).length,
          totalTokens: sessions.reduce((sum, session) => sum + session.latest.totalTokens, 0),
          estimatedSessionCount: sessions.filter((session) => session.mode === 'estimated').length
        },
        pricing: analyticsBundle.pricing,
        analytics: analyticsBundle.analytics,
        diagnostics: {
          stateFileBytes: this.diskStats.stateFileBytes,
          dedupIndexBytes: this.diskStats.dedupIndexBytes,
          archiveFileCount: this.diskStats.archiveFileCount,
          titleCoveragePct,
          totalSnapshots,
          summariesDbAvailable: summariesIndex.dbAvailable,
          pricingSource
        }
      };
      this.cachedDashboardBase = base;
    }

    return {
      rootPath: config.sessionRoot,
      config: {
        useRpcExport: config.useRpcExport,
        exportStepsJsonl: config.exportStepsJsonl,
        pollIntervalMs: config.pollIntervalMs
      },
      lastPollAt: this.state.lastPollAt,
      syncStatus: this.running ? 'running' : this.lastError ? 'error' : 'idle',
      syncMessage: this.running
        ? 'Refreshing token data...'
        : this.lastError ?? '',
      exportStatus: {
        status: this.exportRunning ? 'running' : this.lastExportError ? 'error' : 'idle',
        message: this.exportRunning
          ? 'Exporting Antigravity sessions...'
          : this.lastExportError ?? 'Background JSONL export is idle.',
        lastExportAt: this.lastExportAt,
        lastExportedCount: this.lastExportedCount
      },
      sessions: base.sessions,
      summary: base.summary,
      pricing: base.pricing,
      analytics: base.analytics,
      diagnostics: {
        ...base.diagnostics,
        stateFileBytes: this.diskStats.stateFileBytes,
        dedupIndexBytes: this.diskStats.dedupIndexBytes,
        archiveFileCount: this.diskStats.archiveFileCount
      }
    };
  }

  querySessions(params: SessionQueryParams = {}): SessionQueryResult {
    const state = this.getDashboardState();
    const allSessions = state.sessions;

    const wsCounts = new Map<string, { name: string; count: number }>();
    const modelCounts = new Map<string, number>();
    for (const s of allSessions) {
      if (s.workspaceUri && s.workspaceName) {
        const prev = wsCounts.get(s.workspaceUri) ?? { name: s.workspaceName, count: 0 };
        prev.count += 1;
        wsCounts.set(s.workspaceUri, prev);
      }
      const list = s.models && s.models.length > 0 ? s.models : (s.primaryModel ? [s.primaryModel] : []);
      for (const m of list) {
        modelCounts.set(m, (modelCounts.get(m) ?? 0) + 1);
      }
    }

    const filter = params.filter ?? 'all';
    const viewMode = params.viewMode ?? 'flat';
    const query = (params.query ?? '').trim().toLowerCase();
    const workspaceFilter = (params.workspace ?? '').trim().toLowerCase();
    const modelFilter = (params.model ?? '').trim().toLowerCase();
    const dateFilter = (params.date ?? '').trim();
    const hideSubagents = params.hideSubagents === true || viewMode === 'grouped';
    const sortKey = params.sortKey ?? 'recent';
    const sortDesc = params.sortDesc !== false;
    const pageSize = Math.max(1, Math.min(100, Math.trunc(params.pageSize ?? 20)));

    const filtered = allSessions.filter((s) => {
      if (filter === 'active' && s.status !== 'active') return false;
      if (filter === 'archived' && s.status !== 'archived') return false;
      if (filter === 'reported' && s.mode !== 'reported') return false;
      if (filter === 'estimated' && s.mode !== 'estimated') return false;
      if (hideSubagents && s.isSubagent) return false;
      if (dateFilter) {
        const persisted = this.state.sessions[s.sessionId];
        const daily = persisted?.latest.dailyBreakdowns;
        if (daily && Object.keys(daily).length > 0) {
          if (!((daily[dateFilter]?.totalTokens ?? 0) > 0)) return false;
        } else if (s.activeDates && s.activeDates.length > 0) {
          if (!s.activeDates.includes(dateFilter)) return false;
        } else if (s.lastModifiedMs > 0) {
          if (formatLocalDateKey(s.lastModifiedMs) !== dateFilter) return false;
        } else {
          return false;
        }
      }
      if (workspaceFilter) {
        if (workspaceFilter === '__none__') {
          if (s.workspaceUri) return false;
        } else if ((s.workspaceUri ?? '').toLowerCase() !== workspaceFilter) {
          return false;
        }
      }
      if (modelFilter) {
        const models = s.models ?? (s.primaryModel ? [s.primaryModel] : []);
        if (!models.some((m) => m.toLowerCase() === modelFilter)) {
          return false;
        }
      }
      if (query) {
        const haystack = [
          s.label,
          s.sessionId,
          s.workspaceName ?? '',
          s.primaryModel ?? '',
          ...(s.models ?? [])
        ].join(' ').toLowerCase();
        if (!haystack.includes(query)) {
          return false;
        }
      }
      return true;
    });

    const sorted = [...filtered].sort((a, b) => {
      const useRollup = viewMode === 'grouped';
      let diff = 0;
      if (sortKey === 'total') {
        const va = useRollup ? (a.rollupTokens ?? a.latest.totalTokens) : a.latest.totalTokens;
        const vb = useRollup ? (b.rollupTokens ?? b.latest.totalTokens) : b.latest.totalTokens;
        diff = va - vb;
      } else if (sortKey === 'cost') {
        const va = useRollup ? (a.rollupCostUsd ?? a.costUsd ?? 0) : (a.costUsd ?? 0);
        const vb = useRollup ? (b.rollupCostUsd ?? b.costUsd ?? 0) : (b.costUsd ?? 0);
        diff = va - vb;
      } else if (sortKey === 'messages') {
        diff = a.messageCount - b.messageCount;
      } else if (sortKey === 'delta') {
        diff = a.latestDelta.totalTokens - b.latestDelta.totalTokens;
      } else if (sortKey === 'cacheHit') {
        diff = (a.cacheHitRate ?? -1) - (b.cacheHitRate ?? -1);
      } else {
        diff = a.lastModifiedMs - b.lastModifiedMs;
      }
      return sortDesc ? -diff : diff;
    });

    const totalFiltered = sorted.length;
    const totalPages = Math.max(1, Math.ceil(totalFiltered / pageSize));
    const page = Math.max(1, Math.min(totalPages, Math.trunc(params.page ?? 1)));
    const start = (page - 1) * pageSize;

    return {
      items: sorted.slice(start, start + pageSize),
      totalFiltered,
      totalSessions: allSessions.length,
      page,
      pageSize,
      workspaceOptions: Array.from(wsCounts.entries())
        .map(([uri, meta]) => ({ uri, name: meta.name, count: meta.count }))
        .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)),
      modelOptions: Array.from(modelCounts.entries())
        .map(([model, count]) => ({ model, count }))
        .sort((a, b) => b.count - a.count || a.model.localeCompare(b.model))
    };
  }

  async refresh(options?: { skipExport?: boolean; force?: boolean; selectiveForce?: boolean; forceExport?: boolean }): Promise<void> {
    if (this.refreshInFlight) {
      await this.refreshInFlight;
      if (!options?.force) {
        this.log('Refresh coalesced with in-flight refresh.');
        return;
      }
    }

    const runPromise = this.performRefresh(options);
    this.refreshInFlight = runPromise;
    try {
      await runPromise;
    } finally {
      if (this.refreshInFlight === runPromise) {
        this.refreshInFlight = null;
      }
    }
  }

  private async performRefresh(options?: { skipExport?: boolean; force?: boolean; selectiveForce?: boolean; forceExport?: boolean }): Promise<void> {
    const config = this.configProvider();
    this.log(
      `Refresh requested: force=${options?.force === true} forceExport=${options?.forceExport === true} selectiveForce=${options?.selectiveForce === true} skipExport=${options?.skipExport === true}.`
    );

    if (!options?.force) {
      const cooldownThresholdMs = config.pollIntervalMs * 0.8;
      if (
        this.state.lastPollAt
        && Date.now() - this.state.lastPollAt < cooldownThresholdMs
        && Object.keys(this.state.sessions).length > 0
      ) {
        this.log(
          `Refresh reused in-memory state: lastPollAt=${this.state.lastPollAt} ageMs=${Date.now() - this.state.lastPollAt} thresholdMs=${cooldownThresholdMs}.`
        );
        this.lastError = undefined;
        this.emit();
        return;
      }

      const freshState = normalizePersistedState(await this.store.load());
      if (freshState.lastPollAt && Date.now() - freshState.lastPollAt < cooldownThresholdMs) {
        this.log(
          `Refresh reused persisted state: lastPollAt=${freshState.lastPollAt} ageMs=${Date.now() - freshState.lastPollAt} thresholdMs=${cooldownThresholdMs}.`
        );
        this.state = freshState;
        this.lastPersistedPollAt = freshState.lastPollAt;
        await this.refreshDiskStats();
        this.bumpStateVersion();
        this.lastError = undefined; // Clear stale errors on successful cooldown
        this.emit();
        return;
      }
    }

    const lock = PollLock.forRefresh(config.sessionRoot);
    if (!await lock.tryAcquire()) {
      this.log('Refresh skipped: another instance holds the lock.');
      return;
    }

    this.running = true;
    this.emit();

      try {
        const parser = this.parserFactory(config);
        const artifactStore = config.useRpcExport ? new RpcArtifactStore(config.sessionRoot) : undefined;
        await this.refreshPricing();
        const scanResult = normalizeScanResult(await this.scanner.scan(config.sessionRoot), config.sessionRoot);
        if (!scanResult.complete) {
          this.lastError = scanResult.error ?? 'Session scan did not complete.';
          return;
        }

        // Acquire export lock to prevent race with exportNow()
        const exportLock = PollLock.forExport(config.sessionRoot);
        let manifests = new Map<string, RpcArtifactManifest>();
        if (!options?.skipExport && artifactStore) {
          if (!await exportLock.tryAcquire()) {
            this.log('Export skipped in refresh: another instance holds the lock.');
          } else {
            try {
              manifests = (await new TrajectoryExporter(config, artifactStore, (message) => this.log(message)).exportChangedSessions(
                scanResult.sessions,
                { force: options?.forceExport === true, selectiveForce: options?.selectiveForce === true }
              )).manifests;
            } finally {
              await exportLock.release();
            }
          }
        }
        const artifactManifests = manifests;

        const capturedAt = Date.now();
        const previousSessions = this.state.sessions;
        const nextSessions: PersistedState['sessions'] = { ...previousSessions };
        const seenIds = new Set<string>();
        const activeCandidateIds = new Set<string>();
        const snapshotLimit = Math.max(1, Math.min(config.historyLimit, DEFAULT_PERSISTED_SNAPSHOT_LIMIT));
        let filesystemFallbackCandidates = 0;
        let hasSessionMutation = this.hadLoadSanitization;

        // Pre-resolve parse plans with bounded concurrency (16) to eliminate serial manifest/stat bottlenecks
        const parsePlans = new Array<Awaited<ReturnType<typeof resolveParsePlan>>>(scanResult.sessions.length);
        const PLAN_CONCURRENCY = 16;
        const planWorkerCount = Math.max(1, Math.min(PLAN_CONCURRENCY, scanResult.sessions.length));
        let planCursor = 0;
        const planWorkers = Array.from({ length: planWorkerCount }, async () => {
          while (planCursor < scanResult.sessions.length) {
            const idx = planCursor;
            planCursor += 1;
            const candidate = scanResult.sessions[idx];
            parsePlans[idx] = await resolveParsePlan(candidate, artifactStore, artifactManifests.get(candidate.sessionId));
          }
        });
        await Promise.all(planWorkers);

        for (let i = 0; i < scanResult.sessions.length; i += 1) {
          const candidate = scanResult.sessions[i];
          const parsePlan = parsePlans[i];
          seenIds.add(candidate.sessionId);
          activeCandidateIds.add(candidate.sessionId);
          if (parsePlan.source !== 'rpc-artifact') {
            filesystemFallbackCandidates += 1;
            this.log(`Refresh falling back to filesystem session=${candidate.sessionId}.`);
          }
          const previous = previousSessions[candidate.sessionId];

          if (
            previous
            && previous.signature === parsePlan.analysisSignature
            && hasPricingBreakdown(previous.latest)
            && hasDailyModelBreakdowns(previous.latest)
          ) {
            this.log(`Refresh reused cached session=${candidate.sessionId} total=${previous.latest.totalTokens}.`);
            if (previous.lifecycle.status !== 'active') {
              nextSessions[candidate.sessionId] = {
                ...previous,
                lifecycle: createActiveLifecycle(capturedAt)
              };
              hasSessionMutation = true;
            }
            continue;
          }
          hasSessionMutation = true;
          const latest = await parser.parse(parsePlan);
          // 安全防护：仅当原本有有效 reported 数据而本次因故障退化为 0 或估算模式时保留历史数据
          let effectiveLatest = latest;
          if (
            previous
            && previous.latest.mode === 'reported'
            && previous.latest.totalTokens > 0
            && (latest.totalTokens === 0 || latest.mode === 'estimated')
          ) {
            this.log(
              `Refresh guard: session=${candidate.sessionId} retained reported previous=${previous.latest.totalTokens} parsed=${latest.totalTokens} mode=${latest.mode}.`
            );
            effectiveLatest = previous.latest;
          }
          // Defer snapshot delta calculation until AFTER deduplicateSessionsIncremental() so deltas compare deduped totals
          nextSessions[candidate.sessionId] = {
            signature: parsePlan.analysisSignature,
            latest: effectiveLatest,
            snapshots: previous?.snapshots ?? [],
            lifecycle: createActiveLifecycle(capturedAt)
          };
      }

        // 确保所有归档会话（包括仅存于 rpc-cache 或归档文件中的历史会话）也被纳入最新解析与统计
        const cacheRoot = path.join(config.sessionRoot, '.token-monitor', 'rpc-cache', 'v1');
        try {
          const cacheDirs = await fsp.readdir(cacheRoot, { withFileTypes: true });
          for (const entry of cacheDirs) {
            if (!entry.isDirectory() || seenIds.has(entry.name)) {
              continue;
            }
            const archivedId = entry.name;
            const existing = nextSessions[archivedId];
            if (existing && hasDailyModelBreakdowns(existing.latest)) {
              if (existing.lifecycle.status !== 'archived') {
                nextSessions[archivedId] = archivePersistedSession(existing, existing.lifecycle.archivedAt ?? capturedAt);
                hasSessionMutation = true;
              }
              seenIds.add(archivedId);
              continue;
            }
            const usagePath = path.join(cacheRoot, archivedId, 'usage.jsonl');
            const stepsPath = path.join(cacheRoot, archivedId, 'steps.jsonl');
            const manifest = artifactStore ? await artifactStore.loadManifest(archivedId) : null;
            const tokenFilePaths: string[] = [];
            try {
              const uStat = await fsp.stat(usagePath);
              if (uStat.isFile() && uStat.size > 0) tokenFilePaths.push(usagePath);
            } catch {}
            try {
              const sStat = await fsp.stat(stepsPath);
              if (sStat.isFile() && sStat.size > 0) tokenFilePaths.push(stepsPath);
            } catch {}
            if (tokenFilePaths.length === 0) {
              continue;
            }
            hasSessionMutation = true;
            const lastMod = manifest?.serverLastModifiedMs ?? existing?.latest.lastModifiedMs ?? capturedAt;
            const parsedArchived = await parser.parse({
              sessionId: archivedId,
              sessionDir: path.join(config.sessionRoot, 'brain', archivedId),
              labelHint: existing?.latest.label ?? archivedId,
              lastModifiedMs: lastMod,
              tokenFilePaths,
              analysisSignature: manifest?.artifactHash ?? 'archived',
              source: 'rpc-artifact'
            });
            const effectiveArchived = existing && existing.latest.mode === 'reported' && parsedArchived.totalTokens === 0
              ? existing.latest
              : parsedArchived;
            nextSessions[archivedId] = {
              signature: manifest?.artifactHash ?? existing?.signature ?? 'archived',
              latest: effectiveArchived,
              snapshots: existing?.snapshots ?? [this.calculator.calculate(undefined, effectiveArchived, lastMod)],
              lifecycle: existing?.lifecycle.status === 'archived'
                ? existing.lifecycle
                : { status: 'archived', lastSeenAt: lastMod, archivedAt: existing?.lifecycle.archivedAt ?? capturedAt }
            };
            seenIds.add(archivedId);
          }
        } catch {
        }

        for (const sessionId of Object.keys(nextSessions)) {
          if (!seenIds.has(sessionId) && nextSessions[sessionId].lifecycle.status !== 'archived') {
            nextSessions[sessionId] = archivePersistedSession(nextSessions[sessionId], capturedAt);
            hasSessionMutation = true;
          }
        }

        // 增量跨会话克隆去重 + 撤回历史分支补齐 + 每日真实日期核算
        const dedupResult = await deduplicateSessionsIncremental(nextSessions, config.sessionRoot);
        this.log(
          `Refresh dedup: dirty=${dedupResult.dirtyCount} recomputed=${dedupResult.recomputedCount} total=${dedupResult.totalSessions} usedIndex=${dedupResult.usedIndex}.`
        );

        // Post-dedup snapshot delta computation: ensures deltas are strictly derived from deduplicated & transcript-fused totals
        const finalizedSessions: PersistedState['sessions'] = { ...dedupResult.sessions };
        for (const sessionId of activeCandidateIds) {
          const finalSession = finalizedSessions[sessionId];
          if (!finalSession || finalSession.lifecycle.status !== 'active') {
            continue;
          }
          const previous = previousSessions[sessionId];
          const deltaSnapshot = this.calculator.calculate(previous, finalSession.latest, capturedAt);
          const hasPositiveDelta = hasAnyNonZeroTokens(deltaSnapshot);
          let nextSnapshots = finalSession.snapshots;

          if (!previous) {
            nextSnapshots = appendSnapshot(finalSession.snapshots, deltaSnapshot, snapshotLimit);
          } else if (hasPositiveDelta) {
            this.log(
              `Refresh net delta session=${sessionId} previousTotal=${previous.latest.totalTokens} latestTotal=${finalSession.latest.totalTokens} deltaTotal=${deltaSnapshot.totalTokens}.`
            );
            nextSnapshots = appendSnapshot(finalSession.snapshots, deltaSnapshot, snapshotLimit);
          } else {
            const lastSnapshot = finalSession.snapshots[finalSession.snapshots.length - 1];
            const needsDeltaReset = !lastSnapshot || hasAnyNonZeroTokens(lastSnapshot);
            if (needsDeltaReset) {
              nextSnapshots = appendSnapshot(
                finalSession.snapshots,
                emptySnapshotAt(finalSession.latest.mode, capturedAt),
                snapshotLimit
              );
            } else if (finalSession.snapshots.length > snapshotLimit) {
              nextSnapshots = finalSession.snapshots.slice(-snapshotLimit);
            }
          }

          if (nextSnapshots !== finalSession.snapshots) {
            finalizedSessions[sessionId] = {
              ...finalSession,
              snapshots: nextSnapshots
            };
            hasSessionMutation = true;
          }
        }

        if (filesystemFallbackCandidates > 0) {
          this.log(`Refresh used filesystem fallback for ${filesystemFallbackCandidates} session candidate(s).`);
        }

        const shouldPersistSilentHeartbeat = this.lastPersistedPollAt === 0
          || (capturedAt - this.lastPersistedPollAt >= TokenMonitorService.SILENT_POLL_PERSIST_INTERVAL_MS);

        const hasChanges = hasSessionMutation
          || dedupResult.dirtyCount > 0
          || dedupResult.recomputedCount > 0
          || this.state.lastPollAt === undefined;

        this.lastError = undefined;
        if (!hasChanges && !shouldPersistSilentHeartbeat) {
          this.state.lastPollAt = capturedAt;
          this.log(`Refresh zero-change short-circuit: skipped store.save() for ${dedupResult.totalSessions} session(s).`);
        } else {
          this.state = {
            lastPollAt: capturedAt,
            sessions: finalizedSessions
          };
          this.hadLoadSanitization = false;
          this.bumpStateVersion();
          this.log(`Refresh completed: trackedSessions=${Object.keys(finalizedSessions).length} capturedAt=${capturedAt}.`);
          await this.store.save(this.state);
          this.lastPersistedPollAt = capturedAt;
          await this.refreshDiskStats();
        }
    } catch (error) {
      const originalError = error instanceof Error ? error : new Error(String(error));
      this.lastError = sanitizeErrorMessage(originalError.message);
      console.error('[antigravity-token-monitor]', error);
    } finally {
      this.running = false;
      await lock.release();
      this.emit();
    }
  }

  requestManualRefresh(): void {
    if (this.manualRefreshTimer) {
      clearTimeout(this.manualRefreshTimer);
    }

    this.manualRefreshTimer = setTimeout(() => {
      this.manualRefreshTimer = null;
      void this.refreshNow();
    }, TokenMonitorService.MANUAL_REFRESH_DELAY_MS);
  }

  async refreshNow(): Promise<number> {
    const exportedCount = await this.runExportCycle({ force: false });
    await this.refresh({ skipExport: true, force: true });
    return exportedCount;
  }

  async exportNow(options?: { force?: boolean; selectiveForce?: boolean; refreshAfter?: boolean; forceRefresh?: boolean }): Promise<number> {
    const isForced = options?.force === true || options?.selectiveForce === true;
    const exportedCount = await this.runExportCycle({
      force: options?.force === true,
      selectiveForce: options?.selectiveForce === true
    });
    if (options?.refreshAfter !== false) {
      await this.refresh({
        skipExport: true,
        force: isForced || options?.forceRefresh === true || exportedCount > 0 || this.state.lastPollAt === undefined,
        selectiveForce: options?.selectiveForce === true
      });
    }
    return exportedCount;
  }

  restart(): void {
    this.stopTimer();
    this.stopExportTimer();
    this.stopWatchers();
    this.startTimer();
    this.startExportTimer();
    this.startWatchers();
    void this.exportNow({ force: false, refreshAfter: true });
  }

  async resetCache(): Promise<number> {
    if (this.refreshInFlight) {
      await this.refreshInFlight.catch(() => {});
    }

    const config = this.configProvider();
    const exportLock = PollLock.forExport(config.sessionRoot);
    const lockAcquired = await exportLock.tryAcquire();
    let clearedCount = 0;
    try {
      const artifactStore = new RpcArtifactStore(config.sessionRoot);
      clearedCount = await artifactStore.clearAll();
      await clearDedupIndex(config.sessionRoot);

      // 인메모리 상태及磁盘归档分片一并彻底清空
      this.state = { sessions: {} };
      this.bumpStateVersion();
      await this.store.clearAll();
      this.lastExportAt = undefined;
      this.lastExportedCount = 0;
      this.lastError = undefined;
      this.lastExportError = undefined;
      this.emit();
    } finally {
      if (lockAcquired) {
        await exportLock.release();
      }
    }

    // 从头重新 Export + Refresh
    await this.exportNow({ force: true, refreshAfter: true });

    return clearedCount;
  }

  dispose(): void {
    this.stopTimer();
    this.stopExportTimer();
    this.stopWatchers();
    if (this.watchDebounceTimer) {
      clearTimeout(this.watchDebounceTimer);
      this.watchDebounceTimer = null;
    }
    if (this.manualRefreshTimer) {
      clearTimeout(this.manualRefreshTimer);
      this.manualRefreshTimer = null;
    }
    if (this.emitTimer) {
      clearTimeout(this.emitTimer);
      this.emitTimer = null;
    }
    this.listeners.clear();
  }

  private startTimer(): void {
    this.stopTimer(); // Prevent interval accumulation on re-init
    const { pollIntervalMs } = this.configProvider();
    this.timer = setInterval(() => {
      void this.exportNow({ force: false, refreshAfter: true });
    }, pollIntervalMs);
  }

  private startWatchers(): void {
    this.stopWatchers();
    const { sessionRoot } = this.configProvider();
    const watchTargets = [
      path.join(sessionRoot, 'conversations'),
      path.join(sessionRoot, 'brain')
    ];

    for (const dirPath of watchTargets) {
      try {
        if (!fs.existsSync(dirPath)) {
          continue;
        }
        const isBrainDir = dirPath === path.join(sessionRoot, 'brain');
        const watcher = fs.watch(dirPath, { persistent: false }, (_eventType, filename) => {
          if (typeof filename !== 'string' || !filename) {
            return;
          }
          if (!isBrainDir) {
            if (/\.(db|db-wal|pb)$/i.test(filename)) {
              this.scheduleWatchRefresh();
            }
          } else if (/(?:^|[\\/])(transcript\.jsonl|task\.md|implementation_plan\.md|walkthrough\.md)$/i.test(filename)) {
            this.scheduleWatchRefresh();
          }
        });
        watcher.on('error', () => {});
        this.watchers.push(watcher);
      } catch {
      }
    }
  }

  private stopWatchers(): void {
    for (const watcher of this.watchers) {
      try {
        watcher.close();
      } catch {
      }
    }
    this.watchers = [];
  }

  private scheduleWatchRefresh(): void {
    if (this.watchDebounceTimer) {
      clearTimeout(this.watchDebounceTimer);
    }
    this.watchDebounceTimer = setTimeout(() => {
      this.watchDebounceTimer = null;
      void this.exportNow({ force: false, refreshAfter: true, forceRefresh: true });
    }, TokenMonitorService.WATCH_DEBOUNCE_MS);
  }

  private startExportTimer(): void {
    this.stopExportTimer(); // Prevent interval accumulation on re-init
    const { useRpcExport, rpcExportIntervalMs } = this.configProvider();
    if (!useRpcExport) {
      return;
    }

    this.exportTimer = setInterval(() => {
      void this.exportNow({ force: false, refreshAfter: true });
    }, rpcExportIntervalMs);
    this.log(`Scheduled background export every ${rpcExportIntervalMs}ms.`);
  }

  private stopTimer(): void {
    if (!this.timer) {
      return;
    }

    clearInterval(this.timer);
    this.timer = null;
  }

  private stopExportTimer(): void {
    if (!this.exportTimer) {
      return;
    }

    clearInterval(this.exportTimer);
    this.exportTimer = null;
  }

  private async runExportCycle(options?: { force?: boolean; selectiveForce?: boolean }): Promise<number> {
    if (this.exportRunning) {
      this.log('Export skipped: service export is already running.');
      return 0;
    }

    const config = this.configProvider();
    if (!config.useRpcExport) {
      this.log('Export skipped: RPC export is disabled.');
      return 0;
    }

    this.log(`Export requested: force=${options?.force === true} selectiveForce=${options?.selectiveForce === true}.`);

    const exportLock = PollLock.forExport(config.sessionRoot);
    if (!await exportLock.tryAcquire()) {
      this.log('Export skipped: another instance holds the lock.');
      return 0;
    }

    this.exportRunning = true;
    this.emit();
    try {
      const scanResult = normalizeScanResult(await this.scanner.scan(config.sessionRoot), config.sessionRoot);
      if (!scanResult.complete) {
        this.lastExportError = scanResult.error ?? 'Session scan did not complete.';
        this.log(`Export skipped: ${this.lastExportError}`);
        return 0;
      }

      const artifactStore = new RpcArtifactStore(config.sessionRoot);
      const exportResult = await new TrajectoryExporter(config, artifactStore, (message) => this.log(message)).exportChangedSessions(
        scanResult.sessions,
        { force: options?.force === true, selectiveForce: options?.selectiveForce === true }
      );
      this.lastExportAt = Date.now();
      this.lastExportedCount = exportResult.exportedCount;
      this.lastExportError = undefined;
      this.log(`Export finished: ${exportResult.exportedCount} session(s) exported${options?.force ? ' (forced)' : ''}.`);
      return exportResult.exportedCount;
    } catch (error) {
      this.lastExportError = error instanceof Error ? error.message : 'Failed to export RPC artifacts.';
      this.log(`Export failed: ${this.lastExportError}`);
      console.error('[antigravity-token-monitor]', error);
      return 0;
    } finally {
      this.exportRunning = false;
      await exportLock.release();
      this.emit();
    }
  }

  private log(message: string): void {
    if (!this.configProvider().debug) {
      return;
    }

    this.logger.appendLine(`[${new Date().toISOString()}] ${message}`);
  }

  private async refreshPricing(): Promise<void> {
    try {
      const nextSnapshot = await this.pricingCatalog.getSnapshot();
      const prevUpdatedAt = this.pricingState.snapshot?.fetchedAt;
      const changed = prevUpdatedAt !== nextSnapshot.fetchedAt || this.pricingState.error !== undefined;
      this.pricingState = {
        snapshot: nextSnapshot,
        error: undefined
      };
      if (changed) {
        this.bumpStateVersion();
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to refresh LiteLLM pricing data.';
      const changed = this.pricingState.error !== message;
      this.pricingState = {
        snapshot: this.pricingState.snapshot,
        error: message
      };
      if (changed) {
        this.bumpStateVersion();
      }
      this.log(message);
    }
  }

  private emit(): void {
    if (this.listeners.size === 0) {
      return;
    }

    this.pendingEmit = true;
    if (this.emitTimer) {
      return;
    }

    this.emitTimer = setTimeout(() => {
      this.emitTimer = null;
      if (!this.pendingEmit || this.listeners.size === 0) {
        this.pendingEmit = false;
        return;
      }

      this.pendingEmit = false;
      const payload = this.getDashboardState();
      for (const listener of this.listeners) {
        listener(payload);
      }
    }, TokenMonitorService.EMIT_DEBOUNCE_MS);
  }
}

function appendSnapshot(existing: SessionSnapshot[], next: SessionSnapshot, historyLimit: number): SessionSnapshot[] {
  const previous = existing[existing.length - 1];
  if (
    previous
    && previous.totalTokens === next.totalTokens
    && previous.inputTokens === next.inputTokens
    && previous.outputTokens === next.outputTokens
    && previous.cacheReadTokens === next.cacheReadTokens
    && previous.cacheWriteTokens === next.cacheWriteTokens
    && previous.reasoningTokens === next.reasoningTokens
  ) {
    return existing;
  }

  return [...existing, next].slice(-historyLimit);
}

function computePromptCacheHitRate(inputTokens: number, cacheReadTokens: number): number {
  const denom = Math.max(0, inputTokens) + Math.max(0, cacheReadTokens);
  if (denom <= 0) {
    return 0;
  }
  return Number(((Math.max(0, cacheReadTokens) / denom) * 100).toFixed(1));
}

function toDashboardSession(
  session: PersistedSessionState,
  summariesIndex: ConversationSummariesIndex,
  avgCostPerToken: number,
  resolvePricing: (model: string) => ReturnType<LiteLlmPricingCatalog['resolveModelPricing']>
): DashboardSession {
  const latest = session.latest;
  const source = latest.source ?? 'filesystem';
  const latestDelta = currentLatestDelta(session);
  const { label, meta } = resolveConversationLabel(latest.label, latest.sessionId, summariesIndex);

  const modelTokenEntries = new Map<string, number>();
  let costUsd = 0;
  let hasPricedBreakdown = false;

  if (latest.modelBreakdowns && Object.keys(latest.modelBreakdowns).length > 0) {
    for (const [rawModel, mb] of Object.entries(latest.modelBreakdowns)) {
      if (mb.totalTokens <= 0) continue;
      const canonical = canonicalizeModelId(rawModel);
      modelTokenEntries.set(canonical, (modelTokenEntries.get(canonical) ?? 0) + mb.totalTokens);
      const pricing = resolvePricing(canonical);
      const costRes = calculateModelCost(mb, pricing, '');
      if (costRes.pricingStatus === 'priced' && costRes.costUsd !== undefined) {
        costUsd += costRes.costUsd;
        hasPricedBreakdown = true;
      } else if (avgCostPerToken > 0) {
        costUsd += mb.totalTokens * avgCostPerToken;
      }
    }
  } else if (latest.modelTotals && Object.keys(latest.modelTotals).length > 0) {
    for (const [rawModel, tok] of Object.entries(latest.modelTotals)) {
      if (tok <= 0) continue;
      const canonical = canonicalizeModelId(rawModel);
      modelTokenEntries.set(canonical, (modelTokenEntries.get(canonical) ?? 0) + tok);
    }
  }

  if (!hasPricedBreakdown && costUsd === 0 && latest.totalTokens > 0 && avgCostPerToken > 0) {
    costUsd = latest.totalTokens * avgCostPerToken;
  }

  const sortedModels = Array.from(modelTokenEntries.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([model]) => model);

  let activeDates: string[] = [];
  if (latest.dailyBreakdowns && Object.keys(latest.dailyBreakdowns).length > 0) {
    activeDates = Object.entries(latest.dailyBreakdowns)
      .filter(([, day]) => (day?.totalTokens ?? 0) > 0)
      .map(([dateKey]) => dateKey)
      .sort();
  } else if (latest.totalTokens > 0 && latest.lastModifiedMs > 0) {
    activeDates = [formatLocalDateKey(latest.lastModifiedMs)];
  }

  return {
    sessionId: latest.sessionId,
    label,
    filePath: latest.filePath,
    lastModifiedMs: latest.lastModifiedMs,
    status: session.lifecycle.status,
    lastSeenAt: session.lifecycle.lastSeenAt,
    archivedAt: session.lifecycle.archivedAt,
    mode: latest.mode,
    source,
    messageCount: latest.messageCount ?? 0,
    latest: totalsOnly(latest),
    latestDelta: totalsOnly(latestDelta),
    recentTotals: session.snapshots.slice(-12).map((snapshot) => snapshot.totalTokens),
    snapshotCount: session.snapshots.length,
    costUsd: Number(costUsd.toFixed(6)),
    cacheHitRate: computePromptCacheHitRate(latest.inputTokens, latest.cacheReadTokens),
    primaryModel: sortedModels[0],
    models: sortedModels.slice(0, 5),
    ...(activeDates.length > 0 ? { activeDates } : {}),
    ...(meta?.workspaceUri ? { workspaceUri: meta.workspaceUri } : {}),
    ...(meta?.workspaceName ? { workspaceName: meta.workspaceName } : {}),
    ...(meta?.projectId ? { projectId: meta.projectId } : {}),
    ...(meta?.parentConversationId ? { parentSessionId: meta.parentConversationId } : {}),
    ...(meta?.isSubagent ? { isSubagent: true } : {}),
    ...(meta?.agentName ? { agentName: meta.agentName } : {}),
    ...(meta?.nestingDepth ? { nestingDepth: meta.nestingDepth } : {}),
    ...(meta?.hostStatus ? { hostStatus: meta.hostStatus } : {})
  };
}

function attachSubagentRollups(sessions: DashboardSession[]): void {
  const byId = new Map<string, DashboardSession>();
  for (const s of sessions) {
    byId.set(s.sessionId, s);
  }

  // 解析每个会话最顶层的祖先主会话
  const rootMap = new Map<string, string>();
  const resolveRootId = (sessionId: string): string => {
    const cached = rootMap.get(sessionId);
    if (cached) return cached;
    const visited = new Set<string>([sessionId]);
    let cursor = byId.get(sessionId);
    while (cursor?.parentSessionId && byId.has(cursor.parentSessionId) && !visited.has(cursor.parentSessionId)) {
      visited.add(cursor.parentSessionId);
      cursor = byId.get(cursor.parentSessionId);
    }
    const rootId = cursor?.sessionId ?? sessionId;
    rootMap.set(sessionId, rootId);
    return rootId;
  };

  const agg = new Map<string, { count: number; tokens: number; cost: number }>();
  for (const s of sessions) {
    const rootId = resolveRootId(s.sessionId);
    const entry = agg.get(rootId) ?? { count: 0, tokens: 0, cost: 0 };
    if (rootId !== s.sessionId) {
      entry.count += 1;
    }
    entry.tokens += s.latest.totalTokens;
    entry.cost += s.costUsd ?? 0;
    agg.set(rootId, entry);
  }

  for (const s of sessions) {
    const entry = agg.get(s.sessionId);
    if (entry && entry.count > 0) {
      s.subagentCount = entry.count;
      s.rollupTokens = entry.tokens;
      s.rollupCostUsd = Number(entry.cost.toFixed(6));
    }
  }
}

function buildWorkspaceUsage(sessions: DashboardSession[]): WorkspaceUsageBreakdown[] {
  const buckets = new Map<string, {
    workspaceUri: string;
    workspaceName: string;
    totalTokens: number;
    costUsd: number;
    sessionCount: number;
    topLevelSessionCount: number;
    subagentSessionCount: number;
    inputTokens: number;
    cacheReadTokens: number;
    lastModifiedMs: number;
  }>();

  for (const s of sessions) {
    if (!s.workspaceUri || !s.workspaceName) {
      continue;
    }
    const entry = buckets.get(s.workspaceUri) ?? {
      workspaceUri: s.workspaceUri,
      workspaceName: s.workspaceName,
      totalTokens: 0,
      costUsd: 0,
      sessionCount: 0,
      topLevelSessionCount: 0,
      subagentSessionCount: 0,
      inputTokens: 0,
      cacheReadTokens: 0,
      lastModifiedMs: 0
    };
    entry.totalTokens += s.latest.totalTokens;
    entry.costUsd += s.costUsd ?? 0;
    entry.sessionCount += 1;
    if (s.isSubagent) {
      entry.subagentSessionCount += 1;
    } else {
      entry.topLevelSessionCount += 1;
    }
    entry.inputTokens += s.latest.inputTokens;
    entry.cacheReadTokens += s.latest.cacheReadTokens;
    entry.lastModifiedMs = Math.max(entry.lastModifiedMs, s.lastModifiedMs);
    buckets.set(s.workspaceUri, entry);
  }

  return Array.from(buckets.values())
    .map((entry) => ({
      workspaceUri: entry.workspaceUri,
      workspaceName: entry.workspaceName,
      totalTokens: entry.totalTokens,
      costUsd: Number(entry.costUsd.toFixed(6)),
      sessionCount: entry.sessionCount,
      topLevelSessionCount: entry.topLevelSessionCount,
      subagentSessionCount: entry.subagentSessionCount,
      cacheHitRate: computePromptCacheHitRate(entry.inputTokens, entry.cacheReadTokens),
      lastModifiedMs: entry.lastModifiedMs
    }))
    .sort((a, b) => b.costUsd - a.costUsd || b.totalTokens - a.totalTokens);
}

function emptySnapshot(mode: TokenMode): SessionSnapshot {
  return emptySnapshotAt(mode, 0);
}

function emptySnapshotAt(mode: TokenMode, capturedAt: number): SessionSnapshot {
  return {
    capturedAt,
    mode,
    inputTokens: 0,
    outputTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    reasoningTokens: 0,
    totalTokens: 0
  };
}

function totalsOnly(value: SessionTotals | SessionSnapshot) {
  return {
    inputTokens: value.inputTokens,
    outputTokens: value.outputTokens,
    cacheReadTokens: value.cacheReadTokens,
    cacheWriteTokens: value.cacheWriteTokens,
    reasoningTokens: value.reasoningTokens,
    totalTokens: value.totalTokens
  };
}


/**
 * Sanitizes error messages to prevent internal path/info leakage in UI.
 */
function sanitizeErrorMessage(message: string): string {
  // Remove home directory paths and internal implementation details
  return message
    .replace(/\/Users\/[^\/]+/g, '***')
    .replace(/\/home\/[^\/]+/g, '***')
    .replace(/\/[a-zA-Z_.-]+\/[a-zA-Z_.-]+\/[a-zA-Z_.-]+/g, '***')
    .replace(/stack:.*/gi, '')
    .trim();
}

function hasPricingBreakdown(latest: SessionTotals): boolean {
  return latest.mode !== 'estimated' && latest.modelBreakdowns !== undefined;
}

function hasDailyModelBreakdowns(latest: SessionTotals): boolean {
  if (latest.dailyBreakdowns === undefined) {
    return false;
  }
  for (const day of Object.values(latest.dailyBreakdowns)) {
    if (day.totalTokens > 0 && !day.modelBreakdowns) {
      return false;
    }
  }
  return true;
}

function hasAnyNonZeroTokens(snapshot: Pick<SessionSnapshot, 'inputTokens' | 'outputTokens' | 'cacheReadTokens' | 'cacheWriteTokens' | 'reasoningTokens' | 'totalTokens'>): boolean {
  return (snapshot.totalTokens ?? 0) > 0
    || (snapshot.inputTokens ?? 0) > 0
    || (snapshot.outputTokens ?? 0) > 0
    || (snapshot.cacheReadTokens ?? 0) > 0
    || (snapshot.cacheWriteTokens ?? 0) > 0
    || (snapshot.reasoningTokens ?? 0) > 0;
}

function sanitizeSnapshots(
  snapshots: SessionSnapshot[] | undefined,
  latestTotalTokens: number,
  maxLimit: number
): { snapshots: SessionSnapshot[]; changed: boolean } {
  if (!Array.isArray(snapshots) || snapshots.length === 0) {
    return { snapshots: [], changed: !Array.isArray(snapshots) };
  }

  const cleaned: SessionSnapshot[] = [];
  let changed = false;

  for (const snap of snapshots) {
    const subTotal = (snap.inputTokens || 0)
      + (snap.outputTokens || 0)
      + (snap.cacheReadTokens || 0)
      + (snap.cacheWriteTokens || 0)
      + (snap.reasoningTokens || 0);

    // Drop corrupted zero-total snapshots with positive sub-fields (caused by pre-dedup diff drift)
    if ((snap.totalTokens || 0) === 0 && subTotal > 0) {
      changed = true;
      continue;
    }

    // Drop impossible spike deltas larger than the session's own deduplicated total
    if (latestTotalTokens > 0 && (snap.totalTokens || 0) > latestTotalTokens) {
      changed = true;
      continue;
    }

    const prev = cleaned[cleaned.length - 1];
    // Collapse consecutive all-zero snapshots (keep latest timestamp)
    if (prev && !hasAnyNonZeroTokens(prev) && !hasAnyNonZeroTokens(snap)) {
      cleaned[cleaned.length - 1] = snap;
      changed = true;
      continue;
    }

    cleaned.push(snap);
  }

  if (cleaned.length === 0 && snapshots.length > 0) {
    const last = snapshots[snapshots.length - 1];
    cleaned.push(emptySnapshotAt(last.mode, last.capturedAt));
    changed = true;
  }

  if (cleaned.length > maxLimit) {
    return { snapshots: cleaned.slice(-maxLimit), changed: true };
  }

  return { snapshots: cleaned, changed };
}

function normalizePersistedStateWithReport(state: PersistedState): { state: PersistedState; sanitized: boolean } {
  let sanitized = false;
  const normalizedSessions: Record<string, PersistedSessionState> = {};
  for (const [sessionId, session] of Object.entries(state.sessions)) {
    const res = normalizePersistedSessionWithReport(session);
    normalizedSessions[sessionId] = res.session;
    if (res.sanitized) {
      sanitized = true;
    }
  }
  return {
    state: {
      lastPollAt: state.lastPollAt,
      sessions: normalizedSessions
    },
    sanitized
  };
}

function normalizePersistedState(state: PersistedState): PersistedState {
  return normalizePersistedStateWithReport(state).state;
}

function normalizePersistedSessionWithReport(session: PersistedSessionState): { session: PersistedSessionState; sanitized: boolean } {
  const defaultLastSeenAt = session.latest && typeof session.latest.lastModifiedMs === 'number'
    ? session.latest.lastModifiedMs
    : Date.now();
  const latest = session.latest ?? {
    sessionId: 'unknown',
    inputTokens: 0,
    outputTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    reasoningTokens: 0,
    totalTokens: 0,
    lastModifiedMs: defaultLastSeenAt,
    mode: 'estimated' as const,
  };
  const { snapshots, changed } = sanitizeSnapshots(
    session.snapshots,
    latest.totalTokens ?? 0,
    DEFAULT_PERSISTED_SNAPSHOT_LIMIT
  );
  return {
    session: {
      ...session,
      latest,
      snapshots,
      lifecycle: session.lifecycle
        ? {
            status: session.lifecycle.status,
            lastSeenAt: session.lifecycle.lastSeenAt ?? defaultLastSeenAt,
            archivedAt: session.lifecycle.archivedAt,
          }
        : {
            status: 'active',
            lastSeenAt: defaultLastSeenAt,
          },
    },
    sanitized: changed
  };
}
function createActiveLifecycle(lastSeenAt: number): SessionLifecycle {
  return {
    status: 'active',
    lastSeenAt
  };
}

function activatePersistedSession(session: PersistedSessionState, lastSeenAt: number): PersistedSessionState {
  return {
    ...session,
    lifecycle: createActiveLifecycle(lastSeenAt)
  };
}

function reactivatePersistedSession(
  session: PersistedSessionState,
  lastSeenAt: number,
  historyLimit: number
): PersistedSessionState {
  if (session.lifecycle.status !== 'archived') {
    return activatePersistedSession(session, lastSeenAt);
  }

  return {
    ...session,
    snapshots: appendSnapshot(session.snapshots, emptySnapshotAt(session.latest.mode, lastSeenAt), historyLimit),
    lifecycle: createActiveLifecycle(lastSeenAt)
  };
}

function archivePersistedSession(session: PersistedSessionState, archivedAt: number): PersistedSessionState {
  if (session.lifecycle.status === 'archived') {
    return session;
  }

  return {
    ...session,
    lifecycle: {
      status: 'archived',
      lastSeenAt: session.lifecycle.lastSeenAt,
      archivedAt
    }
  };
}

function normalizeScanResult(
  scanResult: Awaited<ReturnType<SessionScanner['scan']>>,
  sessionRoot: string
) {
  if (scanResult.complete || !isMissingBrainDirectoryError(scanResult.error, sessionRoot)) {
    return scanResult;
  }

  return {
    sessions: [],
    complete: true,
    error: undefined
  };
}

function isMissingBrainDirectoryError(error: string | undefined, sessionRoot: string): boolean {
  const brainDir = path.join(sessionRoot, 'brain');
  return error?.includes('ENOENT') === true
    && error.includes(brainDir)
    && (error.includes('scandir') || error.includes('readdir'));
}

function compareDashboardSessions(a: ReturnType<typeof toDashboardSession>, b: ReturnType<typeof toDashboardSession>): number {
  if (a.status !== b.status) {
    return a.status === 'active' ? -1 : 1;
  }

  return b.lastModifiedMs - a.lastModifiedMs;
}

function currentLatestDelta(session: PersistedSessionState): SessionSnapshot {
  if (session.lifecycle.status === 'archived') {
    return emptySnapshot(session.latest.mode);
  }

  return session.snapshots[session.snapshots.length - 1] ?? emptySnapshot(session.latest.mode);
}

function buildDashboardAnalytics(
  sessions: Record<string, PersistedSessionState>,
  lastExportedCount: number,
  lastExportAt: number | undefined,
  pricingSnapshot?: LiteLlmPricingSnapshot,
  pricingError?: string,
  resolvePricing?: (model: string) => ReturnType<LiteLlmPricingCatalog['resolveModelPricing']>,
  _summariesIndex?: ConversationSummariesIndex
): { analytics: DashboardAnalytics; pricing: DashboardState['pricing']; avgCostPerToken: number } {
  const sourceBreakdown: Record<TokenSource, SourceBreakdown> = {
    filesystem: { source: 'filesystem', sessionCount: 0, changedSessionCount: 0, totalTokens: 0 },
    'rpc-artifact': { source: 'rpc-artifact', sessionCount: 0, changedSessionCount: 0, totalTokens: 0 }
  };

  const modeBreakdown: Record<TokenMode, ModeBreakdown> = {
    estimated: { mode: 'estimated', sessionCount: 0, changedSessionCount: 0, totalTokens: 0 },
    reported: { mode: 'reported', sessionCount: 0, changedSessionCount: 0, totalTokens: 0 }
  };

  const heatmapBuckets = new Map<string, BucketAccumulator>();
  const modelTotals = new Map<string, ModelAccumulator>();

  for (const persisted of Object.values(sessions)) {
    const source = persisted.latest.source ?? 'filesystem';
    const mode = persisted.latest.mode ?? 'estimated';
    const latest = persisted.latest;
    const hasRecentActivity = persisted.lifecycle.status === 'active' && currentLatestDelta(persisted).totalTokens > 0;

    sourceBreakdown[source].sessionCount += 1;
    sourceBreakdown[source].totalTokens += latest.totalTokens;
    if (hasRecentActivity) {
      sourceBreakdown[source].changedSessionCount += 1;
    }

    modeBreakdown[mode].sessionCount += 1;
    modeBreakdown[mode].totalTokens += latest.totalTokens;
    if (hasRecentActivity) {
      modeBreakdown[mode].changedSessionCount += 1;
    }

    if (latest.dailyBreakdowns && Object.keys(latest.dailyBreakdowns).length > 0) {
      for (const [dateKey, dayBreakdown] of Object.entries(latest.dailyBreakdowns)) {
        if (dayBreakdown.totalTokens <= 0) {
          continue;
        }
        accumulateHeatmapBucket(
          heatmapBuckets,
          dateKey,
          latest.sessionId,
          dayBreakdown,
          dayBreakdown.messageCount ?? 0,
          dayBreakdown.modelBreakdowns
        );
      }
    } else if (latest.totalTokens > 0) {
      const date = new Date(latest.lastModifiedMs);
      const dateKey = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
      accumulateHeatmapBucket(
        heatmapBuckets,
        dateKey,
        latest.sessionId,
        latest,
        latest.messageCount ?? 0,
        latest.modelBreakdowns
      );
    }

    if (persisted.latest.modelBreakdowns) {
      for (const [rawModel, breakdown] of Object.entries(persisted.latest.modelBreakdowns)) {
        const model = canonicalizeModelId(rawModel);
        const next = modelTotals.get(model) ?? emptyModelAccumulator();
        next.totalTokens += breakdown.totalTokens;
        next.sessionIds.add(persisted.latest.sessionId);
        next.breakdownAvailable = true;
        next.inputTokens += breakdown.inputTokens;
        next.outputTokens += breakdown.outputTokens;
        next.cacheReadTokens += breakdown.cacheReadTokens;
        next.cacheWriteTokens += breakdown.cacheWriteTokens;
        next.reasoningTokens += breakdown.reasoningTokens;
        modelTotals.set(model, next);
      }
    } else if (persisted.latest.modelTotals) {
      for (const [rawModel, total] of Object.entries(persisted.latest.modelTotals)) {
        if (total <= 0) {
          continue;
        }
        const model = canonicalizeModelId(rawModel);
        const next = modelTotals.get(model) ?? emptyModelAccumulator();
        next.totalTokens += total;
        next.sessionIds.add(persisted.latest.sessionId);
        modelTotals.set(model, next);
      }
    }
  }

  const sourceBreakdownValues = Object.values(sourceBreakdown);
  const modeBreakdownValues = Object.values(modeBreakdown);

  const activityHeatmap: ActivityHeatmapBin[] = [];
  const today = new Date();
  const baseYear = today.getFullYear();
  const baseMonth = today.getMonth();
  const baseDay = today.getDate();
  // Include data backwards from today to 180 days ago using DST-safe local calendar arithmetic
  for (let i = 180; i >= 0; i -= 1) {
    const d = new Date(baseYear, baseMonth, baseDay - i);
    const dateKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const bucket = heatmapBuckets.get(dateKey);
    activityHeatmap.push({
      date: dateKey,
      totalTokens: bucket?.totalTokens ?? 0,
      sessionCount: bucket?.sessionIds.size ?? 0,
      inputTokens: bucket?.inputTokens ?? 0,
      outputTokens: bucket?.outputTokens ?? 0,
      cacheReadTokens: bucket?.cacheReadTokens ?? 0,
      cacheWriteTokens: bucket?.cacheWriteTokens ?? 0,
      reasoningTokens: bucket?.reasoningTokens ?? 0,
      costUsd: bucket?.costUsd ?? 0,
      messageCount: bucket?.messageCount ?? 0
    });
  }

  const unavailableNote = pricingSnapshot ? '未匹配 LiteLLM 价格表' : pricingError ?? 'LiteLLM 定价数据不可用';
  const modelUsage = Array.from(modelTotals.entries())
    .map(([model, accumulator]): ModelUsageBreakdown => {
      const pricingEntry = resolvePricing?.(model);
      const costResult = calculateModelCost(
        accumulator.breakdownAvailable
          ? {
              inputTokens: accumulator.inputTokens,
              outputTokens: accumulator.outputTokens,
              cacheReadTokens: accumulator.cacheReadTokens,
              cacheWriteTokens: accumulator.cacheWriteTokens,
              reasoningTokens: accumulator.reasoningTokens,
              totalTokens: accumulator.totalTokens
            }
          : undefined,
        pricingEntry,
        unavailableNote
      );

      const inputUnit = pricingEntry?.input_cost_per_token ?? pricingEntry?.prompt_cost_per_token ?? 0;
      const cacheReadUnit = pricingEntry?.cache_read_input_token_cost ?? pricingEntry?.input_cost_per_token_cache_hit ?? inputUnit;
      const estimatedCacheSavingsUsd = accumulator.breakdownAvailable && inputUnit > cacheReadUnit
        ? Number((accumulator.cacheReadTokens * (inputUnit - cacheReadUnit)).toFixed(6))
        : 0;
      const effectiveUsdPer1M = costResult.costUsd !== undefined && accumulator.totalTokens > 0
        ? Number(((costResult.costUsd / accumulator.totalTokens) * 1_000_000).toFixed(4))
        : undefined;

      return {
        model,
        totalTokens: accumulator.totalTokens,
        sessionCount: accumulator.sessionIds.size,
        costUsd: costResult.costUsd,
        pricingStatus: costResult.pricingStatus,
        pricingNote: costResult.pricingNote,
        ...(accumulator.breakdownAvailable ? {
          inputTokens: accumulator.inputTokens,
          outputTokens: accumulator.outputTokens,
          cacheReadTokens: accumulator.cacheReadTokens,
          cacheWriteTokens: accumulator.cacheWriteTokens,
          reasoningTokens: accumulator.reasoningTokens,
          cacheHitRate: computePromptCacheHitRate(accumulator.inputTokens, accumulator.cacheReadTokens),
          effectiveUsdPer1M,
          estimatedCacheSavingsUsd
        } : {})
      };
    })
    .sort((a, b) => b.totalTokens - a.totalTokens);

  const missingModels = modelUsage
    .filter((entry) => entry.pricingStatus === 'unpriced')
    .map((entry) => entry.model);
  const totalCostUsd = modelUsage.reduce((sum, entry) => sum + (entry.costUsd ?? 0), 0);
  const pricedModelCount = modelUsage.length - missingModels.length;
  
  const totalDashboardTokens = Object.values(sessions).reduce((s, p) => s + p.latest.totalTokens, 0);
  const avgCostPerToken = totalDashboardTokens > 0 ? totalCostUsd / totalDashboardTokens : 0;

  for (const bin of activityHeatmap) {
    const bucket = heatmapBuckets.get(bin.date);
    if (!bucket || bin.totalTokens <= 0) {
      bin.costUsd = 0;
      continue;
    }

    if (bucket.modelBreakdowns.size === 0) {
      bin.costUsd = bin.totalTokens * avgCostPerToken;
      continue;
    }

    let dayCost = 0;
    let coveredTokens = 0;
    const modelEntries: Array<[string, number]> = [];
    for (const [model, mb] of bucket.modelBreakdowns.entries()) {
      coveredTokens += mb.totalTokens;
      modelEntries.push([model, mb.totalTokens]);
      const pricing = resolvePricing?.(model);
      const costResult = calculateModelCost(mb, pricing, unavailableNote);
      dayCost += costResult.costUsd ?? 0;
    }
    const uncoveredTokens = Math.max(0, bin.totalTokens - coveredTokens);
    bin.costUsd = dayCost + (uncoveredTokens * avgCostPerToken);

    if (modelEntries.length > 0) {
      modelEntries.sort((a, b) => b[1] - a[1]);
      bin.topModel = modelEntries[0][0];
      const topModelTokens: Record<string, number> = {};
      for (const [m, tok] of modelEntries.slice(0, 6)) {
        topModelTokens[m] = tok;
      }
      bin.modelTokens = topModelTokens;
    }
  }

  const pricing: DashboardState['pricing'] = {
    status: pricingError && !pricingSnapshot && pricedModelCount === 0
      ? 'error'
      : missingModels.length === 0
        ? (pricedModelCount > 0 ? 'ready' : 'unavailable')
        : pricedModelCount > 0
          ? 'partial'
          : 'unavailable',
    totalCostUsd,
    pricedModelCount,
    unpricedModelCount: missingModels.length,
    missingModels,
    lastUpdatedAt: pricingSnapshot?.fetchedAt,
    message: buildPricingMessage(pricingSnapshot, pricingError, pricedModelCount, missingModels.length)
  };

  const trackedSessions = Object.keys(sessions).length;
  const exportedSessions = sourceBreakdown['rpc-artifact'].sessionCount;
  const changedSessions = Object.values(sessions).filter(
    (persisted) => persisted.lifecycle.status === 'active' && currentLatestDelta(persisted).totalTokens > 0
  ).length;
  const rpcCoverage: RpcCoverageBreakdown = {
    trackedSessions,
    exportedSessions,
    skippedSessions: lastExportAt !== undefined ? Math.max(0, trackedSessions - lastExportedCount) : 0,
    changedSessions
  };

  return {
    analytics: {
      activityHeatmap,
      sourceBreakdown: sourceBreakdownValues,
      modeBreakdown: modeBreakdownValues,
      modelUsage,
      rpcCoverage
    },
    pricing,
    avgCostPerToken
  };
}

function accumulateHeatmapBucket(
  buckets: Map<string, BucketAccumulator>,
  dateKey: string,
  sessionId: string,
  totals: {
    totalTokens: number;
    inputTokens: number;
    outputTokens: number;
    cacheReadTokens: number;
    cacheWriteTokens: number;
    reasoningTokens: number;
  },
  messageCount: number,
  sourceModels?: Record<string, ModelTokenBreakdown>
): void {
  let bucket = buckets.get(dateKey);
  if (!bucket) {
    bucket = {
      totalTokens: 0,
      inputTokens: 0,
      outputTokens: 0,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      reasoningTokens: 0,
      costUsd: 0,
      messageCount: 0,
      sessionIds: new Set<string>(),
      modelBreakdowns: new Map<string, ModelTokenBreakdown>()
    };
    buckets.set(dateKey, bucket);
  }

  bucket.totalTokens += totals.totalTokens;
  bucket.inputTokens += totals.inputTokens;
  bucket.outputTokens += totals.outputTokens;
  bucket.cacheReadTokens += totals.cacheReadTokens;
  bucket.cacheWriteTokens += totals.cacheWriteTokens;
  bucket.reasoningTokens += totals.reasoningTokens;
  bucket.messageCount += messageCount;
  bucket.sessionIds.add(sessionId);

  if (sourceModels) {
    for (const [rawModel, mb] of Object.entries(sourceModels)) {
      if (mb.totalTokens <= 0) {
        continue;
      }
      const model = canonicalizeModelId(rawModel);
      const existing = bucket.modelBreakdowns.get(model) ?? {
        inputTokens: 0,
        outputTokens: 0,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
        reasoningTokens: 0,
        totalTokens: 0
      };
      existing.inputTokens += mb.inputTokens;
      existing.outputTokens += mb.outputTokens;
      existing.cacheReadTokens += mb.cacheReadTokens;
      existing.cacheWriteTokens += mb.cacheWriteTokens;
      existing.reasoningTokens += mb.reasoningTokens;
      existing.totalTokens += mb.totalTokens;
      bucket.modelBreakdowns.set(model, existing);
    }
  }
}

function emptyModelAccumulator(): ModelAccumulator {
  return {
    totalTokens: 0,
    sessionIds: new Set<string>(),
    breakdownAvailable: false,
    inputTokens: 0,
    outputTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    reasoningTokens: 0
  };
}

function buildPricingMessage(
  pricingSnapshot: LiteLlmPricingSnapshot | undefined,
  pricingError: string | undefined,
  pricedModelCount: number,
  missingModelCount: number
): string {
  if (pricingError && !pricingSnapshot) {
    if (pricedModelCount > 0) {
      return `远端 LiteLLM 拉取失败（${pricingError}），已使用内置兜底价格表估算 ${pricedModelCount} 种模型`;
    }
    return pricingError;
  }

  if (!pricingSnapshot) {
    if (pricedModelCount > 0) {
      return `已使用内置兜底价格表估算 ${pricedModelCount} 种模型`;
    }
    return 'LiteLLM pricing data has not been loaded yet.';
  }

  if (missingModelCount > 0) {
    return `已匹配 ${pricedModelCount} 种模型定价；${missingModelCount} 种未匹配`;
  }

  if (pricedModelCount === 0) {
    return '已加载 LiteLLM 定价，但暂无可定价的模型';
  }

  return `已成功加载 ${pricedModelCount} 种模型的 LiteLLM 定价`;
}
