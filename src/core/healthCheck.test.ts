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
});
