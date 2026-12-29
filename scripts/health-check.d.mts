export interface HealthCheckOptions {
  sessionRoot?: string;
  dataDir?: string | null;
  fullScan?: boolean;
}

export interface HealthCheckReport {
  elapsedMs: number;
  hasFailures: boolean;
  version: {
    consistent: boolean;
    repoVersion: string | null;
    installedVersion: string | null;
    installedMatchesRepo: boolean | null;
  };
  sessions: {
    dataDir: string;
    extraDataDirs: string[];
    lastPollAt: number | null;
    pollAgeHours: number | null;
    isPollStale: boolean;
    corruptFiles: Array<{ file: string; error: string }>;
    total: number;
    diskTotal: number;
    missingFromStateCount: number;
    active: number;
    archived: number;
    recent30d: number;
    recentReported: number;
    recentEstimated: number;
    recentRpc: number;
    recentFilesystem: number;
    estimatedRatioPct: number;
  };
  models: {
    distinctCanonicalModels: number;
    scannedUsageFiles: number;
    unmappedModels: Array<{ model: string; raw: string[]; tokens: number; sessions: number }>;
    unpricedBaselineModels: Array<{ model: string; tokens: number; recentTokens: number; sessions: number }>;
    unknownUsageFields: string[];
  };
  dedupIndex: {
    exists: boolean;
    versionFile: 'v1' | 'v2' | 'v3' | null;
    hasLegacyV2: boolean;
    hasLegacyV1: boolean;
    sizeBytes: number;
    indexedSessions: number;
    schemaVersion: number | null;
    corrupt: boolean;
    sizeMiB: number;
  };
  storage: {
    stateSizeMiB: number;
    totalSnapshots: number;
    summariesDbExists: boolean;
    summariesDbAvailable: boolean;
    summariesIndexedCount: number;
    activeUuidLabelCount: number;
    activeReadablePct: number;
    runtimeUuidLabelCount: number;
    runtimeReadablePct: number;
  };
}

export function runHealthCheck(options?: HealthCheckOptions): HealthCheckReport;
