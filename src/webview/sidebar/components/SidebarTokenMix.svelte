<script lang="ts">
  import type { TokenBreakdown } from '../../../types';
  import { formatCompact } from '../../lib/formatters';
  import { i18n } from '../../lib/i18n';

  export let breakdown: TokenBreakdown;
  export let dateLabel = '';

  $: cacheTokens = breakdown.cacheReadTokens + breakdown.cacheWriteTokens;
  $: categorizedTotal = breakdown.inputTokens + breakdown.outputTokens + cacheTokens + breakdown.reasoningTokens;
  $: total = Math.max(categorizedTotal, 1);

  $: items = [
    { key: 'cache', label: $i18n.cacheShort, tokens: cacheTokens, pct: (cacheTokens / total) * 100, color: 'var(--accent-cache)' },
    { key: 'input', label: $i18n.inputShort, tokens: breakdown.inputTokens, pct: (breakdown.inputTokens / total) * 100, color: 'var(--accent)' },
    { key: 'output', label: $i18n.outputShort, tokens: breakdown.outputTokens, pct: (breakdown.outputTokens / total) * 100, color: 'var(--accent-emerald)' },
    { key: 'reasoning', label: $i18n.reasoningShort, tokens: breakdown.reasoningTokens, pct: (breakdown.reasoningTokens / total) * 100, color: 'var(--accent-indigo)' }
  ];

  const formatPct = (pct: number) => pct < 0.1 && pct > 0 ? '<0.1%' : `${pct.toFixed(1)}%`;
</script>

<section class="token-mix">
  <div class="section-header">
    <h3 class="section-label">{$i18n.tokenBreakdownTitle}</h3>
    <span class="section-date">{dateLabel ? `${$i18n.todayPrefix} ${dateLabel}` : $i18n.todayPrefix}</span>
  </div>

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
  .section-date {
    font-size: 10px;
    color: var(--muted);
    font-family: var(--code-font);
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
