<script lang="ts">
  import type { TokenBreakdown } from '../../../types';
  import { computeInputCacheHitRate } from '../../lib/deriveDashboardInsights';
  import { formatCompact } from '../../lib/formatters';
  import { i18n } from '../../lib/i18n';

  export let breakdown: TokenBreakdown;
  export let monthlyBreakdown: TokenBreakdown | null = null;
  export let dateLabel = '';
  export let monthLabel = '';

  let period: 'today' | 'month' = 'today';

  $: activeBreakdown = period === 'month' && monthlyBreakdown ? monthlyBreakdown : breakdown;
  $: activeDateLabel = period === 'month' ? monthLabel : dateLabel;
  $: cacheTokens = activeBreakdown.cacheReadTokens + activeBreakdown.cacheWriteTokens;
  $: categorizedTotal = activeBreakdown.inputTokens + activeBreakdown.outputTokens + cacheTokens + activeBreakdown.reasoningTokens;
  $: total = Math.max(categorizedTotal, 1);
  $: cacheHitRate = computeInputCacheHitRate(activeBreakdown.inputTokens, activeBreakdown.cacheReadTokens);

  $: items = [
    { key: 'cache', label: $i18n.cacheShort, tokens: cacheTokens, pct: (cacheTokens / total) * 100, color: 'var(--accent-cache)' },
    { key: 'input', label: $i18n.inputShort, tokens: activeBreakdown.inputTokens, pct: (activeBreakdown.inputTokens / total) * 100, color: 'var(--accent)' },
    { key: 'output', label: $i18n.outputShort, tokens: activeBreakdown.outputTokens, pct: (activeBreakdown.outputTokens / total) * 100, color: 'var(--accent-emerald)' },
    { key: 'reasoning', label: $i18n.reasoningShort, tokens: activeBreakdown.reasoningTokens, pct: (activeBreakdown.reasoningTokens / total) * 100, color: 'var(--accent-indigo)' }
  ];

  const formatPct = (pct: number) => pct < 0.1 && pct > 0 ? '<0.1%' : `${pct.toFixed(1)}%`;
</script>

<section class="token-mix">
  <div class="section-header">
    <h3 class="section-label">{$i18n.tokenBreakdownTitle}</h3>
    <div class="period-switch" role="group" aria-label={$i18n.tokenBreakdownTitle}>
      <button
        type="button"
        class="period-btn"
        class:active={period === 'today'}
        aria-pressed={period === 'today'}
        on:click={() => period = 'today'}
      >
        {$i18n.sidebarPeriodToday}
      </button>
      {#if monthlyBreakdown}
        <button
          type="button"
          class="period-btn"
          class:active={period === 'month'}
          aria-pressed={period === 'month'}
          on:click={() => period = 'month'}
        >
          {$i18n.sidebarPeriodMonth}
        </button>
      {/if}
    </div>
  </div>

  {#if activeDateLabel || cacheHitRate !== null}
    <div class="mix-meta-row">
      <span class="section-date">{activeDateLabel}</span>
      {#if cacheHitRate !== null}
        <span class="cache-hit-badge" title={$i18n.cacheHitFormulaHint}>
          {$i18n.cacheHitLabel} {cacheHitRate.toFixed(1)}%
        </span>
      {/if}
    </div>
  {/if}

  <div class="stacked-bar">
    {#each items as item}
      {#if item.tokens > 0}
        <div
          class="segment"
          style="width: {item.pct}%; background: {item.color}"
          title="{item.label}: {formatCompact(item.tokens)}"
        ></div>
      {/if}
    {/each}
  </div>

  <div class="legend">
    {#each items as item}
      <div class="legend-row">
        <div class="legend-dot" style="background: {item.color}"></div>
        <span class="legend-label">{item.label}</span>
        <span class="legend-value">{formatCompact(item.tokens)}</span>
        <span class="legend-pct">{formatPct(item.pct)}</span>
      </div>
    {/each}
  </div>
</section>

<style>
  .token-mix {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 10px 11px;
    background: var(--surface-glass);
    backdrop-filter: var(--glass-blur);
    -webkit-backdrop-filter: var(--glass-blur);
    border: 1px solid var(--line);
    border-radius: var(--radius);
    box-shadow: var(--shadow-elevated);
  }
  .section-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--spacing-xs);
  }
  .section-label {
    margin: 0;
    font-size: 11px;
    font-weight: 600;
    color: var(--text-strong);
  }
  .period-switch {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    padding: 2px;
    border-radius: 999px;
    background: var(--surface-subtle);
    border: 1px solid var(--surface-line);
  }
  .period-btn {
    border: 1px solid transparent;
    background: transparent;
    color: var(--muted);
    font-size: 9.5px;
    font-weight: 500;
    padding: 1px 6px;
    border-radius: 999px;
    cursor: pointer;
    line-height: 1.4;
    transition: background 140ms, color 140ms, border-color 140ms;
  }
  .period-btn:hover {
    color: var(--text-strong);
  }
  .period-btn.active {
    background: var(--pill-active-bg);
    border-color: var(--pill-active-border);
    color: var(--text-strong);
    font-weight: 600;
  }
  .mix-meta-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    min-height: 16px;
  }
  .section-date {
    font-size: 10px;
    color: var(--muted);
    font-family: var(--code-font);
  }
  .cache-hit-badge {
    font-size: 9.5px;
    font-family: var(--code-font);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    color: var(--emerald-text);
    background: color-mix(in srgb, var(--accent-emerald) 10%, var(--surface-subtle));
    border: 1px solid color-mix(in srgb, var(--accent-emerald) 28%, transparent);
    padding: 1px 6px;
    border-radius: 999px;
    margin-left: auto;
  }
  .stacked-bar {
    display: flex;
    height: 8px;
    border-radius: 999px;
    overflow: hidden;
    background: var(--track-bg);
    gap: 2px;
    padding: 1px;
  }
  .segment {
    height: 100%;
    border-radius: 999px;
    opacity: 0.88;
    transition: width 0.4s var(--ease-spring);
  }
  .legend {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .legend-row {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 2px 0;
  }
  .legend-dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    flex-shrink: 0;
  }
  .legend-label {
    font-size: 11px;
    color: var(--muted);
    flex: 1;
  }
  .legend-value {
    font-size: 11px;
    font-family: var(--font-display);
    font-weight: 600;
    color: var(--text-strong);
    font-variant-numeric: tabular-nums;
  }
  .legend-pct {
    font-size: 10px;
    font-family: var(--code-font);
    color: var(--muted);
    min-width: 36px;
    text-align: right;
    font-variant-numeric: tabular-nums;
  }
</style>
