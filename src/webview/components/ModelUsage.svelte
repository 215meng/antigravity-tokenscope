<script lang="ts">
  import type { ModelUsageBreakdown } from '../../types';
  import { formatCompact, formatCurrency, formatNumber } from '../lib/formatters';
  import { i18n } from '../lib/i18n';
  import {
    preferences,
    updatePreferences,
    type ModelSortMode,
    type ModelViewMode
  } from '../lib/preferencesStore';
  import { formatModelDisplayName } from '../../modelAliases';

  export let models: ModelUsageBreakdown[];
  export let onSelectModel: ((model: string) => void) | undefined = undefined;

  const DEFAULT_VISIBLE = 6;
  const SERIES_COLORS = [
    'var(--accent)',
    'var(--accent-indigo)',
    'var(--accent-cache)',
    'var(--accent-emerald)'
  ];

  let sortMode: ModelSortMode = $preferences.modelSort;
  let viewMode: ModelViewMode = $preferences.modelViewMode;
  let expanded = false;

  function selectSort(next: ModelSortMode) {
    sortMode = next;
    updatePreferences({ modelSort: next });
  }

  function selectView(next: ModelViewMode) {
    viewMode = next;
    updatePreferences({ modelViewMode: next });
  }

  $: sortedModels = [...models].sort((a, b) => {
    if (sortMode === 'cost') {
      return (b.costUsd ?? -1) - (a.costUsd ?? -1) || b.totalTokens - a.totalTokens;
    }
    if (sortMode === 'cacheHit') {
      return (b.cacheHitRate ?? -1) - (a.cacheHitRate ?? -1) || b.totalTokens - a.totalTokens;
    }
    return b.totalTokens - a.totalTokens;
  });

  $: visibleModels = expanded ? sortedModels : sortedModels.slice(0, DEFAULT_VISIBLE);
  $: hasMore = sortedModels.length > DEFAULT_VISIBLE;
  $: totalCostAll = models.reduce((sum, m) => sum + (m.costUsd ?? 0), 0);
  $: maxMetric = sortMode === 'cost'
    ? Math.max(...models.map((m) => m.costUsd ?? 0), 0.0001)
    : sortMode === 'cacheHit'
      ? 100
      : Math.max(...models.map((m) => m.totalTokens), 1);
</script>

