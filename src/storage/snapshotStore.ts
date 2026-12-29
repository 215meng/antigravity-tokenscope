import * as fs from 'fs/promises';
import * as path from 'path';
import { formatLocalMonthKey } from '../core/usageSummary';
import { PersistedSessionState, PersistedState } from '../types';

const STATE_FILE_NAME = 'monitor-state.json';
const ARCHIVE_FILE_PREFIX = 'monitor-state.archive-';
const ARCHIVE_FILE_SUFFIX = '.json';
export const DEFAULT_PERSISTED_SNAPSHOT_LIMIT = 12;

export type StorageDiskStats = {
  stateFileBytes: number;
  archiveFileCount: number;
  archiveTotalBytes: number;
};

export class SnapshotStore {
  private savingPromise: Promise<void> | null = null;
  private pendingState: PersistedState | null = null;
  private clearRequested = false;
  private readonly savedArchiveDigestByMonth = new Map<string, string>();
  private readonly savedArchivedSessionToMonth = new Map<string, string>();
  private readonly savedArchiveFileStatByMonth = new Map<string, string>();
  constructor(private readonly storageDir: string) {}

  async load(): Promise<PersistedState> {
    const storageDir = this.getStorageDirectoryPath();
    try {
      await fs.mkdir(storageDir, { recursive: true });
      const activeState = await this.loadJsonFile(this.getStateFilePath());
      const archiveStates = await this.loadArchiveStates(storageDir);
      this.savedArchiveDigestByMonth.clear();
      this.savedArchivedSessionToMonth.clear();
      this.savedArchiveFileStatByMonth.clear();
      for (const archiveEntry of archiveStates) {
        this.savedArchiveDigestByMonth.set(
          archiveEntry.month,
          computeArchiveDigest(archiveEntry.state.sessions)
        );
        if (archiveEntry.fileStat) {
          this.savedArchiveFileStatByMonth.set(archiveEntry.month, archiveEntry.fileStat);
        }
        for (const sid of Object.keys(archiveEntry.state.sessions)) {
          this.savedArchivedSessionToMonth.set(sid, archiveEntry.month);
        }
      }

      return {
        lastPollAt: activeState?.lastPollAt,
        sessions: mergeSessionMaps([
          ...archiveStates.map((entry) => entry.state.sessions),
          activeState?.sessions ?? {}
        ])
      };
    } catch (error) {
      const fileError = error as NodeJS.ErrnoException;
      if (fileError.code === 'ENOENT') {
        return { sessions: {} };
      }

      console.warn('[antigravity-token-monitor] Failed to load state:', error);
      return { sessions: {} };
    }
  }

  async save(state: PersistedState): Promise<void> {
    this.pendingState = state;
    this.clearRequested = false;
    if (this.savingPromise) {
      await this.savingPromise;
      return;
    }

    this.savingPromise = (async () => {
      try {
        while (this.pendingState && !this.clearRequested) {
          const nextState = this.pendingState;
          this.pendingState = null;
          await this.performSave(nextState);
        }
      } finally {
        this.savingPromise = null;
      }
    })();

    await this.savingPromise;
  }

  async clearAll(): Promise<void> {
    this.clearRequested = true;
    this.pendingState = null;
    if (this.savingPromise) {
      await this.savingPromise.catch(() => {});
    }

    const storageDir = this.getStorageDirectoryPath();
    await fs.rm(this.getStateFilePath(), { force: true }).catch(() => {});
    const archiveFiles = await this.listArchiveFilePaths(storageDir).catch(() => []);
    await Promise.all(
      archiveFiles.map((filePath) => fs.rm(filePath, { force: true }).catch(() => {}))
    );

    this.savedArchiveDigestByMonth.clear();
    this.savedArchivedSessionToMonth.clear();
    this.savedArchiveFileStatByMonth.clear();
    this.clearRequested = false;
  }

