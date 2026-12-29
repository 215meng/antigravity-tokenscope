import * as fs from 'fs/promises';
import type { Dirent, Stats } from 'fs';
import * as path from 'path';
import { createHash } from 'crypto';
import { SessionScanCandidate, SessionScanResult } from '../types';


const EXCLUDED_NAMES = new Set(['.ds_store', 'thumbs.db', 'transcript_full.jsonl']);
const EXCLUDED_BRAIN_DIRS = new Set(['tempmediastorage']);
const TEXT_EXTENSIONS = new Set(['.json', '.jsonl', '.md', '.txt', '.log', '.yaml', '.yml']);

export class SessionScanner {
  async scan(sessionRoot: string): Promise<SessionScanResult> {
    const brainDir = path.join(sessionRoot, 'brain');
    const conversationsDir = path.join(sessionRoot, 'conversations');
    const resolvedSessionRoot = await safeRealpath(sessionRoot) ?? path.resolve(sessionRoot);

    const [dirEntries, convEntries] = await Promise.all([
      safeReadDir(brainDir),
      safeReadDir(conversationsDir)
    ]);

    const brainMissingOnly = !dirEntries.ok && dirEntries.code === 'ENOENT';
    if (!dirEntries.ok && (!brainMissingOnly || !convEntries.ok)) {
      return { sessions: [], complete: false, error: dirEntries.error ?? `Failed to read ${brainDir}` };
    }

    const candidateIds = new Set<string>();
    const brainDirIds = new Set<string>();
    if (dirEntries.ok) {
      for (const entry of dirEntries.entries) {
        if (!entry.isDirectory() || EXCLUDED_BRAIN_DIRS.has(entry.name.toLowerCase())) {
          continue;
        }
        candidateIds.add(entry.name);
        brainDirIds.add(entry.name);
      }
    }

    if (convEntries.ok) {
      for (const entry of convEntries.entries) {
        if (!entry.isFile()) {
          continue;
        }
        const match = entry.name.match(/^(.+)\.(db|pb)$/i);
        if (match?.[1]) {
          candidateIds.add(match[1]);
        }
      }
    }

    const sessions: SessionScanCandidate[] = [];
    const candidateIdList = Array.from(candidateIds);
    const SCAN_CONCURRENCY = 16;
    const workerCount = Math.max(1, Math.min(SCAN_CONCURRENCY, candidateIdList.length));
    let cursor = 0;

    const scanSingleCandidate = async (sessionId: string): Promise<SessionScanCandidate | null> => {
      const sessionDir = path.join(brainDir, sessionId);
      const fileStatMap = new Map<string, Stats>();
      const filePaths: string[] = [];

      if (brainDirIds.has(sessionId)) {
        const collected = await collectFiles(sessionDir, resolvedSessionRoot);
        if (!collected.ok) {
          console.warn(`[Scanner] Skipping unreadable sessionDir ${sessionDir}: ${collected.error ?? 'unknown error'}`);
        } else {
          filePaths.push(...collected.files);
        }
      }

      const pbPath = path.join(conversationsDir, `${sessionId}.pb`);
      const dbPath = path.join(conversationsDir, `${sessionId}.db`);
      const walPath = path.join(conversationsDir, `${sessionId}.db-wal`);
      const [pbStat, dbStat, walStat] = await Promise.all([
        safeStat(pbPath),
        safeStat(dbPath),
        safeStat(walPath)
      ]);
      if (pbStat) {
        filePaths.push(pbPath);
        fileStatMap.set(pbPath, pbStat);
      }
      if (dbStat) {
        filePaths.push(dbPath);
        fileStatMap.set(dbPath, dbStat);
      }

      if (filePaths.length === 0) {
        return null;
      }

      filePaths.sort();

      let lastModifiedMs = 0;
      const signatureParts: string[] = [];
      for (const filePath of filePaths) {
        const stat = fileStatMap.get(filePath) ?? await safeStat(filePath);
        if (!stat) {
          continue;
        }

        const mtimeMs = Number(stat.mtimeMs);
        const size = Number(stat.size);
        lastModifiedMs = Math.max(lastModifiedMs, mtimeMs);
        signatureParts.push(`${filePath}:${size}:${Math.round(mtimeMs)}`);
      }

      if (walStat && Number(walStat.size) > 0) {
        const walMtimeMs = Number(walStat.mtimeMs);
        lastModifiedMs = Math.max(lastModifiedMs, walMtimeMs);
        signatureParts.push(`${walPath}:${Number(walStat.size)}:${Math.round(walMtimeMs)}`);
      }

      if (signatureParts.length === 0) {
        return null;
      }

      signatureParts.sort();
      return {
        sessionId,
        sessionDir,
        pbPath: pbStat ? pbPath : undefined,
        filePaths,
        labelHint: sessionId,
        lastModifiedMs,
        signature: createHash('sha1').update(signatureParts.join('|')).digest('hex')
      };
    };

    const workers = Array.from({ length: workerCount }, async () => {
      while (cursor < candidateIdList.length) {
        const idx = cursor;
        cursor += 1;
        const candidate = await scanSingleCandidate(candidateIdList[idx]);
        if (candidate) {
          sessions.push(candidate);
        }
      }
    });
    await Promise.all(workers);

    sessions.sort((a, b) => b.lastModifiedMs - a.lastModifiedMs);
    return { sessions, complete: true };
  }
}