<article class="analytical-card frosted-card">
  <div class="card-header">
    <div class="header-left">
      <h2 class="section-title">{$i18n.modelUsageTitle}</h2>
      <div class="card-meta">{$i18n.modelUsageSubtitle}</div>
    </div>
    <div class="header-controls">
      <div class="sort-tabs" role="group" aria-label="Model view">
        <button class="sort-tab" class:active={viewMode === 'bars'} type="button" on:click={() => selectView('bars')}>{$i18n.viewBars}</button>
        <button class="sort-tab" class:active={viewMode === 'matrix'} type="button" on:click={() => selectView('matrix')}>{$i18n.viewMatrix}</button>
      </div>
      <div class="sort-tabs" role="group" aria-label="Model sort">
        <button class="sort-tab" class:active={sortMode === 'tokens'} type="button" on:click={() => selectSort('tokens')}>{$i18n.sortByTokens}</button>
        <button class="sort-tab" class:active={sortMode === 'cost'} type="button" on:click={() => selectSort('cost')}>{$i18n.sortByCost}</button>
        <button class="sort-tab" class:active={sortMode === 'cacheHit'} type="button" on:click={() => selectSort('cacheHit')}>{$i18n.sortByCacheHit}</button>
      </div>
    </div>
  </div>

  <div class="card-body">
    {#if visibleModels.length > 0}
      {#if viewMode === 'matrix'}
        <div class="matrix-scroll">
          <table class="matrix-table">
            <thead>
              <tr>
                <th>{$i18n.colModel}</th>
                <th class="num">{$i18n.colTokens}</th>
                <th class="num">{$i18n.colCost}</th>
                <th class="num">{$i18n.colEffRate}</th>
                <th class="num">{$i18n.colCacheHit}</th>
                <th class="num">{$i18n.colSavings}</th>
              </tr>
            </thead>
            <tbody>
              {#each visibleModels as model (model.model)}
                <tr
                  class:clickable-row={Boolean(onSelectModel)}
                  tabindex={onSelectModel ? 0 : undefined}
                  on:click={() => onSelectModel?.(model.model)}
                  on:keydown={(e) => { if (onSelectModel && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onSelectModel(model.model); } }}
                >
                  <td class="m-name" title={formatModelDisplayName(model.model)}>
                    <span>{formatModelDisplayName(model.model)}</span>
                    <span class="m-sessions">{model.sessionCount}</span>
                  </td>
                  <td class="num mono">{formatCompact(model.totalTokens)}</td>
                  <td class="num mono strong">
                    {#if model.pricingStatus === 'priced' && model.costUsd !== undefined}
                      {formatCurrency(model.costUsd, $preferences)}
                    {:else}
                      —
                    {/if}
                  </td>
                  <td class="num mono muted">
                    {#if model.effectiveUsdPer1M !== undefined && model.pricingStatus === 'priced'}
                      {formatCurrency(model.effectiveUsdPer1M, $preferences)}{$i18n.effectiveRateSuffix}
                    {:else}
                      —
                    {/if}
                  </td>
                  <td class="num mono hit-cell" title={$i18n.cacheHitFormulaHint}>
                    {model.cacheHitRate !== undefined ? `${model.cacheHitRate.toFixed(0)}%` : '—'}
                  </td>
                  <td class="num mono hit-cell">
                    {model.estimatedCacheSavingsUsd && model.estimatedCacheSavingsUsd > 0.001
                      ? formatCurrency(model.estimatedCacheSavingsUsd, $preferences)
                      : '—'}
                  </td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      {:else}
        <div class="model-list">
          {#each visibleModels as model, idx (model.model)}
            {@const metricVal = sortMode === 'cost' ? (model.costUsd ?? 0) : sortMode === 'cacheHit' ? (model.cacheHitRate ?? 0) : model.totalTokens}
            {@const costSharePct = totalCostAll > 0 && model.costUsd ? (model.costUsd / totalCostAll) * 100 : 0}
            {@const barColor = SERIES_COLORS[idx % SERIES_COLORS.length]}
            <button
              type="button"
              class="model-item"
              class:clickable={Boolean(onSelectModel)}
              on:click={() => onSelectModel?.(model.model)}
            >
              <div class="model-info">
                <div class="model-name-wrap">
                  <span class="model-name" title={formatModelDisplayName(model.model)}>{formatModelDisplayName(model.model)}</span>
                  {#if model.cacheHitRate !== undefined}
                    <span class="hit-badge" title={$i18n.cacheHitFormulaHint}>{model.cacheHitRate.toFixed(0)}% hit</span>
                  {/if}
                  {#if model.effectiveUsdPer1M !== undefined && model.pricingStatus === 'priced'}
                    <span class="rate-badge">{formatCurrency(model.effectiveUsdPer1M, $preferences)}{$i18n.effectiveRateSuffix}</span>
                  {/if}
                </div>
                <span class="model-stats">
                  {formatNumber(model.totalTokens)} Tokens · {model.sessionCount} {$i18n.sessionsCountSuffix}
                  {#if model.pricingStatus === 'priced' && model.costUsd !== undefined}
                    · {formatCurrency(model.costUsd, $preferences)}{#if costSharePct >= 0.5} <span class="cost-share">({costSharePct.toFixed(0)}%)</span>{/if}
                  {:else if model.pricingNote}
                    · {model.pricingNote === 'No LiteLLM pricing match.' || model.pricingNote === '未匹配 LiteLLM 价格表' ? $i18n.noPricingMatch : model.pricingNote}
                  {/if}
                </span>
              </div>
              <div class="bar-container">
                <div class="bar" style="width: {Math.max(1, (metricVal / maxMetric) * 100)}%; background: {barColor};"></div>
              </div>
            </button>
          {/each}
        </div>
      {/if}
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
    display: flex;
    flex-direction: column;
    overflow: hidden;
    flex: 1;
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
    flex-wrap: wrap;
    gap: 8px;
  }
  .header-left {
    display: flex;
    align-items: baseline;
    gap: 10px;
  }
  .header-controls {
    display: flex;
    align-items: center;
    gap: 6px;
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
  }
  .sort-tabs {
    display: inline-flex;
    border: 1px solid var(--surface-line);
    border-radius: 999px;
    padding: 2px;
    background: var(--surface-subtle);
  }
  .sort-tab {
    border: 1px solid transparent;
    background: transparent;
    color: var(--muted);
    font-size: 11px;
    font-weight: 500;
    padding: 2px 9px;
    border-radius: 999px;
    cursor: pointer;
    transition: background 140ms, color 140ms, border-color 140ms;
  }
  .sort-tab.active {
    background: var(--pill-active-bg);
    border-color: var(--pill-active-border);
    color: var(--text-strong);
    font-weight: 600;
  }
  .card-body {
    padding: 14px 16px 16px;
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
    gap: 6px;
    border: 1px solid transparent;
    background: transparent;
    padding: 5px 6px;
    margin: -5px -6px;
    border-radius: var(--radius-sm);
    text-align: left;
    width: calc(100% + 12px);
    transition: background 140ms, border-color 140ms;
  }
  .model-item.clickable {
    cursor: pointer;
  }
  .model-item.clickable:hover {
    background: var(--surface-subtle);
    border-color: var(--line);
  }
  .model-name-wrap {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 5px;
    min-width: 0;
  }
  .hit-badge,
  .rate-badge {
    font-size: 9.5px;
    font-family: var(--code-font);
    padding: 1px 5px;
    border-radius: 999px;
    border: 1px solid var(--surface-line);
    background: var(--surface-subtle);
    color: var(--muted);
    white-space: nowrap;
  }
  .hit-badge {
    color: var(--emerald-text);
    border-color: color-mix(in srgb, var(--accent-emerald) 28%, transparent);
    background: color-mix(in srgb, var(--accent-emerald) 9%, transparent);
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
    font-weight: 500;
    color: var(--text-strong);
    font-family: var(--code-font);
    font-size: 11.5px;
    min-width: 0;
    word-break: break-word;
  }
  .model-stats {
    color: var(--muted);
    font-size: 11px;
    font-variant-numeric: tabular-nums;
  }
  .cost-share {
    color: var(--accent-text);
    font-weight: 600;
  }
  .bar-container {
    height: 6px;
    background: var(--track-bg);
    border-radius: 999px;
    overflow: hidden;
  }
  .bar {
    height: 100%;
    border-radius: 999px;
    opacity: 0.85;
    transition: width 0.5s var(--ease-spring);
  }
  .matrix-scroll {
    overflow-x: auto;
  }
  .matrix-table {
    width: 100%;
    border-collapse: collapse;
    font-size: 11.5px;
  }
  .matrix-table th {
    text-align: left;
    padding: 6px 8px;
    font-size: 10.5px;
    font-weight: 600;
    color: var(--muted);
    border-bottom: 1px solid var(--surface-line);
    white-space: nowrap;
  }
  .matrix-table td {
    padding: 8px 8px;
    border-bottom: 1px solid var(--surface-line);
    vertical-align: middle;
    white-space: nowrap;
  }
  .matrix-table tbody tr:last-child td {
    border-bottom: none;
  }
  .matrix-table tbody tr.clickable-row {
    cursor: pointer;
    transition: background 120ms;
  }
  .matrix-table tbody tr.clickable-row:hover {
    background: var(--surface-subtle);
  }
  .matrix-table .num {
    text-align: right;
    font-variant-numeric: tabular-nums;
  }
  .matrix-table .mono {
    font-family: var(--code-font);
    font-size: 11px;
  }
  .matrix-table .strong {
    color: var(--text-strong);
    font-weight: 600;
  }
  .matrix-table .muted {
    color: var(--muted);
  }
  .matrix-table .hit-cell {
    color: var(--emerald-text);
  }
  .m-name {
    font-family: var(--code-font);
    font-size: 11.5px;
    font-weight: 500;
    color: var(--text-strong);
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .m-sessions {
    font-size: 9.5px;
    color: var(--muted);
    padding: 0 5px;
    border-radius: 999px;
    border: 1px solid var(--surface-line);
    background: var(--surface-subtle);
  }
  .expand-btn {
    border: 1px dashed var(--line-strong);
    background: transparent;
    color: var(--muted);
    border-radius: var(--radius-sm);
    padding: 6px 12px;
    font-size: 11px;
    cursor: pointer;
    transition: border-color 140ms, color 140ms, background 140ms;
  }
  .expand-btn:hover {
    border-color: var(--accent);
    background: var(--surface-subtle);
    color: var(--text-strong);
  }
  .empty-state {
    color: var(--muted);
    font-size: 12px;
    text-align: center;
    padding: var(--spacing-lg) 0;
  }
</style>
