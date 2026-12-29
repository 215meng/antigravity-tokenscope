// @vitest-environment node
import { mkdtemp, mkdir, writeFile } from 'fs/promises';
import { tmpdir } from 'os';
import path from 'path';
import { describe, expect, it } from 'vitest';

describe('scripts/health-check', () => {
  it('detects unmapped MODEL_PLACEHOLDER_* and unknown models directly from raw usage.jsonl', async () => {
    const sessionRoot = await mkdtemp(path.join(tmpdir(), 'antigravity-hc-'));
    const dataDir = path.join(sessionRoot, 'plugin_data', 'antigravity-token-monitor');
    const rpcDir = path.join(sessionRoot, '.token-monitor', 'rpc-cache', 'v1', 'sess-unmapped');

    await mkdir(dataDir, { recursive: true });
    await mkdir(rpcDir, { recursive: true });

    await writeFile(
      path.join(dataDir, 'monitor-state.json'),
      JSON.stringify({
        lastPollAt: Date.now(),
        sessions: {
          'sess-unmapped': {
            signature: 'sig',
            latest: {
              sessionId: 'sess-unmapped',
              label: 'Unmapped',
              filePath: '/tmp',
              lastModifiedMs: Date.now(),
              mode: 'reported',
              source: 'rpc-artifact',
              totalTokens: 500,
              modelTotals: { 'gemini-3.8-flash': 500 }
            },
            snapshots: [],
            lifecycle: { status: 'active', lastSeenAt: Date.now() }
          }
        }
      }),
      'utf8'
    );

    await writeFile(
      path.join(rpcDir, 'usage.jsonl'),
      `${JSON.stringify({
        recordType: 'usage',
        sessionId: 'sess-unmapped',
        totalTokens: 500,
        raw: {
          chatModel: {
            model: 'MODEL_PLACEHOLDER_UNMAPPED_999',
            usage: { inputTokens: '400', outputTokens: '100', brandNewUnknownMetricField: '12' }
          }
        }
      })}\n`,
      'utf8'
    );

    const { runHealthCheck } = await import('../../scripts/health-check.mjs');
    const report = runHealthCheck({ sessionRoot, dataDir });

    expect(report.hasFailures).toBe(true);
    expect(report.models.unmappedModels.some((item: { raw: string[] }) => item.raw.includes('MODEL_PLACEHOLDER_UNMAPPED_999'))).toBe(true);
    expect(report.models.unknownUsageFields).toContain('brandNewUnknownMetricField');
  });

  it('excludes image-only or empty brain directories from diskTotal (aligning with SessionScanner)', async () => {
    const sessionRoot = await mkdtemp(path.join(tmpdir(), 'antigravity-hc-disk-'));
    const dataDir = path.join(sessionRoot, 'plugin_data', 'antigravity-token-monitor');
    await mkdir(dataDir, { recursive: true });

    // Image-only and empty dirs should be ignored
    await mkdir(path.join(sessionRoot, 'brain', 'img-only-session'), { recursive: true });
    await writeFile(path.join(sessionRoot, 'brain', 'img-only-session', 'screenshot.png'), 'PNG', 'utf8');
    await mkdir(path.join(sessionRoot, 'brain', 'empty-session'), { recursive: true });
    await mkdir(path.join(sessionRoot, 'brain', 'tempMediaStorage'), { recursive: true });
    await writeFile(path.join(sessionRoot, 'brain', 'tempMediaStorage', 'note.md'), 'ignore', 'utf8');

    // Valid text brain session & conversations .pb/.db sessions should be counted
    await mkdir(path.join(sessionRoot, 'brain', 'valid-text-session'), { recursive: true });
    await writeFile(path.join(sessionRoot, 'brain', 'valid-text-session', 'task.md'), '# Task', 'utf8');
    await mkdir(path.join(sessionRoot, 'conversations'), { recursive: true });
    await writeFile(path.join(sessionRoot, 'conversations', 'valid-pb-session.pb'), 'PB', 'utf8');

    await writeFile(
      path.join(dataDir, 'monitor-state.json'),
      JSON.stringify({
        lastPollAt: Date.now(),
        sessions: {
          'valid-text-session': {
            signature: 's1',
            latest: {
              sessionId: 'valid-text-session',
              label: 'Valid Text',
              filePath: '/tmp',
              lastModifiedMs: Date.now(),
              mode: 'reported',
              source: 'rpc-artifact',
              totalTokens: 100,
              modelTotals: { 'gemini-3-pro': 100 }
            },
            snapshots: [],
            lifecycle: { status: 'active', lastSeenAt: Date.now() }
          },
          'valid-pb-session': {
            signature: 's2',
            latest: {
              sessionId: 'valid-pb-session',
              label: 'Valid PB',
              filePath: '/tmp',
              lastModifiedMs: Date.now(),
              mode: 'reported',
              source: 'rpc-artifact',
              totalTokens: 200,
              modelTotals: { 'gemini-3-pro': 200 }
            },
            snapshots: [],
            lifecycle: { status: 'active', lastSeenAt: Date.now() }
          }
        }
      }),
      'utf8'
    );

    const { runHealthCheck } = await import('../../scripts/health-check.mjs');
    const report = runHealthCheck({ sessionRoot, dataDir });

    expect(report.sessions.diskTotal).toBe(2);
    expect(report.sessions.missingFromStateCount).toBe(0);
  });

  it('recognizes dedup-index.v3.json alongside legacy v2/v1 hints and computes runtime title coverage', async () => {
    const sessionRoot = await mkdtemp(path.join(tmpdir(), 'antigravity-hc-v3-'));
    const dataDir = path.join(sessionRoot, 'plugin_data', 'antigravity-token-monitor');
    const metaDir = path.join(sessionRoot, '.token-monitor');
    const rpcDir = path.join(metaDir, 'rpc-cache', 'v1', 'sess-clean');
    await mkdir(dataDir, { recursive: true });
    await mkdir(rpcDir, { recursive: true });

    const uuidId = '11111111-2222-3333-4444-555555555555';
    await writeFile(
      path.join(dataDir, 'monitor-state.json'),
      JSON.stringify({
        lastPollAt: Date.now(),
        sessions: {
          [uuidId]: {
            signature: 's1',
            latest: {
              sessionId: uuidId,
              label: uuidId,
              filePath: '/tmp',
              lastModifiedMs: Date.now(),
              mode: 'reported',
              source: 'rpc-artifact',
              totalTokens: 100,
              modelTotals: { 'gemini-3-pro': 100 }
            },
            snapshots: [],
            lifecycle: { status: 'active', lastSeenAt: Date.now() }
          },
          'sess-clean': {
            signature: 's2',
            latest: {
              sessionId: 'sess-clean',
              label: 'Readable Title',
              filePath: '/tmp',
              lastModifiedMs: Date.now(),
              mode: 'reported',
              source: 'rpc-artifact',
              totalTokens: 300,
              modelTotals: { 'gemini-3-pro': 300 }
            },
            snapshots: [],
            lifecycle: { status: 'active', lastSeenAt: Date.now() }
          }
        }
      }),
      'utf8'
    );

    // Standard clean usage line should be fast-skipped without false positives
    await writeFile(
      path.join(rpcDir, 'usage.jsonl'),
      `${JSON.stringify({
        recordType: 'usage',
        sessionId: 'sess-clean',
        model: 'gemini-3-pro',
        totalTokens: 300,
        raw: {
          chatModel: {
            model: 'gemini-3-pro',
            usage: { inputTokens: '200', outputTokens: '100', cacheReadTokens: '0' }
          }
        }
      })}\n`,
      'utf8'
    );

    await writeFile(
      path.join(metaDir, 'dedup-index.v3.json'),
      JSON.stringify({ schemaVersion: 3, sessions: { 'sess-clean': {}, [uuidId]: {} } }),
      'utf8'
    );
    await writeFile(
      path.join(metaDir, 'dedup-index.v2.json'),
      JSON.stringify({ schemaVersion: 2, sessions: {} }),
      'utf8'
    );

    const { runHealthCheck } = await import('../../scripts/health-check.mjs');
    const report = runHealthCheck({ sessionRoot, dataDir });

    expect(report.hasFailures).toBe(false);
    expect(report.dedupIndex.versionFile).toBe('v3');
    expect(report.dedupIndex.schemaVersion).toBe(3);
    expect(report.dedupIndex.indexedSessions).toBe(2);
    expect(report.dedupIndex.hasLegacyV2).toBe(true);
    expect(report.models.unmappedModels).toHaveLength(0);
    expect(report.models.unknownUsageFields).toHaveLength(0);
    expect(report.storage.activeReadablePct).toBe(50);
    expect(report.storage.runtimeReadablePct).toBe(50);
    expect(report.storage.runtimeUuidLabelCount).toBe(1);
  });
});
