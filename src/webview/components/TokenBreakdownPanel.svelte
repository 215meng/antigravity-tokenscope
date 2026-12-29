<script lang="ts">
  import type { ActivityHeatmapBin, TokenBreakdown } from '../../types';
  import { computeInputCacheHitRate } from '../lib/deriveDashboardInsights';
  import { formatCompact, formatCurrency, formatNumber } from '../lib/formatters';
  import { formatModelDisplayName } from '../../modelAliases';
  import { i18n } from '../lib/i18n';
  import { preferences, updatePreferences, type BreakdownPeriod } from '../lib/preferencesStore';

  export let breakdown: TokenBreakdown;
  export let dateLabel = '';
  export let monthBreakdown: TokenBreakdown | undefined = undefined;
  export let monthLabel = '';
  export let last30DaysBreakdown: TokenBreakdown | undefined = undefined;
  export let selectedDayBin: ActivityHeatmapBin | null = null;
  export let onClearSelectedDay: (() => void) | undefined = undefined;
  export let onViewDaySessions: ((date: string) => void) | undefined = undefined;
  export let totalCacheSavingsUsd = 0;

  let activePeriod: BreakdownPeriod = $preferences.breakdownPeriod;

  function setPeriod(next: BreakdownPeriod) {
    activePeriod = next;
    updatePreferences({ breakdownPeriod: next });
  }

  $: isDayPinned = selectedDayBin !== null;
  $: activeBreakdown = isDayPinned && selectedDayBin
    ? selectedDayBin
    : activePeriod === 'month' && monthBreakdown
      ? monthBreakdown
      : activePeriod === '30d' && last30DaysBreakdown
        ? last30DaysBreakdown
        : breakdown;
  $: activeDateMeta = isDayPinned && selectedDayBin
    ? `${$i18n.selectedDayPrefix} · ${selectedDayBin.date}`
    : activePeriod === 'month'
      ? (monthLabel || $i18n.periodMonth)
      : activePeriod === '30d'
        ? $i18n.period30d
        : (dateLabel ? `${$i18n.todayPrefix} (${dateLabel})` : $i18n.todayPrefix);
  $: activeFocusLabel = isDayPinned && selectedDayBin
    ? selectedDayBin.date
    : activePeriod === 'month'
      ? $i18n.monthlyCumulative
      : activePeriod === '30d'
        ? $i18n.last30Days
        : $i18n.todayFocus;
  $: hasSwitcher = !isDayPinned && Boolean(monthBreakdown || last30DaysBreakdown);
  $: pinnedModels = isDayPinned && selectedDayBin?.modelTokens
    ? Object.entries(selectedDayBin.modelTokens).slice(0, 4)
    : [];

  $: cacheTokens = activeBreakdown.cacheReadTokens + activeBreakdown.cacheWriteTokens;
  $: categorizedTotal = activeBreakdown.inputTokens + activeBreakdown.outputTokens + cacheTokens + activeBreakdown.reasoningTokens;
  $: total = Math.max(categorizedTotal, 1);
  $: cacheHitPct = computeInputCacheHitRate(activeBreakdown.inputTokens, activeBreakdown.cacheReadTokens);

  $: items = [
    { key: 'cache', label: $i18n.cacheLabel, tokens: cacheTokens, pct: (cacheTokens / total) * 100 },
    { key: 'input', label: $i18n.inputLabel, tokens: activeBreakdown.inputTokens, pct: (activeBreakdown.inputTokens / total) * 100 },
    { key: 'output', label: $i18n.outputLabel, tokens: activeBreakdown.outputTokens, pct: (activeBreakdown.outputTokens / total) * 100 },
    { key: 'reasoning', label: $i18n.reasoningLabel, tokens: activeBreakdown.reasoningTokens, pct: (activeBreakdown.reasoningTokens / total) * 100 }
  ];

  const formatPct = (pct: number) => pct < 0.1 && pct > 0 ? '<0.1%' : `${pct.toFixed(1)}%`;
</script>

