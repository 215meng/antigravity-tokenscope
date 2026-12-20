// @vitest-environment node
import { mkdtemp, writeFile } from 'fs/promises';
import { tmpdir } from 'os';
import path from 'path';
import { describe, expect, it } from 'vitest';
import { PollLock } from './pollLock';
import { RpcArtifactStore } from '../storage/rpcArtifactStore';

describe('PollLock & RpcArtifactStore hardening', () => {
  it('prevents a stale lock holder from deleting another holder lock on release', async () => {
    const root = await mkdtemp(path.join(tmpdir(), 'antigravity-lock-'));
    const lockA = PollLock.forRefresh(root);
    const lockB = PollLock.forRefresh(root);

    expect(await lockA.tryAcquire()).toBe(true);
    // Simulate lockA being replaced by lockB (different token)
    const lockPath = path.join(root, '.token-monitor', 'refresh.lock');
    await writeFile(lockPath, JSON.stringify({ pid: process.pid, acquiredAt: Date.now(), token: 'holder-b' }), 'utf8');

    await lockA.release();
    // lockB should still hold the lock because token differs
    expect(await lockB.tryAcquire()).toBe(false);
  });

  it('rejects path traversal sessionId in RpcArtifactStore', async () => {
    const root = await mkdtemp(path.join(tmpdir(), 'antigravity-rpc-store-'));
    const store = new RpcArtifactStore(root);
    await expect(
      store.writeSessionArtifacts({
        sessionId: '../escape',
        usage: []
      })
    ).rejects.toThrow(/Invalid sessionId|escapes/);
  });
});
