<script lang="ts">
  import type { DashboardState } from '../../../types';
  import { createEmptyPeriodUsage, type PeriodUsageSummary } from '../../../core/usageSummary';
  import { formatCompact, formatUsd } from '../../lib/formatters';
  import { computeCacheTtlFreshness } from '../../lib/deriveDashboardInsights';
  import { i18n } from '../../lib/i18n';

  export let summary: DashboardState['summary'];
  export let pricing: DashboardState['pricing'];
  export let monthlyUsage: PeriodUsageSummary = createEmptyPeriodUsage();
  export let todayUsage: PeriodUsageSummary = createEmptyPeriodUsage();
  export let lastActivityAt: number | undefined = undefined;
  $: ttl = computeCacheTtlFreshness(lastActivityAt);
  $: ttlText = ttl.state === 'warm'
    ? $i18n.ttlWarmLabel
    : ttl.state === 'cooling'
      ? $i18n.ttlCoolingLabel
      : $i18n.ttlColdLabel;
</script>

<section class="kpi-section">
  <div class="dual-focal-grid">
    <div class="kpi-card focal-today tech-corners">
      <div class="kpi-top-row">
        <span class="kpi-pill pill-today">{$i18n.todayFocus}</span>
        <span class="kpi-cost">{todayUsage.costUsd > 0 ? formatUsd(todayUsage.costUsd) : '$0.00'}</span>
      </div>
      <div class="kpi-value highlight-today">{formatCompact(todayUsage.totalTokens)}</div>
      <div class="kpi-subline">
        <span>{todayUsage.messageCount} {$i18n.messagesShort}</span>
        <span>·</span>
        <span>{$i18n.inputShort} {formatCompact(todayUsage.inputTokens)}</span>
      </div>
    </div>

    <div class="kpi-card focal-month tech-corners">
      <div class="kpi-top-row">
        <span class="kpi-pill pill-month">{$i18n.monthlyCumulative} {monthlyUsage.label || ''}</span>
        <span class="kpi-cost">{monthlyUsage.costUsd > 0 ? formatUsd(monthlyUsage.costUsd) : '$0.00'}</span>
      </div>
      <div class="kpi-value highlight-month">{formatCompact(monthlyUsage.totalTokens)}</div>
      <div class="kpi-subline">
        <span>{monthlyUsage.activeDays} {$i18n.activeDaysSuffix}</span>
        {#if monthlyUsage.dailyAvgTokens > 0}
          <span>·</span>
          <span>{$i18n.dailyAvgPrefix} {formatCompact(monthlyUsage.dailyAvgTokens)}</span>
        {/if}
      </div>
    </div>
  </div>

  <div class="kpi-row">
    <div class="kpi-card compact">
      <div class="kpi-value">{formatCompact(summary.totalTokens)}</div>
      <div class="kpi-label">{$i18n.totalTokens}</div>
    </div>
    <div class="kpi-card compact">
      <div class="kpi-value">{pricing.pricedModelCount > 0 ? formatUsd(pricing.totalCostUsd) : '—'}</div>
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
  .kpi-pill {
    font-size: 10px;
    font-weight: 600;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .pill-today { color: var(--accent-text); }
  .pill-month { color: var(--muted); }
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
