export type TokenBreakdown = {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  reasoningTokens: number;
  totalTokens: number;
};

export type ModelTokenBreakdown = TokenBreakdown;

export type TokenMode = 'reported' | 'estimated';

export type TokenSource = 'filesystem' | 'rpc-artifact';

export type SessionScanCandidate = {
  sessionId: string;
  sessionDir: string;
  pbPath?: string;
  filePaths: string[];
  labelHint: string;
  lastModifiedMs: number;
  signature: string;
};

export type RpcArtifactManifest = {
  schemaVersion: 1;
  sessionId: string;
  serverLastModifiedMs?: number;
  stepCount?: number;
  artifactHash: string;
  exportedAt: number;
  failureCount: number;
  lastError?: string;
};

export type SessionParsePlan = {
  sessionId: string;
  sessionDir: string;
  labelHint: string;
  lastModifiedMs: number;
  tokenFilePaths: string[];
  analysisSignature: string;
  source: TokenSource;
};

export type SessionScanResult = {
  sessions: SessionScanCandidate[];
  complete: boolean;
  error?: string;
};

export type DailyTokenBreakdown = TokenBreakdown & {
  messageCount: number;
  modelBreakdowns?: Record<string, ModelTokenBreakdown>;
};

export type SessionTotals = TokenBreakdown & {
  sessionId: string;
  label: string;
  filePath: string;
  lastModifiedMs: number;
  mode: TokenMode;
  source: TokenSource;
  evidenceCount: number;
  messageCount?: number;
  modelTotals?: Record<string, number>;
  modelBreakdowns?: Record<string, ModelTokenBreakdown>;
  dailyBreakdowns?: Record<string, DailyTokenBreakdown>;
};

export type SessionSnapshot = TokenBreakdown & {
  capturedAt: number;
  mode: TokenMode;
};

export type SessionLifecycleStatus = 'active' | 'archived';

export type SessionLifecycle = {
  status: SessionLifecycleStatus;
  lastSeenAt: number;
  archivedAt?: number;
};

export type PersistedSessionState = {
  signature: string;
  latest: SessionTotals;
  snapshots: SessionSnapshot[];
  lifecycle: SessionLifecycle;
};

export type PersistedState = {
  lastPollAt?: number;
  sessions: Record<string, PersistedSessionState>;
};

export type DashboardSession = {
  sessionId: string;
  label: string;
  filePath: string;
  lastModifiedMs: number;
  status: SessionLifecycleStatus;
  lastSeenAt: number;
  archivedAt?: number;
  mode: TokenMode;
  source: TokenSource;
  messageCount: number;
  latest: TokenBreakdown;
  latestDelta: TokenBreakdown;
  recentTotals: number[];
  snapshotCount: number;
  // v1.5.0 optional enrichment fields
  costUsd?: number;
  cacheHitRate?: number;
  primaryModel?: string;
  models?: string[];
  workspaceUri?: string;
  workspaceName?: string;
  projectId?: string;
  parentSessionId?: string;
  isSubagent?: boolean;
  agentName?: string;
  nestingDepth?: number;
  hostStatus?: string;
  subagentCount?: number;
  rollupTokens?: number;
  rollupCostUsd?: number;
  activeDates?: string[];
};

export type ActivityHeatmapBin = {
  date: string;
  totalTokens: number;
  sessionCount: number;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  reasoningTokens: number;
  costUsd: number;
  messageCount: number;
  topModel?: string;
  modelTokens?: Record<string, number>;
};

export type SourceBreakdown = {
  source: TokenSource;
  sessionCount: number;
  changedSessionCount: number;
  totalTokens: number;
};

export type ModeBreakdown = {
  mode: TokenMode;
  sessionCount: number;
  changedSessionCount: number;
  totalTokens: number;
};

export type ModelUsageBreakdown = {
  model: string;
  totalTokens: number;
  sessionCount: number;
  costUsd?: number;
  pricingStatus: 'priced' | 'unpriced';
  pricingNote?: string;
  inputTokens?: number;
  outputTokens?: number;
  cacheReadTokens?: number;
  cacheWriteTokens?: number;
  reasoningTokens?: number;
  cacheHitRate?: number;
  effectiveUsdPer1M?: number;
  estimatedCacheSavingsUsd?: number;
};

