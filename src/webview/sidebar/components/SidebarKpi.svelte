<script lang="ts">
  import { onDestroy, onMount } from 'svelte';
  import type { ActivityHeatmapBin, DashboardState, ModelUsageBreakdown } from '../../../types';
  import { createEmptyPeriodUsage, type PeriodUsageSummary } from '../../../core/usageSummary';
  import { formatCompact, formatCurrency } from '../../lib/formatters';
  import { computeCacheTtlFreshness } from '../../lib/deriveDashboardInsights';
  import { i18n } from '../../lib/i18n';
  import { preferences, type UserPreferences } from '../../lib/preferencesStore';

  export let summary: DashboardState['summary'];
  export let pricing: DashboardState['pricing'];
  export let monthlyUsage: PeriodUsageSummary = createEmptyPeriodUsage();
  export let todayUsage: PeriodUsageSummary = createEmptyPeriodUsage();
  export let heatmap: ActivityHeatmapBin[] = [];
  export let models: ModelUsageBreakdown[] = [];
  export let lastActivityAt: number | undefined = undefined;

  let nowMs = Date.now();
  let ttlTimer: ReturnType<typeof setInterval> | null = null;

  function syncClock() {
    if (typeof document !== 'undefined' && document.hidden) {
      return;
    }
    nowMs = Date.now();
  }

  function handleVisibilityChange() {
    if (typeof document !== 'undefined' && !document.hidden) {
      nowMs = Date.now();
    }
  }

  onMount(() => {
    ttlTimer = setInterval(syncClock, 15_000);
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityChange);
    }
  });

  onDestroy(() => {
    if (ttlTimer !== null) {
      clearInterval(ttlTimer);
      ttlTimer = null;
    }
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    }
  });

  function formatCostOrZero(usd: number, prefs: UserPreferences): string {
    if (usd > 0) {
      return formatCurrency(usd, prefs);
    }
    return prefs.currency === 'CNY' ? '¥0.00' : '$0.00';
  }

  function getPreviousDateKey(dateKey: string): string | null {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) {
      return null;
    }
    const [y, m, d] = dateKey.split('-').map(Number);
    const prev = new Date(y, m - 1, d - 1);
    if (Number.isNaN(prev.getTime())) {
      return null;
    }
    return `${prev.getFullYear()}-${String(prev.getMonth() + 1).padStart(2, '0')}-${String(prev.getDate()).padStart(2, '0')}`;
  }

  function getBudgetLevel(pct: number): 'ok' | 'warn' | 'over' {
    if (pct >= 100) return 'over';
    if (pct >= 75) return 'warn';
    return 'ok';
  }

  $: ttl = computeCacheTtlFreshness(lastActivityAt, nowMs);
  $: ttlText = ttl.state === 'warm'
    ? $i18n.ttlWarmLabel
    : ttl.state === 'cooling'
      ? $i18n.ttlCoolingLabel
      : $i18n.ttlColdLabel;

  // 今日 vs 昨日环比（按 todayUsage.label 精确查找昨日日期）
  $: yesterdayTokens = (() => {
    if (!heatmap || heatmap.length === 0) return 0;
    const prevKey = getPreviousDateKey(todayUsage.label || '');
    if (prevKey) {
      const prevBin = heatmap.find((b) => b.date === prevKey);
      return prevBin?.totalTokens ?? 0;
    }
    return 0;
  })();
  $: todayDeltaPct = yesterdayTokens > 0
    ? ((todayUsage.totalTokens - yesterdayTokens) / yesterdayTokens) * 100
    : null;

  // 缓存省钱总计
  $: totalCacheSavingsUsd = models.reduce(
    (sum, m) => sum + (typeof m.estimatedCacheSavingsUsd === 'number' && m.estimatedCacheSavingsUsd > 0 ? m.estimatedCacheSavingsUsd : 0),
    0
  );

  // 日预算进度
  $: dailyBudgetUsd = $preferences.dailyBudgetUsd;
  $: dailyBudgetPct = dailyBudgetUsd && dailyBudgetUsd > 0
    ? (todayUsage.costUsd / dailyBudgetUsd) * 100
    : null;
  $: dailyBudgetLevel = dailyBudgetPct !== null ? getBudgetLevel(dailyBudgetPct) : 'ok';

  // 月预算进度与预估超支
  $: monthlyBudgetUsd = $preferences.monthlyBudgetUsd;
  $: monthlyBudgetPct = monthlyBudgetUsd && monthlyBudgetUsd > 0
    ? (monthlyUsage.costUsd / monthlyBudgetUsd) * 100
    : null;
  $: monthlyBudgetLevel = monthlyBudgetPct !== null ? getBudgetLevel(monthlyBudgetPct) : 'ok';
  $: projectedMonthCostUsd = (() => {
    if (monthlyUsage.costUsd <= 0 || monthlyUsage.activeDays < 2) return null;
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(todayUsage.label || '');
    const refDate = match
      ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
      : new Date();
    const dayOfMonth = Math.max(1, refDate.getDate());
    const daysInMonth = new Date(refDate.getFullYear(), refDate.getMonth() + 1, 0).getDate();
    if (dayOfMonth >= daysInMonth) return null;
    return (monthlyUsage.costUsd / dayOfMonth) * daysInMonth;
  })();
  $: isMonthlyProjectedOver = Boolean(
    monthlyBudgetUsd &&
    monthlyBudgetUsd > 0 &&
    monthlyBudgetPct !== null &&
    monthlyBudgetPct < 100 &&
    projectedMonthCostUsd !== null &&
    projectedMonthCostUsd > monthlyBudgetUsd
  );
