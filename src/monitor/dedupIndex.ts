import * as fs from 'fs/promises';
import * as path from 'path';
import type {
  DailyTokenBreakdown,
  ModelTokenBreakdown,
  PersistedSessionState,
  TokenMode
} from '../types';

export const DEDUP_INDEX_SCHEMA_VERSION = 2;

export type DedupRequestClaim = {
  requestId: string;
  isNative: boolean;
};

export type DedupedSessionSnapshot = {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  reasoningTokens: number;
  totalTokens: number;
  mode: TokenMode;
  evidenceCount: number;
  modelTotals: Record<string, number>;
  modelBreakdowns: Record<string, ModelTokenBreakdown>;
  dailyBreakdowns: Record<string, DailyTokenBreakdown>;
};

export type DedupSessionIndexEntry = {
  signature: string;
  lastModifiedMs: number;
  hasUsageFile: boolean;
  requestClaims: DedupRequestClaim[];
  /** `null` means checked with no artifact changes required (passthrough); object means deduplicated snapshot. */
  snapshot: DedupedSessionSnapshot | null;
};

export type DedupIndexFile = {
  schemaVersion: number;
  analysisSignatureVersion: string;
  timeZone: string;
  updatedAt: number;
  sessions: Record<string, DedupSessionIndexEntry>;
};

export type DedupIndexExpectedMeta = {
  analysisSignatureVersion?: string;
  timeZone?: string;
};

export type SessionArtifactSignature = {
  signature: string;
  hasUsageFile: boolean;
};

export function getDedupIndexPath(sessionRoot: string): string {
  return path.join(sessionRoot, '.token-monitor', 'dedup-index.v2.json');
}

export async function loadDedupIndex(
  sessionRoot: string,
  expectedMeta?: DedupIndexExpectedMeta
): Promise<DedupIndexFile | null> {
  const filePath = getDedupIndexPath(sessionRoot);
  try {
    const raw = await fs.readFile(filePath, 'utf8');
    const parsed = JSON.parse(raw) as Partial<DedupIndexFile> | null;
    if (
      !parsed
      || typeof parsed !== 'object'
      || parsed.schemaVersion !== DEDUP_INDEX_SCHEMA_VERSION
      || typeof parsed.analysisSignatureVersion !== 'string'
      || typeof parsed.timeZone !== 'string'
      || !parsed.sessions
      || typeof parsed.sessions !== 'object'
      || Array.isArray(parsed.sessions)
    ) {
      return null;
    }

    if (
      expectedMeta?.analysisSignatureVersion !== undefined
      && parsed.analysisSignatureVersion !== expectedMeta.analysisSignatureVersion
    ) {
      return null;
    }

    if (
      expectedMeta?.timeZone !== undefined
      && parsed.timeZone !== expectedMeta.timeZone
    ) {
      return null;
    }

    return {
      schemaVersion: DEDUP_INDEX_SCHEMA_VERSION,
      analysisSignatureVersion: parsed.analysisSignatureVersion,
      timeZone: parsed.timeZone,
      updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : 0,
      sessions: parsed.sessions
    };
  } catch {
    return null;
  }
}

function isRetryableRenameError(error: unknown): boolean {
  const code = (error as NodeJS.ErrnoException | null)?.code;
  return code === 'EBUSY' || code === 'EPERM' || code === 'EACCES';
}

export async function saveDedupIndex(sessionRoot: string, index: DedupIndexFile): Promise<void> {
  const filePath = getDedupIndexPath(sessionRoot);
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  const payload = JSON.stringify(index);
  const nonce = Math.random().toString(36).slice(2, 8);
  const tmpPath = `${filePath}.tmp.${process.pid}.${Date.now()}.${nonce}`;
  await fs.writeFile(tmpPath, payload, 'utf8');

  const retryDelaysMs = [30, 80, 150];
  try {
    for (let attempt = 0; attempt <= retryDelaysMs.length; attempt += 1) {
      try {
        await fs.rename(tmpPath, filePath);
        return;
      } catch (error) {
        if (attempt < retryDelaysMs.length && isRetryableRenameError(error)) {
          await new Promise((resolve) => setTimeout(resolve, retryDelaysMs[attempt]));
          continue;
        }
        throw error;
      }
    }
  } catch (error) {
    await fs.rm(tmpPath, { force: true }).catch(() => {});
    throw error;
  }
}