export type WorkspaceUsageBreakdown = {
  workspaceUri: string;
  workspaceName: string;
  totalTokens: number;
  costUsd: number;
  sessionCount: number;
  topLevelSessionCount: number;
  subagentSessionCount: number;
  cacheHitRate: number;
  lastModifiedMs: number;
};

export type DashboardDiagnostics = {
  stateFileBytes?: number;
  dedupIndexBytes?: number;
  archiveFileCount?: number;
  titleCoveragePct?: number;
  totalSnapshots?: number;
  summariesDbAvailable?: boolean;
  pricingSource?: 'litellm' | 'baseline' | 'mixed' | 'unavailable';
};

export type DashboardPricingSummary = {
  status: 'ready' | 'partial' | 'unavailable' | 'error';
  totalCostUsd: number;
  pricedModelCount: number;
  unpricedModelCount: number;
  missingModels: string[];
  lastUpdatedAt?: number;
  message: string;
};

export type RpcCoverageBreakdown = {
  trackedSessions: number;
  exportedSessions: number;
  skippedSessions: number;
  changedSessions: number;
};

export type DashboardAnalytics = {
  activityHeatmap: ActivityHeatmapBin[];
  sourceBreakdown: SourceBreakdown[];
  modeBreakdown: ModeBreakdown[];
  modelUsage: ModelUsageBreakdown[];
  rpcCoverage: RpcCoverageBreakdown;
  workspaceUsage?: WorkspaceUsageBreakdown[];
};

export type DashboardState = {
  rootPath: string;
  config: {
    useRpcExport: boolean;
    exportStepsJsonl: boolean;
    pollIntervalMs: number;
  };
  lastPollAt?: number;
  syncStatus: 'idle' | 'running' | 'error';
  syncMessage: string;
  exportStatus: {
    status: 'idle' | 'running' | 'error';
    message: string;
    lastExportAt?: number;
    lastExportedCount: number;
  };
  sessions: DashboardSession[];
  summary: {
    sessionCount: number;
    activeSessionCount: number;
    archivedSessionCount: number;
    messageCount: number;
    changedSessionCount: number;
    totalTokens: number;
    estimatedSessionCount: number;
  };
  pricing: DashboardPricingSummary;
  analytics: DashboardAnalytics;
  diagnostics?: DashboardDiagnostics;
};

export type SessionQueryFilter = 'all' | 'active' | 'archived' | 'reported' | 'estimated';
export type SessionQuerySortKey = 'recent' | 'total' | 'cost' | 'messages' | 'delta' | 'cacheHit';
export type SessionQueryViewMode = 'flat' | 'grouped';

export type SessionQueryParams = {
  query?: string;
  filter?: SessionQueryFilter;
  workspace?: string;
  model?: string;
  date?: string;
  hideSubagents?: boolean;
  viewMode?: SessionQueryViewMode;
  sortKey?: SessionQuerySortKey;
  sortDesc?: boolean;
  page?: number;
  pageSize?: number;
};

export type SessionQueryResult = {
  items: DashboardSession[];
  totalFiltered: number;
  totalSessions: number;
  page: number;
  pageSize: number;
  workspaceOptions: Array<{ uri: string; name: string; count: number }>;
  modelOptions: Array<{ model: string; count: number }>;
};

export type WebviewToExtensionMessage =
  | { type: 'dashboard/ready' }
  | { type: 'dashboard/refresh' }
  | { type: 'dashboard/autoRefresh' }
  | { type: 'dashboard/exportAll' }
  | { type: 'dashboard/resetCache' };

export type ExtensionToWebviewMessage =
  | { type: 'dashboard/state'; payload: DashboardState }
  | { type: 'dashboard/error'; message: string };

export type SidebarToExtensionMessage =
  | { type: 'sidebar/ready' }
  | { type: 'sidebar/refresh' }
  | { type: 'sidebar/openDashboard' }
  | { type: 'sidebar/openSession'; sessionId: string };

export type ExtensionToSidebarMessage =
  | { type: 'sidebar/state'; payload: DashboardState }
  | { type: 'sidebar/error'; message: string };
