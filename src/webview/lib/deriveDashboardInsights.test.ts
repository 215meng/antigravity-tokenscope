import { describe, it, expect } from 'vitest';
import {
  computeCacheTtlFreshness,
  computeInputCacheHitRate,
  deriveDashboardInsights
} from './deriveDashboardInsights';
import { mockDashboardState } from '../test/fixtures/dashboardState.fixture';

describe('deriveDashboardInsights', () => {
  it('derives insights correctly and sorts by analytical priority', () => {
    const insights = deriveDashboardInsights(mockDashboardState);
    
    expect(insights.hasSessions).toBe(true);
    expect(insights.sortedSessions.length).toBe(2);
    expect(insights.sortedSessions[0].sessionId).toBe('session-1');
    expect(insights.sortedSessions[1].sessionId).toBe('session-2');
    expect(insights.last30DaysUsage.label).toBe('30d');
  });

  it('handles empty sessions', () => {
    const emptyState = {
      ...mockDashboardState,
      sessions: [],
      summary: { ...mockDashboardState.summary, sessionCount: 0 }
    };
    const insights = deriveDashboardInsights(emptyState);
    
    expect(insights.hasSessions).toBe(false);
    expect(insights.sortedSessions.length).toBe(0);

    const truncatedState = { ...mockDashboardState, sessions: [] };
    expect(deriveDashboardInsights(truncatedState).hasSessions).toBe(true);
  });

  it('derives monthlyUsage and todayUsage from activityHeatmap', () => {
    const stateWithMonthly = {
      ...mockDashboardState,
      analytics: {
        ...mockDashboardState.analytics,
        activityHeatmap: [
          {
            date: '2026-11-10',
            totalTokens: 1200,
            sessionCount: 1,
            inputTokens: 600,
            outputTokens: 300,
            cacheReadTokens: 200,
            cacheWriteTokens: 0,
            reasoningTokens: 100,
            costUsd: 0.01,
            messageCount: 3
          },
          {
            date: '2026-11-24',
            totalTokens: 800,
            sessionCount: 1,
            inputTokens: 400,
            outputTokens: 200,
            cacheReadTokens: 100,
            cacheWriteTokens: 0,
            reasoningTokens: 100,
            costUsd: 0.008,
            messageCount: 2
          }
        ]
      }
    };

    const insights = deriveDashboardInsights(stateWithMonthly, new Date(2026, 10, 24, 12, 0, 0));
    expect(insights.monthlyUsage.label).toBe('2026-11');
    expect(insights.monthlyUsage.totalTokens).toBe(2000);
    expect(insights.monthlyUsage.activeDays).toBe(2);
    expect(insights.monthlyUsage.dailyAvgTokens).toBe(1000);
    expect(insights.todayUsage.label).toBe('2026-11-24');
    expect(insights.todayUsage.totalTokens).toBe(800);
    expect(insights.last30DaysUsage.totalTokens).toBe(2000);
    expect(insights.last30DaysUsage.activeDays).toBe(2);
  });

  it('computes standard input-side cache hit rate without output or reasoning', () => {
    expect(computeInputCacheHitRate(0, 0)).toBeNull();
    expect(computeInputCacheHitRate(-10, 0)).toBeNull();
    expect(computeInputCacheHitRate(200, 800)).toBeCloseTo(80, 5);
    expect(computeInputCacheHitRate(0, 500)).toBeCloseTo(100, 5);
    expect(computeInputCacheHitRate(500, 0)).toBeCloseTo(0, 5);
  });

  it('classifies 5-minute TTL freshness states correctly', () => {
    const now = 1_700_000_000_000;
    expect(computeCacheTtlFreshness(undefined, now)).toEqual({ state: 'idle', elapsedMs: null });
    expect(computeCacheTtlFreshness(0, now)).toEqual({ state: 'idle', elapsedMs: null });
    expect(computeCacheTtlFreshness(now + 5_000, now)).toEqual({ state: 'warm', elapsedMs: 0 });
    expect(computeCacheTtlFreshness(now - 60_000, now)).toEqual({ state: 'warm', elapsedMs: 60_000 });
    expect(computeCacheTtlFreshness(now - 3 * 60_000, now)).toEqual({ state: 'cooling', elapsedMs: 180_000 });
    expect(computeCacheTtlFreshness(now - 4 * 60_000, now)).toEqual({ state: 'cooling', elapsedMs: 240_000 });
    expect(computeCacheTtlFreshness(now - 5 * 60_000, now)).toEqual({ state: 'cold', elapsedMs: 300_000 });
    expect(computeCacheTtlFreshness(now - 24 * 60 * 60_000 - 1, now).state).toBe('idle');
  });
});