  async getDiskStats(): Promise<StorageDiskStats> {
    const storageDir = this.getStorageDirectoryPath();
    let stateFileBytes = 0;
    try {
      const st = await fs.stat(this.getStateFilePath());
      if (st.isFile()) {
        stateFileBytes = st.size;
      }
    } catch {
      stateFileBytes = 0;
    }

    let archiveFileCount = 0;
    let archiveTotalBytes = 0;
    try {
      const archivePaths = await this.listArchiveFilePaths(storageDir);
      archiveFileCount = archivePaths.length;
      const stats = await Promise.all(archivePaths.map(async (filePath) => {
        try {
          const st = await fs.stat(filePath);
          return st.isFile() ? st.size : 0;
        } catch {
          return 0;
        }
      }));
      archiveTotalBytes = stats.reduce((sum, s) => sum + s, 0);
    } catch {
      // Ignore missing directory
    }

    return { stateFileBytes, archiveFileCount, archiveTotalBytes };
  }

  private async performSave(state: PersistedState): Promise<void> {
    const storageDir = this.getStorageDirectoryPath();
    await fs.mkdir(storageDir, { recursive: true });

    const activeSessions: PersistedState['sessions'] = {};
    const archivedByMonth = new Map<string, PersistedState['sessions']>();
    const archivedSessionTargetMonth = new Map<string, string>();

    for (const [sessionId, session] of Object.entries(state.sessions)) {
      const trimmedSession = trimSessionSnapshots(session, DEFAULT_PERSISTED_SNAPSHOT_LIMIT);
      if (trimmedSession.lifecycle.status === 'archived') {
        const archiveMonth = resolveArchiveMonth(trimmedSession);
        const bucket = archivedByMonth.get(archiveMonth) ?? {};
        bucket[sessionId] = trimmedSession;
        archivedByMonth.set(archiveMonth, bucket);
        archivedSessionTargetMonth.set(sessionId, archiveMonth);
        continue;
      }

      activeSessions[sessionId] = trimmedSession;
    }

    await writeAtomic(
      this.getStateFilePath(),
      JSON.stringify({ lastPollAt: state.lastPollAt, sessions: activeSessions })
    );

    const affectedOldMonths = new Set<string>();
    const reactivatedSessionIds: string[] = [];
    for (const activeId of Object.keys(activeSessions)) {
      const prevMonth = this.savedArchivedSessionToMonth.get(activeId);
      if (prevMonth) {
        affectedOldMonths.add(prevMonth);
        reactivatedSessionIds.push(activeId);
      }
    }
    for (const [archivedId, targetMonth] of archivedSessionTargetMonth.entries()) {
      const prevMonth = this.savedArchivedSessionToMonth.get(archivedId);
      if (prevMonth && prevMonth !== targetMonth) {
        affectedOldMonths.add(prevMonth);
      }
    }

    const expectedArchiveFiles = new Set<string>();
    for (const [archiveMonth, sessions] of archivedByMonth) {
      const filePath = this.getArchiveFilePath(archiveMonth);
      expectedArchiveFiles.add(filePath);
      const digest = computeArchiveDigest(sessions);
      const currentStat = await readFileStatKey(filePath);
      const cachedStat = this.savedArchiveFileStatByMonth.get(archiveMonth);
      if (
        !affectedOldMonths.has(archiveMonth)
        && this.savedArchiveDigestByMonth.get(archiveMonth) === digest
        && currentStat !== null
        && cachedStat === currentStat
      ) {
        continue;
      }

      // 合并磁盘上已有的归档数据，按最新修改时间保留较新记录
      const existingShard = await this.loadJsonFile(filePath);
      const mergedShard = mergeArchiveShardSessions(existingShard?.sessions, sessions);

      // 如果某个会话已重新激活为 active 或已迁往其他归档月份，则从当前分片剔除
      for (const sid of Object.keys(mergedShard)) {
        if (Object.prototype.hasOwnProperty.call(activeSessions, sid)) {
          delete mergedShard[sid];
          continue;
        }
        const targetMonth = archivedSessionTargetMonth.get(sid);
        if (targetMonth && targetMonth !== archiveMonth) {
          delete mergedShard[sid];
        }
      }

      if (Object.keys(mergedShard).length > 0) {
        const mergedDigest = computeArchiveDigest(mergedShard);
        if (existingShard?.sessions && computeArchiveDigest(existingShard.sessions) === mergedDigest) {
          this.savedArchiveDigestByMonth.set(archiveMonth, mergedDigest);
          if (currentStat) {
            this.savedArchiveFileStatByMonth.set(archiveMonth, currentStat);
          }
          for (const sid of Object.keys(mergedShard)) {
            this.savedArchivedSessionToMonth.set(sid, archiveMonth);
          }
          continue;
        }
        await writeAtomic(filePath, JSON.stringify({ sessions: mergedShard }));
        this.savedArchiveDigestByMonth.set(archiveMonth, mergedDigest);
        const writtenStat = await readFileStatKey(filePath);
        if (writtenStat) {
          this.savedArchiveFileStatByMonth.set(archiveMonth, writtenStat);
        }
        for (const sid of Object.keys(mergedShard)) {
          this.savedArchivedSessionToMonth.set(sid, archiveMonth);
        }
      } else {
        // 如果分片已完全被重新激活或迁移清空，才允许移除
        await fs.unlink(filePath).catch(() => {});
        this.savedArchiveDigestByMonth.delete(archiveMonth);
        this.savedArchiveFileStatByMonth.delete(archiveMonth);
      }
    }

    for (const activeId of reactivatedSessionIds) {
      this.savedArchivedSessionToMonth.delete(activeId);
    }

    const existingArchiveFiles = await this.listArchiveFilePaths(storageDir);
    // 清理旧分片中已激活或已迁往其他月份的会话副本；仅当分片彻底清空时才删除文件，绝不误删历史月份数据
    for (const filePath of existingArchiveFiles) {
      if (!expectedArchiveFiles.has(filePath)) {
        const archiveMonth = extractArchiveMonthFromPath(filePath);
        if (archiveMonth && !affectedOldMonths.has(archiveMonth) && this.savedArchiveDigestByMonth.has(archiveMonth)) {
          continue;
        }
        const shard = await this.loadJsonFile(filePath);
        const remaining: PersistedState['sessions'] = {};
        let removedAny = false;
        if (shard?.sessions) {
          for (const [sid, sess] of Object.entries(shard.sessions)) {
            const targetMonth = archivedSessionTargetMonth.get(sid);
            if (
              Object.prototype.hasOwnProperty.call(activeSessions, sid)
              || (targetMonth && targetMonth !== archiveMonth)
              || sess.lifecycle?.status !== 'archived'
            ) {
              removedAny = true;
              continue;
            }
            remaining[sid] = sess;
          }
        }
        const remainingIds = Object.keys(remaining);
        if (remainingIds.length === 0) {
          await fs.unlink(filePath).catch((err) => console.warn(`[Store] Failed to delete obsolete empty ${filePath}:`, err));
          if (archiveMonth) {
            this.savedArchiveDigestByMonth.delete(archiveMonth);
            this.savedArchiveFileStatByMonth.delete(archiveMonth);
          }
        } else if (removedAny) {
          await writeAtomic(filePath, JSON.stringify({ sessions: remaining }));
          if (archiveMonth) {
            this.savedArchiveDigestByMonth.set(archiveMonth, computeArchiveDigest(remaining));
            const writtenStat = await readFileStatKey(filePath);
            if (writtenStat) {
              this.savedArchiveFileStatByMonth.set(archiveMonth, writtenStat);
            }
          }
        }
      }
    }
  }

