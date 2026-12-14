import { mkdtemp } from 'fs/promises';
import { tmpdir } from 'os';
import path from 'path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MonitorConfig } from '../core/config';
import type { SessionScanCandidate } from '../types';
import { RpcArtifactStore } from '../storage/rpcArtifactStore';
import { AntigravityRpcClient } from './antigravityRpcClient';
import { TrajectoryExporter } from './trajectoryExporter';

describe('TrajectoryExporter', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('retries summary discovery immediately after resetting the RPC connection cache', async () => {
    const logs: string[] = [];
    const sessionRoot = await mkdtemp(path.join(tmpdir(), 'antigravity-exporter-'));
    const artifactStore = new RpcArtifactStore(sessionRoot);

    const flushSpy = vi.spyOn(AntigravityRpcClient.prototype, 'flush').mockResolvedValue();
    const listSpy = vi.spyOn(AntigravityRpcClient.prototype, 'listTrajectories')
      .mockRejectedValueOnce(new Error('summary fetch failed'))
      .mockResolvedValueOnce([{ sessionId: 'session-1', lastModifiedMs: 123, stepCount: 1 }]);
    const resetSpy = vi.spyOn(AntigravityRpcClient.prototype, 'resetConnection').mockImplementation(() => {});
    const stepsSpy = vi.spyOn(AntigravityRpcClient.prototype, 'getTrajectorySteps').mockResolvedValue([{ id: 'step-1' }]);
    const metadataSpy = vi.spyOn(AntigravityRpcClient.prototype, 'getTrajectoryMetadata').mockResolvedValue([
      { responseModel: 'gemini-2.5-pro', chatModel: { usage: { inputTokens: 5, outputTokens: 7, totalTokens: 12 } } }
    ]);

    const exporter = new TrajectoryExporter(buildConfig(sessionRoot), artifactStore, (message) => logs.push(message));

    const result = await exporter.exportChangedSessions([buildCandidate(sessionRoot)]);

    expect(flushSpy).toHaveBeenCalledTimes(2);
    expect(listSpy).toHaveBeenCalledTimes(2);
    expect(resetSpy).toHaveBeenCalledTimes(1);
    expect(stepsSpy).toHaveBeenCalledTimes(1);
    expect(metadataSpy).toHaveBeenCalledTimes(1);
    expect(result.exportedCount).toBe(1);
    expect(result.manifests.size).toBe(1);
    expect(logs).toContain('TrajectoryExporter: resetting RPC connection cache and retrying summary fetch immediately.');
    expect(logs.some((message) => message.includes('RPC summary fetch failed on attempt 1/2: summary fetch failed'))).toBe(true);
  });

  it('retries per-session payload export immediately after a session RPC failure', async () => {
    const logs: string[] = [];
    const sessionRoot = await mkdtemp(path.join(tmpdir(), 'antigravity-exporter-'));
    const artifactStore = new RpcArtifactStore(sessionRoot);

    vi.spyOn(AntigravityRpcClient.prototype, 'flush').mockResolvedValue();
    vi.spyOn(AntigravityRpcClient.prototype, 'listTrajectories').mockResolvedValue([
      { sessionId: 'session-1', lastModifiedMs: 123, stepCount: 1 }
    ]);
    const resetSpy = vi.spyOn(AntigravityRpcClient.prototype, 'resetConnection').mockImplementation(() => {});
    const stepsSpy = vi.spyOn(AntigravityRpcClient.prototype, 'getTrajectorySteps')
      .mockRejectedValueOnce(new Error('steps fetch failed'))
      .mockResolvedValueOnce([{ id: 'step-1' }]);
    const metadataSpy = vi.spyOn(AntigravityRpcClient.prototype, 'getTrajectoryMetadata').mockResolvedValue([
      { responseModel: 'gemini-2.5-pro', chatModel: { usage: { inputTokens: 5, outputTokens: 7, totalTokens: 12 } } }
    ]);

    const exporter = new TrajectoryExporter(buildConfig(sessionRoot), artifactStore, (message) => logs.push(message));

    const result = await exporter.exportChangedSessions([buildCandidate(sessionRoot)]);

    expect(stepsSpy).toHaveBeenCalledTimes(2);
    expect(metadataSpy).toHaveBeenCalledTimes(1);
    expect(resetSpy).toHaveBeenCalledTimes(1);
    expect(result.exportedCount).toBe(1);
    expect(logs).toContain('TrajectoryExporter: session=session-1 resetting RPC connection cache and retrying immediately.');
    expect(logs.some((message) => message.includes('session=session-1 RPC payload fetch failed on attempt 1/2: steps fetch failed'))).toBe(true);
  });

  it('retries metadata export immediately after a metadata RPC failure', async () => {
    const logs: string[] = [];
    const sessionRoot = await mkdtemp(path.join(tmpdir(), 'antigravity-exporter-'));
    const artifactStore = new RpcArtifactStore(sessionRoot);

    vi.spyOn(AntigravityRpcClient.prototype, 'flush').mockResolvedValue();
    vi.spyOn(AntigravityRpcClient.prototype, 'listTrajectories').mockResolvedValue([
      { sessionId: 'session-1', lastModifiedMs: 123, stepCount: 1 }
    ]);
    const resetSpy = vi.spyOn(AntigravityRpcClient.prototype, 'resetConnection').mockImplementation(() => {});
    const stepsSpy = vi.spyOn(AntigravityRpcClient.prototype, 'getTrajectorySteps').mockResolvedValue([{ id: 'step-1' }]);
    const metadataSpy = vi.spyOn(AntigravityRpcClient.prototype, 'getTrajectoryMetadata')
      .mockRejectedValueOnce(new Error('metadata fetch failed'))
      .mockResolvedValueOnce([
        { responseModel: 'gemini-2.5-pro', chatModel: { usage: { inputTokens: 5, outputTokens: 7, totalTokens: 12 } } }
      ]);

    const exporter = new TrajectoryExporter(buildConfig(sessionRoot), artifactStore, (message) => logs.push(message));

    const result = await exporter.exportChangedSessions([buildCandidate(sessionRoot)]);

    expect(stepsSpy).toHaveBeenCalledTimes(2);
    expect(metadataSpy).toHaveBeenCalledTimes(2);
    expect(resetSpy).toHaveBeenCalledTimes(1);
    expect(result.exportedCount).toBe(1);
    expect(logs).toContain('TrajectoryExporter: session=session-1 resetting RPC connection cache and retrying immediately.');
    expect(logs.some((message) => message.includes('session=session-1 RPC payload fetch failed on attempt 1/2: metadata fetch failed'))).toBe(true);
  });

  it('logs and exits cleanly when summary discovery still fails after the immediate retry', async () => {
    const logs: string[] = [];
    const sessionRoot = await mkdtemp(path.join(tmpdir(), 'antigravity-exporter-'));
    const artifactStore = new RpcArtifactStore(sessionRoot);

    vi.spyOn(AntigravityRpcClient.prototype, 'flush').mockResolvedValue();
    const listSpy = vi.spyOn(AntigravityRpcClient.prototype, 'listTrajectories')
      .mockRejectedValue(new Error('rpc unavailable'));
    const resetSpy = vi.spyOn(AntigravityRpcClient.prototype, 'resetConnection').mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const exporter = new TrajectoryExporter(buildConfig(sessionRoot), artifactStore, (message) => logs.push(message));

    const result = await exporter.exportChangedSessions([buildCandidate(sessionRoot)]);

    expect(listSpy).toHaveBeenCalledTimes(2);
    expect(resetSpy).toHaveBeenCalledTimes(1);
    expect(result.exportedCount).toBe(0);
    expect(result.manifests.size).toBe(0);
    expect(logs.some((message) => message.includes('RPC export unavailable after retry: rpc unavailable'))).toBe(true);
    expect(warnSpy).toHaveBeenCalledWith('[antigravity-token-monitor] RPC export unavailable:', expect.any(Error));
  });

  it('records a failure and continues when a session payload still fails after retry', async () => {
    const logs: string[] = [];
    const sessionRoot = await mkdtemp(path.join(tmpdir(), 'antigravity-exporter-'));
    const artifactStore = new RpcArtifactStore(sessionRoot);
    vi.spyOn(console, 'warn').mockImplementation(() => {});

    vi.spyOn(AntigravityRpcClient.prototype, 'flush').mockResolvedValue();
    vi.spyOn(AntigravityRpcClient.prototype, 'listTrajectories').mockResolvedValue([
      { sessionId: 'session-1', lastModifiedMs: 123, stepCount: 1 },
      { sessionId: 'session-2', lastModifiedMs: 456, stepCount: 1 }
    ]);
    const resetSpy = vi.spyOn(AntigravityRpcClient.prototype, 'resetConnection').mockImplementation(() => {});
    const stepsSpy = vi.spyOn(AntigravityRpcClient.prototype, 'getTrajectorySteps')
      .mockRejectedValueOnce(new Error('session-1 failed first'))
      .mockRejectedValueOnce(new Error('session-1 failed second'))
      .mockResolvedValueOnce([{ id: 'step-2' }]);
    const metadataSpy = vi.spyOn(AntigravityRpcClient.prototype, 'getTrajectoryMetadata').mockResolvedValue([
      { responseModel: 'gemini-2.5-pro', chatModel: { usage: { inputTokens: 8, outputTokens: 4, totalTokens: 12 } } }
    ]);

    const result = await exporterFor(sessionRoot, artifactStore, logs).exportChangedSessions([
      buildCandidate(sessionRoot),
      buildCandidate(sessionRoot, 'session-2', 456)
    ]);

    expect(resetSpy).toHaveBeenCalledTimes(1);
    expect(stepsSpy).toHaveBeenCalledTimes(3);
    expect(metadataSpy).toHaveBeenCalledTimes(1);
    expect(result.exportedCount).toBe(1);
    expect(result.manifests.has('session-2')).toBe(true);
    expect(logs.some((message) => message.includes('session=session-1 export failure recorded: session-1 failed second'))).toBe(true);

    const failedManifest = await artifactStore.loadManifest('session-1');
    expect(failedManifest?.failureCount).toBe(1);
    expect(failedManifest?.lastError).toBe('session-1 failed second');
  });

  it('does not loop re-exporting when local mtime exceeds summary.lastModifiedMs or when empty-usage session is unchanged, and never overwrites non-empty usage.jsonl with empty metadata', async () => {
    const sessionRoot = await mkdtemp(path.join(tmpdir(), 'antigravity-exporter-loop-'));
    const artifactStore = new RpcArtifactStore(sessionRoot);
    const logs: string[] = [];

    vi.spyOn(AntigravityRpcClient.prototype, 'flush').mockResolvedValue();
    vi.spyOn(AntigravityRpcClient.prototype, 'listTrajectories').mockResolvedValue([
      { sessionId: 'session-normal', lastModifiedMs: 1000, stepCount: 2 },
      { sessionId: 'session-empty', lastModifiedMs: 1000, stepCount: 1 }
    ]);
    const stepsSpy = vi.spyOn(AntigravityRpcClient.prototype, 'getTrajectorySteps').mockResolvedValue([
      { type: 'USER_INPUT' }
    ]);
    const metadataSpy = vi.spyOn(AntigravityRpcClient.prototype, 'getTrajectoryMetadata')
      .mockImplementation(async (sessionId: string) => (
        sessionId === 'session-normal'
          ? [{ chatModel: { model: 'gemini-4-hydrogen', usage: { inputTokens: 100, outputTokens: 20 } } }]
          : []
      ));

    // Candidate local mtime (1500) is slightly newer than RPC summary (1000)
    const candidates = [
      buildCandidate(sessionRoot, 'session-normal', 1500),
      buildCandidate(sessionRoot, 'session-empty', 1500)
    ];

    const first = await exporterFor(sessionRoot, artifactStore, logs).exportChangedSessions(candidates);
    expect(first.exportedCount).toBe(2);

    // Second run with identical timestamps must short-circuit (0 re-exports)
    const second = await exporterFor(sessionRoot, artifactStore, logs).exportChangedSessions(candidates);
    expect(second.exportedCount).toBe(0);
    expect(stepsSpy).toHaveBeenCalledTimes(2);

    // Force re-export where metadata transiently returns empty -> must preserve existing usage.jsonl
    metadataSpy.mockResolvedValue([]);
    const third = await exporterFor(sessionRoot, artifactStore, logs).exportChangedSessions([
      buildCandidate(sessionRoot, 'session-normal', 5000)
    ], { force: true });
    expect(third.exportedCount).toBe(0);
    expect(await artifactStore.hasNonEmptyUsage('session-normal')).toBe(true);
  });
});

function exporterFor(sessionRoot: string, artifactStore: RpcArtifactStore, logs: string[]): TrajectoryExporter {
  return new TrajectoryExporter(buildConfig(sessionRoot), artifactStore, (message) => logs.push(message));
}

function buildConfig(sessionRoot: string): MonitorConfig {
  return {
    sessionRoot,
    debug: false,
    pollIntervalMs: 60000,
    historyLimit: 120,
    maxFileBytes: 1024,
    useRpcExport: true,
    exportStepsJsonl: false,
    rpcExportIntervalMs: 300000,
    rpcTimeoutMs: 5000
  };
}

function buildCandidate(sessionRoot: string, sessionId = 'session-1', lastModifiedMs = 123): SessionScanCandidate {
  return {
    sessionId,
    sessionDir: path.join(sessionRoot, 'brain', sessionId),
    filePaths: [],
    labelHint: `Session ${sessionId}`,
    lastModifiedMs,
    signature: `sig-${sessionId}`
  };
}
