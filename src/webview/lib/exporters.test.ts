import { describe, expect, it } from 'vitest';
import { buildDailyCsv, buildSessionsCsv, buildTelemetryJson } from './exporters';
import { mockDashboardState } from '../test/fixtures/dashboardState.fixture';

describe('webview/lib/exporters', () => {
  it('builds UTF-8 BOM daily CSV with proper escaping', () => {
    const csv = buildDailyCsv({
      ...mockDashboardState,
      analytics: {
        ...mockDashboardState.analytics,
        activityHeatmap: [
          {
            date: '2026-12-20',
            totalTokens: 1500,
            inputTokens: 1000,
            outputTokens: 300,
            cacheReadTokens: 150,
            cacheWriteTokens: 0,
            reasoningTokens: 50,
            costUsd: 0.012345,
            sessionCount: 2,
            messageCount: 5
          }
        ]
      }
    });

    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain('date,totalTokens,inputTokens');
    expect(csv).toContain('2026-12-20,1500,1000,300,150,0,50,0.012345,2,5');
  });

  it('escapes commas and quotes in sessions CSV and builds valid telemetry JSON', () => {
    const state = {
      ...mockDashboardState,
      sessions: [
        {
          ...mockDashboardState.sessions[0],
          label: 'Hello, "World"'
        }
      ]
    };

    const csv = buildSessionsCsv(state);
    expect(csv).toContain('"Hello, ""World"""');

    const json = JSON.parse(buildTelemetryJson(state)) as { sessionsLoadedCount: number; summary: { totalTokens: number } };
    expect(json.sessionsLoadedCount).toBe(1);
    expect(json.summary.totalTokens).toBe(mockDashboardState.summary.totalTokens);
  });
});