  private async loadArchiveStates(storageDir: string): Promise<Array<{ month: string; state: PersistedState; fileStat: string | null }>> {
    const filePaths = await this.listArchiveFilePaths(storageDir);
    const results: Array<{ month: string; state: PersistedState; fileStat: string | null }> = [];
    for (const filePath of filePaths) {
      try {
        const [state, fileStat] = await Promise.all([
          this.loadJsonFile(filePath),
          readFileStatKey(filePath)
        ]);
        const month = extractArchiveMonthFromPath(filePath);
        if (state && month) {
          results.push({ month, state, fileStat });
        }
      } catch (error) {
        console.warn(`[antigravity-token-monitor] Failed to load archive ${filePath}:`, error);
      }
    }
    return results;
  }

  private async loadJsonFile(filePath: string): Promise<PersistedState | undefined> {
    try {
      const raw = await fs.readFile(filePath, 'utf8');
      return JSON.parse(raw) as PersistedState;
    } catch (error) {
      const fileError = error as NodeJS.ErrnoException;
      if (fileError.code === 'ENOENT') {
        return undefined;
      }

      throw error;
    }
  }

  private async listArchiveFilePaths(storageDir: string): Promise<string[]> {
    const entries = await fs.readdir(storageDir, { withFileTypes: true });
    return entries
      .filter((entry) => entry.isFile() && entry.name.startsWith(ARCHIVE_FILE_PREFIX) && entry.name.endsWith(ARCHIVE_FILE_SUFFIX))
      .map((entry) => path.join(storageDir, entry.name))
      .sort();
  }

