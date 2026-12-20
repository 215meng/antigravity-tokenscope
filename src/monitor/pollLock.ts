import * as fs from 'fs/promises';
import * as path from 'path';

const STALE_THRESHOLD_MS = 5 * 60 * 1000;
const EMPTY_LOCK_GRACE_MS = 1500;
const MAX_RECOVER_ATTEMPTS = 3;

type LockPayload = {
  pid: number;
  acquiredAt: number;
  token?: string;
};

export class PollLock {
  private held = false;
  private holdToken: string | undefined;

  private constructor(private readonly lockPath: string) {}

  static forRefresh(sessionRoot: string): PollLock {
    return new PollLock(path.join(sessionRoot, '.token-monitor', 'refresh.lock'));
  }

  static forExport(sessionRoot: string): PollLock {
    return new PollLock(path.join(sessionRoot, '.token-monitor', 'export.lock'));
  }

  async tryAcquire(attempt = 0): Promise<boolean> {
    if (attempt >= MAX_RECOVER_ATTEMPTS) {
      return false;
    }

    await fs.mkdir(path.dirname(this.lockPath), { recursive: true });
    let handle: Awaited<ReturnType<typeof fs.open>> | undefined;
    try {
      handle = await fs.open(this.lockPath, 'wx');
      const token = `${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      const payload: LockPayload = { pid: process.pid, acquiredAt: Date.now(), token };
      await handle.writeFile(JSON.stringify(payload));
      await handle.close();
      handle = undefined;
      this.held = true;
      this.holdToken = token;
      return true;
    } catch (error) {
      if (handle) {
        await handle.close().catch(() => {});
        await fs.unlink(this.lockPath).catch(() => {});
      }
      const code = (error as NodeJS.ErrnoException | null)?.code;
      if (code === 'EEXIST') {
        return this.tryRecoverStale(attempt);
      }
      return false;
    }
  }

  async release(): Promise<void> {
    if (!this.held) {
      return;
    }

    const token = this.holdToken;
    this.held = false;
    this.holdToken = undefined;

    try {
      if (token) {
        const raw = await fs.readFile(this.lockPath, 'utf8');
        const payload = JSON.parse(raw) as Partial<LockPayload>;
        if (payload.token && payload.token !== token) {
          return;
        }
      }
      await fs.unlink(this.lockPath);
    } catch {
    }
  }

  private async tryRecoverStale(attempt: number): Promise<boolean> {
    try {
      const [raw, stat] = await Promise.all([
        fs.readFile(this.lockPath, 'utf8'),
        fs.stat(this.lockPath)
      ]);
      if (!raw.trim()) {
        // Freshly opened lock file still being written by another process
        if (Date.now() - stat.mtimeMs < EMPTY_LOCK_GRACE_MS) {
          return false;
        }
        await fs.unlink(this.lockPath).catch(() => {});
        return this.tryAcquire(attempt + 1);
      }

      const payload = JSON.parse(raw) as Partial<LockPayload>;
      const acquiredAt = typeof payload.acquiredAt === 'number' ? payload.acquiredAt : 0;
      const pid = typeof payload.pid === 'number' ? payload.pid : -1;
      if (Date.now() - acquiredAt > STALE_THRESHOLD_MS || !isProcessAlive(pid)) {
        await fs.unlink(this.lockPath).catch(() => {});
        return this.tryAcquire(attempt + 1);
      }
    } catch (error) {
      const code = (error as NodeJS.ErrnoException | null)?.code;
      if (code === 'ENOENT') {
        return this.tryAcquire(attempt + 1);
      }
      if (error instanceof SyntaxError) {
        await fs.unlink(this.lockPath).catch(() => {});
        return this.tryAcquire(attempt + 1);
      }
      return false;
    }
    return false;
  }
}

function isProcessAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) {
    return false;
  }
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    const code = (error as NodeJS.ErrnoException | null)?.code;
    return code === 'EPERM';
  }
}
