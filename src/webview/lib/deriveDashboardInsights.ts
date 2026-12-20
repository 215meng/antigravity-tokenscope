import type { DashboardState } from '../../types';
import { computePeriodUsage, createEmptyPeriodUsage, type PeriodUsageSummary } from '../../core/usageSummary';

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