  private getArchiveFilePath(archiveMonth: string): string {
    return path.join(this.getStorageDirectoryPath(), `${ARCHIVE_FILE_PREFIX}${archiveMonth}${ARCHIVE_FILE_SUFFIX}`);
  }

  private getStorageDirectoryPath(): string {
    return this.storageDir;
  }

  private getStateFilePath(): string {
    return path.join(this.storageDir, STATE_FILE_NAME);
  }
}

function isRetryableRenameError(error: unknown): boolean {
  const code = (error as NodeJS.ErrnoException | null)?.code;
  return code === 'EBUSY' || code === 'EPERM' || code === 'EACCES';
}

async function writeAtomic(filePath: string, content: string): Promise<void> {
  const nonce = Math.random().toString(36).slice(2, 8);
  const tmpPath = `${filePath}.tmp.${process.pid}.${Date.now()}.${nonce}`;
  await fs.writeFile(tmpPath, content, 'utf8');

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

async function readFileStatKey(filePath: string): Promise<string | null> {
  try {
    const stat = await fs.stat(filePath);
    if (!stat.isFile()) {
      return null;
    }
    return `${stat.size}:${Math.trunc(stat.mtimeMs)}`;
  } catch {
    return null;
  }
}

function trimSessionSnapshots(session: PersistedSessionState, maxSnapshots: number): PersistedSessionState {
  if (!Array.isArray(session.snapshots) || session.snapshots.length <= maxSnapshots) {
    return session;
  }
  return {
    ...session,
    snapshots: session.snapshots.slice(-maxSnapshots)
  };
}

function getSessionFreshnessMs(session: PersistedSessionState): number {
  return Math.max(session.latest?.lastModifiedMs ?? 0, session.lifecycle?.lastSeenAt ?? 0);
}

function mergeArchiveShardSessions(
  existingSessions: Record<string, PersistedSessionState> | undefined,
  incomingSessions: Record<string, PersistedSessionState>
): Record<string, PersistedSessionState> {
  const merged: Record<string, PersistedSessionState> = { ...(existingSessions ?? {}) };
  for (const [sessionId, incoming] of Object.entries(incomingSessions)) {
    const existing = merged[sessionId];
    if (!existing || getSessionFreshnessMs(incoming) >= getSessionFreshnessMs(existing)) {
      merged[sessionId] = incoming;
    }
  }
  return merged;
}

function mergeSessionMaps(sessionMaps: Array<Record<string, PersistedSessionState>>): Record<string, PersistedSessionState> {
  return Object.assign({}, ...sessionMaps);
}

function extractArchiveMonthFromPath(filePath: string): string | undefined {
  const base = path.basename(filePath);
  if (!base.startsWith(ARCHIVE_FILE_PREFIX) || !base.endsWith(ARCHIVE_FILE_SUFFIX)) {
    return undefined;
  }
  return base.slice(ARCHIVE_FILE_PREFIX.length, -ARCHIVE_FILE_SUFFIX.length);
}

function computeArchiveDigest(sessions: Record<string, PersistedSessionState>): string {
  const sortedEntries = Object.keys(sessions)
    .sort()
    .map((id) => [id, sessions[id]] as const);
  return JSON.stringify(sortedEntries);
}

function resolveArchiveMonth(session: PersistedSessionState): string {
  const archivedAt = session.lifecycle.archivedAt ?? session.lifecycle.lastSeenAt;
  // Validate timestamp to prevent NaN-NaN paths; use local calendar month to align with daily/monthly stats
  if (!archivedAt || archivedAt <= 0) {
    console.warn(`[antigravity-token-monitor] Invalid archivedAt for session ${session.latest.sessionId}, using current month`);
    return formatLocalMonthKey(new Date());
  }
  const date = new Date(archivedAt);
  if (isNaN(date.getTime())) {
    console.warn(`[antigravity-token-monitor] Invalid date for session ${session.latest.sessionId}, using current month`);
    return formatLocalMonthKey(new Date());
  }
  return formatLocalMonthKey(date);
}
