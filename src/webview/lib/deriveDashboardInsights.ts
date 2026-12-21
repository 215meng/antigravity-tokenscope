import type { DashboardState } from '../../types';
import { computePeriodUsage, createEmptyPeriodUsage, type PeriodUsageSummary } from '../../core/usageSummary';

export type CacheTtlFreshnessState = 'warm' | 'cooling' | 'cold' | 'idle';

export type CacheTtlFreshness = {
  state: CacheTtlFreshnessState;
  elapsedMs: number | null;
};

const TTL_WARM_LIMIT_MS = 3 * 60 * 1000;
const TTL_COOLING_LIMIT_MS = 5 * 60 * 1000;
const TTL_IDLE_LIMIT_MS = 24 * 60 * 60 * 1000;

export function computeInputCacheHitRate(
  inputTokens: number,
  cacheReadTokens: number
): number | null {
  const safeInput = Number.isFinite(inputTokens) && inputTokens > 0 ? inputTokens : 0;
  const safeCacheRead = Number.isFinite(cacheReadTokens) && cacheReadTokens > 0 ? cacheReadTokens : 0;
  const promptInputTotal = safeInput + safeCacheRead;
  if (promptInputTotal <= 0) {
    return null;
  }
  return (safeCacheRead / promptInputTotal) * 100;
}

export function computeCacheTtlFreshness(
  lastActivityAt: number | undefined,
  nowMs: number = Date.now()
): CacheTtlFreshness {
  if (typeof lastActivityAt !== 'number' || !Number.isFinite(lastActivityAt) || lastActivityAt <= 0) {
    return { state: 'idle', elapsedMs: null };
  }
  const elapsedMs = Math.max(0, nowMs - lastActivityAt);
  if (elapsedMs > TTL_IDLE_LIMIT_MS) {
    return { state: 'idle', elapsedMs };
  }
  if (elapsedMs < TTL_WARM_LIMIT_MS) {
    return { state: 'warm', elapsedMs };
  }
  if (elapsedMs < TTL_COOLING_LIMIT_MS) {
    return { state: 'cooling', elapsedMs };
  }
  return { state: 'cold', elapsedMs };
}

type DerivedDashboardInsights = DashboardState & {
  monthlyUsage: PeriodUsageSummary;
  todayUsage: PeriodUsageSummary;
  last30DaysUsage: PeriodUsageSummary;
  hasSessions: boolean;
  sortedSessions: DashboardState['sessions'];
};

function computeLastNDaysUsage(
  heatmap: DashboardState['analytics']['activityHeatmap'],
  days: number,
  label: string
): PeriodUsageSummary {
  const summary = createEmptyPeriodUsage(label);
  const recent = heatmap.slice(-days);
  const activeDates = new Set<string>();
  for (const bin of recent) {
    summary.totalTokens += bin.totalTokens || 0;
    summary.inputTokens += bin.inputTokens || 0;
    summary.outputTokens += bin.outputTokens || 0;
    summary.cacheReadTokens += bin.cacheReadTokens || 0;
    summary.cacheWriteTokens += bin.cacheWriteTokens || 0;
    summary.reasoningTokens += bin.reasoningTokens || 0;
    summary.costUsd += bin.costUsd || 0;
    summary.messageCount += bin.messageCount || 0;
    if ((bin.totalTokens || 0) > 0 && bin.date) {
      activeDates.add(bin.date);
    }
  }
  summary.activeDays = activeDates.size;
  summary.dailyAvgTokens = summary.activeDays > 0 ? Math.round(summary.totalTokens / summary.activeDays) : 0;
  return summary;
}

export function deriveDashboardInsights(
  state: DashboardState,
  now: Date = new Date()
): DerivedDashboardInsights {
  const periodUsage = computePeriodUsage(state.analytics.activityHeatmap, now);
  const last30DaysUsage = computeLastNDaysUsage(state.analytics.activityHeatmap, 30, '30d');

  return {
    ...state,
    monthlyUsage: periodUsage.month,
    todayUsage: periodUsage.today,
    last30DaysUsage,
    hasSessions: state.summary.sessionCount > 0 || state.sessions.length > 0,
    sortedSessions: [...state.sessions].sort((a, b) => {
      if (a.status !== b.status) {
        return a.status === 'active' ? -1 : 1;
      }

      return b.lastModifiedMs - a.lastModifiedMs;
    })
  };
}
