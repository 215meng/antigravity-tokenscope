<script lang="ts">
  import type { ModelUsageBreakdown } from '../../types';
  import { formatNumber, formatUsd } from '../lib/formatters';
  import { i18n } from '../lib/i18n';
  import { formatModelDisplayName } from '../../modelAliases';

  export let models: ModelUsageBreakdown[];

  const DEFAULT_VISIBLE = 6;
  let sortMode: 'tokens' | 'cost' = 'tokens';
  let expanded = false;

  $: sortedModels = [...models].sort((a, b) => {
    if (sortMode === 'cost') {
      return (b.costUsd ?? -1) - (a.costUsd ?? -1) || b.totalTokens - a.totalTokens;
    }
    return b.totalTokens - a.totalTokens;
  });

  $: visibleModels = expanded ? sortedModels : sortedModels.slice(0, DEFAULT_VISIBLE);
  $: hasMore = sortedModels.length > DEFAULT_VISIBLE;
  $: totalCostAll = models.reduce((sum, m) => sum + (m.costUsd ?? 0), 0);
  $: maxMetric = sortMode === 'cost'
    ? Math.max(...models.map((m) => m.costUsd ?? 0), 0.0001)
    : Math.max(...models.map((m) => m.totalTokens), 1);
</script>

<article class="analytical-card">
  <div class="card-header">
    <div class="header-left">
      <h2 class="section-title">{$i18n.modelUsageTitle}</h2>
      <div class="card-meta">{$i18n.modelUsageSubtitle}</div>
    </div>
    <div class="sort-tabs" role="group">
      <button class="sort-tab" class:active={sortMode === 'tokens'} type="button" on:click={() => sortMode = 'tokens'}>{$i18n.sortByTokens}</button>
      <button class="sort-tab" class:active={sortMode === 'cost'} type="button" on:click={() => sortMode = 'cost'}>{$i18n.sortByCost}</button>
    </div>
  </div>

  <div class="card-body">
    {#if visibleModels.length > 0}
      <div class="model-list">
        {#each visibleModels as model (model.model)}
          {@const metricVal = sortMode === 'cost' ? (model.costUsd ?? 0) : model.totalTokens}
          {@const costSharePct = totalCostAll > 0 && model.costUsd ? (model.costUsd / totalCostAll) * 100 : 0}
          <div class="model-item">
            <div class="model-info">
              <span class="model-name" title={formatModelDisplayName(model.model)}>{formatModelDisplayName(model.model)}</span>
              <span class="model-stats">
                {formatNumber(model.totalTokens)} Tokens • {model.sessionCount} {$i18n.sessionsCountSuffix}
                {#if model.pricingStatus === 'priced' && model.costUsd !== undefined}
                  • {formatUsd(model.costUsd)}{#if costSharePct >= 0.5} <span class="cost-share">({costSharePct.toFixed(0)}%)</span>{/if}
                {:else if model.pricingNote}
                  • {model.pricingNote === 'No LiteLLM pricing match.' || model.pricingNote === '未匹配 LiteLLM 价格表' ? $i18n.noPricingMatch : model.pricingNote}
                {/if}
              </span>
            </div>
            <div class="bar-container">
              <div class="bar" class:cost-mode={sortMode === 'cost'} style="width: {(metricVal / maxMetric) * 100}%"></div>
            </div>
          </div>
        {/each}
      </div>
      {#if hasMore}
        <button class="expand-btn" type="button" on:click={() => expanded = !expanded}>
          {expanded ? $i18n.collapseModels : $i18n.showAllModels(sortedModels.length)}
        </button>
      {/if}
    {:else}
      <div class="empty-state">{$i18n.emptyModels}</div>
    {/if}
  </div>
</article>

<style>
  .analytical-card {
    background: var(--surface-glass, var(--panel));
    border: 1px solid var(--line);
    border-radius: var(--radius);
    display: flex;
    flex-direction: column;
    overflow: hidden;
    box-shadow: var(--shadow-elevated);
    flex: 1;
    position: relative;
  }
  .analytical-card::before {
    content: '';
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    height: 1px;
    background: var(--edge-highlight);
    opacity: 0.45;
  }
  .card-header {
    padding: var(--spacing-sm) var(--spacing-md);
    border-bottom: 1px solid var(--line);
    display: flex;
    justify-content: space-between;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    background: var(--surface-subtle);
  }
  .header-left {
    display: flex;
    align-items: baseline;
    gap: 10px;
  }
  .section-title {
    margin: 0;
    font-size: 12px;
    font-weight: 600;
    color: var(--text);
    text-transform: uppercase;
    letter-spacing: 0.06em;
  }
  .card-meta {
    font-size: 11px;
    color: var(--muted);
  }
  .sort-tabs {
    display: inline-flex;
    border: 1px solid var(--surface-line);
    border-radius: 999px;
    padding: 2px;
    background: var(--surface-subtle);
  }
  .sort-tab {
    border: none;
    background: transparent;
    color: var(--muted);
    font-size: 10px;
    font-weight: 600;
    padding: 2px 9px;
    border-radius: 999px;
    cursor: pointer;
    transition: background 140ms, color 140ms;
  }
  .sort-tab.active {
    background: color-mix(in srgb, var(--accent) 18%, var(--panel));
    color: var(--text);
  }
  .card-body {
    padding: var(--spacing-md);
    display: flex;
    flex-direction: column;
    gap: 12px;
  }
  .model-list {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }
  .model-item {
    display: flex;
    flex-direction: column;
    gap: 5px;
  }
  .model-info {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    flex-wrap: wrap;
    gap: 4px 10px;
    font-size: 12px;
  }
  .model-name {
    font-weight: 600;
    color: var(--text);
    font-family: var(--code-font);
    min-width: 0;
    word-break: break-word;
  }
  .model-stats {
    color: var(--muted);
    font-size: 11px;
    font-variant-numeric: tabular-nums;
  }
  .cost-share {
    color: var(--accent-strong);
    font-weight: 500;
  }
  .bar-container {
    height: 7px;
    background: var(--track-bg, var(--surface-line));
    border-radius: 999px;
    overflow: hidden;
  }
  .bar {
    height: 100%;
    background: linear-gradient(90deg, var(--accent), var(--accent-emerald, var(--accent-strong)));
    border-radius: 999px;
    transition: width 0.5s var(--ease-spring, ease);
  }
  .bar.cost-mode {
    background: linear-gradient(90deg, var(--accent-emerald, var(--accent)), var(--warm));
  }
  .expand-btn {
    border: 1px dashed var(--line);
    background: transparent;
    color: var(--muted);
    border-radius: 8px;
    padding: 6px 12px;
    font-size: 11px;
    cursor: pointer;
    transition: border-color 140ms, color 140ms;
  }
  .expand-btn:hover {
    border-color: var(--accent);
    color: var(--text);
  }
  .empty-state {
    color: var(--muted);
    font-size: 12px;
    text-align: center;
    padding: var(--spacing-lg) 0;
  }
</style>