async function collectFiles(dirPath: string, resolvedSessionRoot: string): Promise<{ ok: true; files: string[] } | { ok: false; error?: string }> {
  const files: string[] = [];
  const entries = await safeReadDir(dirPath);
  if (!entries.ok) {
    return { ok: false, error: entries.error };
  }

  for (const entry of entries.entries) {
    if (EXCLUDED_NAMES.has(entry.name.toLowerCase()) || entry.name.endsWith('~')) {
      continue;
    }

    const fullPath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      if (entry.name.toLowerCase() === 'chunks' && path.basename(dirPath).toLowerCase() === 'logs') {
        continue;
      }
      if (entry.isSymbolicLink()) {
        try {
          const realPath = await fs.realpath(fullPath);
          if (!isPathWithinRoot(realPath, resolvedSessionRoot)) {
            console.warn(`[Scanner] Symlink escapes sessionRoot: ${fullPath} -> ${realPath}`);
            continue;
          }
        } catch {}
      }

      const nested = await collectFiles(fullPath, resolvedSessionRoot);
      if (!nested.ok) {
        console.warn(`[Scanner] Skipping unreadable nested dir ${fullPath}: ${nested.error ?? 'unknown error'}`);
        continue;
      }

      files.push(...nested.files);
      continue;
    }

    if (!TEXT_EXTENSIONS.has(path.extname(entry.name).toLowerCase())) {
      continue;
    }

    if (entry.isSymbolicLink()) {
      try {
        const realPath = await fs.realpath(fullPath);
        if (!isPathWithinRoot(realPath, resolvedSessionRoot)) {
          console.warn(`[Scanner] Symlink escapes sessionRoot: ${fullPath} -> ${realPath}`);
          continue;
        }
      } catch {}
    }

    files.push(fullPath);
  }

  return { ok: true, files };
}

function isPathWithinRoot(targetPath: string, resolvedRoot: string): boolean {
  const normalizedTarget = process.platform === 'win32' ? path.resolve(targetPath).toLowerCase() : path.resolve(targetPath);
  const normalizedRoot = process.platform === 'win32' ? path.resolve(resolvedRoot).toLowerCase() : path.resolve(resolvedRoot);
  const rel = path.relative(normalizedRoot, normalizedTarget);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

async function safeRealpath(targetPath: string): Promise<string | undefined> {
  try {
    return await fs.realpath(targetPath);
  } catch {
    return undefined;
  }
}

async function safeReadDir(dirPath: string): Promise<{ ok: true; entries: Dirent[] } | { ok: false; error?: string; code?: string }> {
  try {
    return { ok: true, entries: await fs.readdir(dirPath, { withFileTypes: true }) };
  } catch (error) {
    const err = error as NodeJS.ErrnoException;
    return { ok: false, error: err instanceof Error ? err.message : undefined, code: err?.code };
  }
}

async function safeStat(filePath: string): Promise<Stats | null> {
  try {
    return await fs.stat(filePath);
  } catch {
    return null;
  }
}