<article class="analytical-card frosted-card tech-corners">
  <div class="card-header">
    <div>
      <h2 class="section-title">{$i18n.tokenBreakdownTitle}</h2>
      <div class="card-meta">{activeDateMeta}</div>
    </div>
    {#if isDayPinned && onClearSelectedDay}
      <button class="clear-day-btn" type="button" on:click={onClearSelectedDay}>× {$i18n.clearSelectedDay}</button>
    {:else if hasSwitcher}
      <div class="period-tabs" role="tablist">
        <button class="period-tab" class:active={activePeriod === 'today'} type="button" on:click={() => setPeriod('today')}>{$i18n.periodToday}</button>
        {#if monthBreakdown}
          <button class="period-tab" class:active={activePeriod === 'month'} type="button" on:click={() => setPeriod('month')}>{$i18n.periodMonth}</button>
        {/if}
        {#if last30DaysBreakdown}
          <button class="period-tab" class:active={activePeriod === '30d'} type="button" on:click={() => setPeriod('30d')}>{$i18n.period30d}</button>
        {/if}
      </div>
    {/if}
  </div>

  <div class="card-body">
    <div class="total-header-row">
      <div class="total-display">
        <span class="total-number">{formatNumber(activeBreakdown.totalTokens)}</span>
        <span class="total-label">{activeFocusLabel}</span>
      </div>
      {#if cacheHitPct !== null}
        <span class="cache-hit-badge" title={$i18n.cacheHitFormulaHint}>
          {$i18n.cacheHitLabel} {formatPct(cacheHitPct)}
        </span>
      {/if}
    </div>

    <div class="stacked-bar">
      {#each items as item}
        {#if item.tokens > 0}
          <div class="segment {item.key}" style="width: {item.pct}%" title="{item.label}: {formatNumber(item.tokens)}"></div>
        {/if}
      {/each}
    </div>

    <div class="legend">
      {#each items as item}
        <div class="legend-item">
          <div class="legend-left">
            <span class="legend-dot {item.key}"></span>
            <span class="legend-label">{item.label}</span>
          </div>
          <div class="legend-right">
            <span class="legend-value">{formatNumber(item.tokens)}</span>
            <span class="legend-pct">{formatPct(item.pct)}</span>
          </div>
        </div>
      {/each}
    </div>

    <div class="coverage-copy">
      <span>{$i18n.classifiedTotal}: {formatNumber(categorizedTotal)}</span>
      {#if activeBreakdown.totalTokens !== categorizedTotal}
        <span>· {formatPct(categorizedTotal / Math.max(activeBreakdown.totalTokens, 1) * 100)} {$i18n.classifiedPct}</span>
      {/if}
    </div>

    {#if isDayPinned && selectedDayBin}
      {#if pinnedModels.length > 0}
        <div class="pinned-models">
          <div class="pinned-title">{$i18n.topModelLabel}</div>
          {#each pinnedModels as [m, tok]}
            <div class="pinned-row">
              <span class="pinned-name">{formatModelDisplayName(m)}</span>
              <span class="pinned-val">{formatCompact(tok)}</span>
            </div>
          {/each}
        </div>
      {/if}
      {#if onViewDaySessions}
        <button class="day-sessions-btn" type="button" on:click={() => onViewDaySessions?.(selectedDayBin.date)}>
          {$i18n.viewDaySessions}
        </button>
      {/if}
    {:else if totalCacheSavingsUsd > 0.01}
      <div class="savings-pill">
        <span>{$i18n.cacheSavingsLabel}</span>
        <strong>{formatCurrency(totalCacheSavingsUsd, $preferences)}</strong>
      </div>
    {/if}
  </div>
</article>

<style>
  .analytical-card {
    display: flex;
    flex-direction: column;
    overflow: hidden;
  }
  .analytical-card::before {
    content: '';
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    height: 1px;
    background: var(--edge-highlight);
    opacity: 0.9;
    pointer-events: none;
  }
  .card-header {
    padding: 12px 16px;
    border-bottom: 1px solid var(--surface-line);
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }
  .section-title {
    margin: 0;
    font-size: 13px;
    font-weight: 600;
    color: var(--text-strong);
    letter-spacing: -0.01em;
  }
  .card-meta {
    font-size: 11px;
    color: var(--muted);
    margin-top: 1px;
  }
  .period-tabs {
    display: inline-flex;
    border: 1px solid var(--surface-line);
    border-radius: 999px;
    padding: 2px;
    background: var(--surface-subtle);
  }
  .period-tab {
    border: 1px solid transparent;
    background: transparent;
    color: var(--muted);
    font-size: 11px;
    font-weight: 500;
    padding: 2px 8px;
    border-radius: 999px;
    cursor: pointer;
    transition: background 140ms, color 140ms, border-color 140ms;
  }
  .period-tab:hover {
    color: var(--text-strong);
  }
  .period-tab.active {
    background: var(--pill-active-bg);
    border-color: var(--pill-active-border);
    color: var(--text-strong);
    font-weight: 600;
  }
  .card-body {
    padding: 16px;
    display: flex;
    flex-direction: column;
    gap: 14px;
  }
  .total-header-row {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 8px;
  }
  .cache-hit-badge {
    padding: 3px 9px;
    border-radius: 999px;
    font-size: 11px;
    font-weight: 600;
    font-family: var(--code-font);
    font-variant-numeric: tabular-nums;
    color: var(--text-strong);
    background: color-mix(in srgb, var(--accent-emerald) 18%, transparent);
    border: 1px solid color-mix(in srgb, var(--accent-emerald) 38%, transparent);
    white-space: nowrap;
  }
  .total-display {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
  }
  .total-number {
    font-size: 26px;
    font-weight: 600;
    color: var(--text-strong);
    line-height: 1.08;
    font-family: var(--font-display);
    font-variant-numeric: tabular-nums;
    letter-spacing: -0.03em;
  }
  .total-label {
    font-size: 11px;
    color: var(--muted);
    margin-top: 2px;
  }
  .stacked-bar {
    display: flex;
    height: 10px;
    border-radius: 999px;
    overflow: hidden;
    background: var(--track-bg);
    width: 100%;
    gap: 2px;
    padding: 1px;
  }
  .segment {
    height: 100%;
    border-radius: 999px;
    opacity: 0.88;
    transition: width 0.55s var(--ease-spring);
  }
  .cache { background: var(--accent-cache); }
  .input { background: var(--accent); }
  .output { background: var(--accent-emerald); }
  .reasoning { background: var(--accent-indigo); }

  .legend {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .legend-item {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 8px 6px;
    border-bottom: 1px solid var(--surface-line);
    transition: background 140ms;
    border-radius: 6px;
  }
  .legend-item:last-child {
    border-bottom: none;
  }
  .legend-item:hover {
    background: var(--surface-subtle);
  }
  .legend-left {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }
  .legend-dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    flex-shrink: 0;
  }
  .legend-label {
    font-size: 12px;
    color: var(--text);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .legend-right {
    display: flex;
    align-items: baseline;
    gap: 10px;
    flex-shrink: 0;
  }
  .legend-value {
    font-size: 12px;
    font-weight: 600;
    color: var(--text-strong);
    font-family: var(--font-display);
    font-variant-numeric: tabular-nums;
  }
  .legend-pct {
    color: var(--muted);
    font-size: 11px;
    font-family: var(--code-font);
    font-variant-numeric: tabular-nums;
    width: 44px;
    text-align: right;
  }
  .coverage-copy {
    display: flex;
    gap: 6px;
    flex-wrap: wrap;
    color: var(--muted);
    font-size: 11px;
    padding-top: 2px;
  }
  .clear-day-btn {
    border: 1px solid color-mix(in srgb, var(--accent) 34%, transparent);
    background: color-mix(in srgb, var(--accent) 12%, transparent);
    color: var(--accent-text);
    border-radius: 999px;
    padding: 2px 9px;
    font-size: 10.5px;
    font-weight: 500;
    cursor: pointer;
  }
  .pinned-models {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 9px 10px;
    border-radius: var(--radius-sm);
    background: var(--surface-subtle);
    border: 1px solid var(--surface-line);
  }
  .pinned-title {
    font-size: 10px;
    font-weight: 600;
    color: var(--muted);
    margin-bottom: 1px;
  }
  .pinned-row {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 8px;
    font-size: 11px;
  }
  .pinned-name {
    font-family: var(--code-font);
    color: var(--text-strong);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .pinned-val {
    font-family: var(--code-font);
    color: var(--muted);
    flex-shrink: 0;
  }
  .savings-pill {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 7px 10px;
    border-radius: var(--radius-sm);
    background: color-mix(in srgb, var(--accent-emerald) 10%, transparent);
    border: 1px solid color-mix(in srgb, var(--accent-emerald) 28%, transparent);
    font-size: 11px;
    color: var(--text);
  }
  .savings-pill strong {
    font-family: var(--code-font);
    color: var(--emerald-text);
  }
  .day-sessions-btn {
    width: 100%;
    border: 1px solid color-mix(in srgb, var(--accent) 32%, var(--line));
    background: color-mix(in srgb, var(--accent) 10%, transparent);
    color: var(--accent-text);
    border-radius: var(--radius-sm);
    padding: 6px 10px;
    font-size: 11px;
    font-weight: 500;
    cursor: pointer;
    text-align: center;
    transition: border-color 140ms, background 140ms;
  }
  .day-sessions-btn:hover {
    border-color: var(--accent);
    background: color-mix(in srgb, var(--accent) 16%, transparent);
  }
</style>
