export type VersionSnapshotEntry = {
  file: string;
  version: string;
};

export type VersionConsistencyResult = {
  ok: boolean;
  expectedVersion: string | null;
  entries: VersionSnapshotEntry[];
  mismatches?: VersionSnapshotEntry[];
  error?: string;
};

export type BumpVersionResult = {
  previousVersion: string;
  nextVersion: string;
  dryRun: boolean;
  updatedFiles: string[];
};

export function computeNextVersion(currentVersion: string, target: string): string;
export function readVersionSnapshot(rootDir?: string): VersionSnapshotEntry[];
export function checkVersionConsistency(rootDir?: string): VersionConsistencyResult;
export function bumpVersion(rootDir?: string, target?: string, options?: { dryRun?: boolean }): BumpVersionResult;