export async function clearDedupIndex(sessionRoot: string): Promise<void> {
  const v2Path = getDedupIndexPath(sessionRoot);
  const v1Path = path.join(sessionRoot, '.token-monitor', 'dedup-index.v1.json');
  await Promise.all([
    fs.rm(v2Path, { force: true }).catch(() => {}),
    fs.rm(v1Path, { force: true }).catch(() => {})
  ]);
}

async function statSignature(filePath: string): Promise<{ exists: boolean; sig: string }> {
  try {
    const stat = await fs.stat(filePath);
    if (!stat.isFile()) {
      return { exists: false, sig: '0:0' };
    }
    return {
      exists: stat.size > 0,
      sig: `${stat.size}:${Math.trunc(stat.mtimeMs)}`
    };
  } catch {
    return { exists: false, sig: '0:0' };
  }
}

function buildModelTotalsDigest(modelTotals: Record<string, number> | undefined): string {
  if (!modelTotals) {
    return '';
  }
  const keys = Object.keys(modelTotals).sort();
  if (keys.length === 0) {
    return '';
  }
  return keys.map((key) => `${key}:${modelTotals[key] ?? 0}`).join(',');
}

export async function computeSessionArtifactSignature(
  sessionRoot: string,
  sessionId: string,
  persistedLastModifiedMs: number,
  persistedSignature = '',
  modelTotalsDigest = ''
): Promise<SessionArtifactSignature> {
  const usagePath = path.join(sessionRoot, '.token-monitor', 'rpc-cache', 'v1', sessionId, 'usage.jsonl');
  const transcriptPath = path.join(sessionRoot, 'brain', sessionId, '.system_generated', 'logs', 'transcript.jsonl');
  const stepsPath = path.join(sessionRoot, '.token-monitor', 'rpc-cache', 'v1', sessionId, 'steps.jsonl');
  const dbPath = path.join(sessionRoot, 'conversations', `${sessionId}.db`);
  const walPath = path.join(sessionRoot, 'conversations', `${sessionId}.db-wal`);

  const [usageStat, transcriptStat, stepsStat, dbStat, walStat] = await Promise.all([
    statSignature(usagePath),
    statSignature(transcriptPath),
    statSignature(stepsPath),
    statSignature(dbPath),
    statSignature(walPath)
  ]);

  const normalizedMtime = Number.isFinite(persistedLastModifiedMs) ? persistedLastModifiedMs : 0;
  return {
    hasUsageFile: usageStat.exists,
    signature: `${normalizedMtime}|p=${persistedSignature}|m=${modelTotalsDigest}|u=${usageStat.sig}|t=${transcriptStat.sig}|s=${stepsStat.sig}|d=${dbStat.sig}|w=${walStat.sig}`
  };
}

export async function collectSessionSignatures(
  sessionRoot: string,
  sessions: Record<string, PersistedSessionState>,
  concurrency = 32
): Promise<Map<string, SessionArtifactSignature>> {
  const entries = Object.entries(sessions);
  const result = new Map<string, SessionArtifactSignature>();
  if (entries.length === 0) {
    return result;
  }

  const workerCount = Math.max(1, Math.min(concurrency, entries.length));
  let cursor = 0;

  const workers = Array.from({ length: workerCount }, async () => {
    while (cursor < entries.length) {
      const idx = cursor;
      cursor += 1;
      const [sessionId, persisted] = entries[idx];
      const sig = await computeSessionArtifactSignature(
        sessionRoot,
        sessionId,
        persisted.latest.lastModifiedMs || 0,
        persisted.signature ?? '',
        buildModelTotalsDigest(persisted.latest.modelTotals)
      );
      result.set(sessionId, sig);
    }
  });

  await Promise.all(workers);
  return result;
}
