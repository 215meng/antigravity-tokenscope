<script lang="ts">
  import type { WorkspaceUsageBreakdown } from '../../types';
  import { formatCompact, formatCurrency } from '../lib/formatters';
  import { i18n } from '../lib/i18n';
  import { preferences } from '../lib/preferencesStore';

  export let workspaces: WorkspaceUsageBreakdown[] = [];
  export let onSelectWorkspace: ((workspaceUri: string) => void) | undefined = undefined;

  const DEFAULT_VISIBLE = 6;
  let expanded = false;

  $: visible = expanded ? workspaces : workspaces.slice(0, DEFAULT_VISIBLE);
  $: hasMore = workspaces.length > DEFAULT_VISIBLE;
  $: maxCost = Math.max(...workspaces.map((w) => w.costUsd || 0), 0.0001);
  $: maxTokens = Math.max(...workspaces.map((w) => w.totalTokens || 0), 1);
  $: useCostBar = workspaces.some((w) => w.costUsd > 0);
</script>

<article class="analytical-card frosted-card">
  <div class="card-header">
    <div class="header-left">
      <h2 class="section-title">{$i18n.workspaceTitle}</h2>
      <span class="card-meta">{$i18n.workspaceSubtitle}</span>
    </div>
    <span class="count-pill">{workspaces.length}</span>
  </div>

  <div class="card-body">
    {#if visible.length > 0}
      <div class="ws-list">
        {#each visible as ws (ws.workspaceUri)}
          {@const ratio = useCostBar ? (ws.costUsd / maxCost) * 100 : (ws.totalTokens / maxTokens) * 100}
          <button
            type="button"
            class="ws-row"
            disabled={!onSelectWorkspace}
            on:click={() => onSelectWorkspace?.(ws.workspaceUri)}
            title={ws.workspaceUri}
          >
            <div class="ws-top">
              <div class="ws-name-wrap">
                <span class="ws-name">{ws.workspaceName}</span>
                <span class="ws-counts">
                  {ws.topLevelSessionCount}
                  {#if ws.subagentSessionCount > 0}
                    <span class="ws-sub">· {$i18n.subagentBadge(ws.subagentSessionCount)}</span>
                  {/if}
                </span>
              </div>
              <div class="ws-metrics">
                <span class="ws-hit" title={$i18n.cacheHitFormulaHint}>{ws.cacheHitRate.toFixed(0)}%</span>
                <span class="ws-tok">{formatCompact(ws.totalTokens)}</span>
                <span class="ws-cost">{ws.costUsd > 0 ? formatCurrency(ws.costUsd, $preferences) : '—'}</span>
              </div>
            </div>
            <div class="ws-bar-track">
              <div class="ws-bar-fill" style="width: {Math.max(2, Math.min(100, ratio))}%;"></div>
            </div>
          </button>
        {/each}
      </div>
      {#if hasMore}
        <button class="expand-btn" type="button" on:click={() => expanded = !expanded}>
          {expanded ? $i18n.collapseWorkspaces : $i18n.showAllWorkspaces(workspaces.length)}
        </button>
      {/if}
    {:else}
      <div class="empty-state">{$i18n.emptyWorkspaces}</div>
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
  }
  .header-left {
    display: flex;
    align-items: baseline;
    gap: 10px;
    min-width: 0;
  }
  .section-title {
    margin: 0;
    font-size: 13px;
    font-weight: 600;
    color: var(--text-strong);
    letter-spacing: -0.01em;
    white-space: nowrap;
  }
  .card-meta {
    font-size: 11px;
    color: var(--muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .count-pill {
    font-size: 10.5px;
    font-family: var(--code-font);
    color: var(--muted);
    background: var(--surface-subtle);
    border: 1px solid var(--surface-line);
    padding: 1px 7px;
    border-radius: 999px;
  }
  .card-body {
    padding: 10px 14px 14px;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .ws-list {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .ws-row {
    width: 100%;
    border: 1px solid transparent;
    background: transparent;
    text-align: left;
    padding: 7px 8px;
    border-radius: var(--radius-sm);
    cursor: pointer;
    display: flex;
    flex-direction: column;
    gap: 5px;
    transition: background 140ms, border-color 140ms;
  }
  .ws-row:hover:not(:disabled) {
    background: var(--surface-subtle);
    border-color: var(--line);
  }
  .ws-row:disabled {
    cursor: default;
  }
  .ws-top {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 8px;
  }
  .ws-name-wrap {
    display: flex;
    align-items: baseline;
    gap: 6px;
    min-width: 0;
  }
  .ws-name {
    font-size: 12px;
    font-weight: 500;
    color: var(--text-strong);
    font-family: var(--code-font);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .ws-counts {
    font-size: 10.5px;
    color: var(--muted);
    white-space: nowrap;
  }
  .ws-sub {
    color: var(--accent-indigo);
  }
  .ws-metrics {
    display: inline-flex;
    align-items: baseline;
    gap: 8px;
    flex-shrink: 0;
    font-family: var(--code-font);
    font-variant-numeric: tabular-nums;
    font-size: 11px;
  }
  .ws-hit {
    color: var(--emerald-text);
    font-size: 10.5px;
  }
  .ws-tok {
    color: var(--muted);
  }
  .ws-cost {
    color: var(--text-strong);
    font-weight: 600;
    min-width: 52px;
    text-align: right;
  }
  .ws-bar-track {
    height: 4px;
    border-radius: 999px;
    background: var(--track-bg);
    overflow: hidden;
  }
  .ws-bar-fill {
    height: 100%;
    border-radius: 999px;
    background: linear-gradient(90deg, var(--accent-indigo), var(--accent));
    opacity: 0.85;
    transition: width 0.45s var(--ease-spring);
  }
  .expand-btn {
    border: 1px dashed var(--line-strong);
    background: transparent;
    color: var(--muted);
    border-radius: var(--radius-sm);
    padding: 5px 10px;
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
    padding: 16px 0;
  }
</style>