</script>

<section class="kpi-section">
  <div class="dual-focal-grid">
    <div class="kpi-card focal-today tech-corners">
      <div class="kpi-top-row">
        <span class="kpi-pill pill-today">{$i18n.todayFocus}</span>
        <div class="kpi-top-right">
          {#if todayDeltaPct !== null}
            <span class="delta-chip" class:up={todayDeltaPct > 0} class:down={todayDeltaPct < 0}>
              {todayDeltaPct >= 0 ? '↑' : '↓'}{Math.abs(todayDeltaPct).toFixed(0)}%
            </span>
          {/if}
          <span class="kpi-cost">{formatCostOrZero(todayUsage.costUsd, $preferences)}</span>
        </div>
      </div>
      <div class="kpi-value highlight-today">{formatCompact(todayUsage.totalTokens)}</div>
      <div class="kpi-subline">
        <span>{todayUsage.messageCount} {$i18n.messagesShort}</span>
        <span>·</span>
        <span>{$i18n.inputShort} {formatCompact(todayUsage.inputTokens)}</span>
      </div>
      {#if dailyBudgetPct !== null && dailyBudgetUsd}
        <div class="budget-block" title={`${formatCostOrZero(todayUsage.costUsd, $preferences)} / ${formatCurrency(dailyBudgetUsd, $preferences)}`}>
          <div class="budget-row">
            <span class="budget-text budget-{dailyBudgetLevel}">
              {dailyBudgetPct >= 100 ? $i18n.budgetExceededLabel : $i18n.budgetUsedLabel(dailyBudgetPct)}
            </span>
            <span class="budget-limit">{formatCurrency(dailyBudgetUsd, $preferences)}</span>
          </div>
          <div class="budget-track">
            <div class="budget-fill budget-{dailyBudgetLevel}" style="width: {Math.min(100, Math.max(0, dailyBudgetPct))}%"></div>
          </div>
        </div>
      {/if}
    </div>

    <div class="kpi-card focal-month tech-corners">
      <div class="kpi-top-row">
        <span class="kpi-pill pill-month">{$i18n.monthlyCumulative} {monthlyUsage.label || ''}</span>
        <span class="kpi-cost">{formatCostOrZero(monthlyUsage.costUsd, $preferences)}</span>
      </div>
      <div class="kpi-value highlight-month">{formatCompact(monthlyUsage.totalTokens)}</div>
      <div class="kpi-subline">
        <span>{monthlyUsage.activeDays} {$i18n.activeDaysSuffix}</span>
        {#if monthlyUsage.dailyAvgTokens > 0}
          <span>·</span>
          <span>{$i18n.dailyAvgPrefix} {formatCompact(monthlyUsage.dailyAvgTokens)}</span>
        {/if}
      </div>
      {#if monthlyBudgetPct !== null && monthlyBudgetUsd}
        <div class="budget-block" title={`${formatCostOrZero(monthlyUsage.costUsd, $preferences)} / ${formatCurrency(monthlyBudgetUsd, $preferences)}`}>
          <div class="budget-row">
            <span class="budget-text budget-{monthlyBudgetLevel}">
              {#if monthlyBudgetPct >= 100}
                {$i18n.budgetExceededLabel}
              {:else if isMonthlyProjectedOver}
                {$i18n.budgetProjectedOverLabel}
              {:else}
                {$i18n.budgetUsedLabel(monthlyBudgetPct)}
              {/if}
            </span>
            <span class="budget-limit">{formatCurrency(monthlyBudgetUsd, $preferences)}</span>
          </div>
          <div class="budget-track">
            <div class="budget-fill budget-{monthlyBudgetLevel}" style="width: {Math.min(100, Math.max(0, monthlyBudgetPct))}%"></div>
          </div>
        </div>
      {/if}
    </div>
  </div>

  <div class="kpi-row">
    <div class="kpi-card compact">
      <div class="kpi-value">{formatCompact(summary.totalTokens)}</div>
      <div class="kpi-label">{$i18n.totalTokens}</div>
    </div>
    <div class="kpi-card compact">
      <div class="kpi-value">{pricing.pricedModelCount > 0 ? formatCurrency(pricing.totalCostUsd, $preferences) : '—'}</div>
      <div class="kpi-label">{$i18n.estCostShort}</div>
    </div>
  </div>

  <div class="kpi-row">
    <div class="kpi-card compact">
      <div class="kpi-value">{summary.activeSessionCount}</div>
      <div class="kpi-label">{$i18n.activeSessionsShort}</div>
    </div>
    <div class="kpi-card compact">
      <div class="kpi-value">{summary.messageCount}</div>
      <div class="kpi-label">{$i18n.messagesShort}</div>
    </div>
  </div>

  {#if totalCacheSavingsUsd > 0}
    <div class="savings-bar">
      <span class="savings-label">{$i18n.cacheSavingsLabel}</span>
      <span class="savings-value">{formatCurrency(totalCacheSavingsUsd, $preferences)}</span>
    </div>
  {/if}

  <div class="kpi-meta">
    {$i18n.sessionMetaSummary(summary.sessionCount, summary.archivedSessionCount, summary.estimatedSessionCount)}
  </div>
  {#if ttl.state !== 'idle'}
    <div class="ttl-bar ttl-{ttl.state}" title={$i18n.ttlActiveHint}>
      <span class="ttl-dot"></span>
      <span>Prompt Cache · {ttlText}</span>
    </div>
  {/if}
</section>

<style>
  .kpi-section {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .dual-focal-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
  }
  .kpi-card {
    background: var(--surface-glass);
    backdrop-filter: var(--glass-blur);
    -webkit-backdrop-filter: var(--glass-blur);
    border: 1px solid var(--line);
    border-radius: var(--radius);
    padding: 10px 11px;
    display: flex;
    flex-direction: column;
    gap: 3px;
    flex: 1;
    min-width: 0;
    position: relative;
    overflow: hidden;
    box-shadow: var(--shadow-elevated);
    transition: border-color 180ms var(--ease-spring);
  }
  .kpi-card:hover {
    border-color: var(--line-hover);
  }
  .kpi-card.focal-today::before,
  .kpi-card.focal-month::before {
    content: '';
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    height: 1px;
    background: var(--edge-highlight);
    opacity: 0.9;
  }
  .kpi-card.compact {
    padding: 8px 10px;
  }
  .kpi-value {
    font-size: 15px;
    font-weight: 600;
    color: var(--text-strong);
    font-family: var(--font-display);
    font-variant-numeric: tabular-nums;
    letter-spacing: -0.025em;
    line-height: 1.2;
  }
  .kpi-value.highlight-today {
    font-size: 19px;
    font-weight: 600;
    color: var(--accent-text);
  }
  .kpi-value.highlight-month {
    font-size: 19px;
    font-weight: 600;
    color: var(--text-strong);
  }
  .kpi-label {
    font-size: 10.5px;
    font-weight: 500;
    color: var(--muted);
  }
  .kpi-row {
    display: flex;
    gap: 8px;
  }
  .kpi-top-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 4px;
    margin-bottom: 1px;
  }
  .kpi-top-right {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    flex-shrink: 0;
  }
  .kpi-pill {
    font-size: 10px;
    font-weight: 600;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .pill-today { color: var(--accent-text); }
  .pill-month { color: var(--muted); }
  .delta-chip {
    font-size: 9px;
    font-family: var(--code-font);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    padding: 0 4px;
    border-radius: 999px;
    border: 1px solid var(--surface-line);
    background: var(--surface-subtle);
    color: var(--muted);
    line-height: 1.4;
  }
  .delta-chip.up {
    color: var(--warm);
    border-color: color-mix(in srgb, var(--warm) 30%, transparent);
    background: color-mix(in srgb, var(--warm) 10%, transparent);
  }
  .delta-chip.down {
    color: var(--emerald-text);
    border-color: color-mix(in srgb, var(--accent-emerald) 30%, transparent);
    background: color-mix(in srgb, var(--accent-emerald) 10%, transparent);
  }
  .kpi-cost {
    font-size: 10px;
    color: var(--muted);
    font-family: var(--code-font);
    font-variant-numeric: tabular-nums;
    flex-shrink: 0;
  }
  .kpi-subline {
    display: flex;
    align-items: center;
    gap: 4px;
    margin-top: 2px;
    font-size: 10px;
    color: var(--muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .budget-block {
    margin-top: 4px;
    display: flex;
    flex-direction: column;
    gap: 3px;
  }
  .budget-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 4px;
    font-size: 9.5px;
    font-family: var(--code-font);
    font-variant-numeric: tabular-nums;
  }
  .budget-text.budget-ok { color: var(--accent-text); }
  .budget-text.budget-warn { color: var(--warm); }
  .budget-text.budget-over { color: var(--danger); font-weight: 600; }
  .budget-limit {
    color: var(--muted);
    opacity: 0.85;
  }
  .budget-track {
    height: 2.5px;
    border-radius: 999px;
    background: var(--track-bg);
    overflow: hidden;
  }
  .budget-fill {
    height: 100%;
    border-radius: 999px;
    transition: width 0.35s var(--ease-spring);
  }
  .budget-fill.budget-ok { background: var(--accent); }
  .budget-fill.budget-warn { background: var(--warm); }
  .budget-fill.budget-over { background: var(--danger); }

  .savings-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 5px 10px;
    border-radius: var(--radius-sm);
    background: color-mix(in srgb, var(--accent-emerald) 9%, var(--surface-glass));
    border: 1px solid color-mix(in srgb, var(--accent-emerald) 26%, var(--line));
    font-size: 10.5px;
  }
  .savings-label {
    color: var(--muted);
    font-weight: 500;
  }
  .savings-value {
    font-family: var(--code-font);
    font-weight: 600;
    color: var(--emerald-text);
    font-variant-numeric: tabular-nums;
  }
  .kpi-meta {
    font-size: 10px;
    color: var(--muted);
    text-align: center;
    padding: 1px var(--spacing-xs) 0;
  }
  .ttl-bar {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 5px;
    padding: 3px 8px;
    border-radius: 999px;
    font-size: 10px;
    font-family: var(--code-font);
    border: 1px solid var(--surface-line);
    background: var(--surface-subtle);
    color: var(--muted);
    margin: 0 auto;
  }
  .ttl-dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
  }
  .ttl-warm {
    color: var(--text-strong);
    border-color: color-mix(in srgb, var(--accent-emerald) 38%, transparent);
    background: color-mix(in srgb, var(--accent-emerald) 10%, transparent);
  }
  .ttl-warm .ttl-dot { background: var(--accent-emerald); }
  .ttl-cooling {
    color: var(--warm);
    border-color: color-mix(in srgb, var(--warm) 38%, transparent);
    background: color-mix(in srgb, var(--warm) 10%, transparent);
  }
  .ttl-cooling .ttl-dot { background: var(--warm); }
  .ttl-cold .ttl-dot { background: var(--muted-soft); }

  @media (max-width: 260px) {
    .dual-focal-grid {
      grid-template-columns: 1fr;
    }
  }
</style>
