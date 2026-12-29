<script lang="ts">
  import type { WorkspaceUsageBreakdown } from '../../../types';
  import { formatCompact, formatCurrency } from '../../lib/formatters';
  import { i18n } from '../../lib/i18n';
  import { preferences } from '../../lib/preferencesStore';

  export let workspaces: WorkspaceUsageBreakdown[] = [];

  const MAX_VISIBLE = 3;

  $: topWorkspaces = workspaces.slice(0, MAX_VISIBLE);
  $: useCostBar = topWorkspaces.some((w) => w.costUsd > 0);
  $: maxCost = Math.max(...topWorkspaces.map((w) => w.costUsd || 0), 0.0001);
  $: maxTokens = Math.max(...topWorkspaces.map((w) => w.totalTokens || 0), 1);
</script>

{#if topWorkspaces.length > 0}
  <section class="workspace-usage">
    <div class="section-header">
      <h3 class="section-label">{$i18n.sidebarWorkspacesTitle}</h3>
      <span class="section-count">{workspaces.length}</span>
    </div>

    <div class="ws-list">
      {#each topWorkspaces as ws (ws.workspaceUri)}
        {@const ratio = useCostBar
          ? ((ws.costUsd || 0) / maxCost) * 100
          : ((ws.totalTokens || 0) / maxTokens) * 100}
        <div class="ws-item" title={ws.workspaceUri}>
          <div class="ws-top">
            <span class="ws-name">{ws.workspaceName}</span>
            <div class="ws-metrics">
              <span class="ws-hit" title={$i18n.cacheHitFormulaHint}>
                {Math.max(0, Math.min(100, ws.cacheHitRate || 0)).toFixed(0)}%
              </span>
              <span class="ws-cost">
                {ws.costUsd > 0 ? formatCurrency(ws.costUsd, $preferences) : formatCompact(ws.totalTokens)}
              </span>
            </div>
          </div>

          <div class="bar-track">
            <div class="bar-fill" style="width: {Math.max(2, Math.min(100, ratio))}%"></div>
          </div>

          <div class="ws-meta">
            <span>{formatCompact(ws.totalTokens)}</span>
            <span>·</span>
            <span>{$i18n.sessionsUnit(ws.sessionCount)}</span>
            {#if ws.subagentSessionCount > 0}
              <span class="ws-sub">· {$i18n.subagentBadge(ws.subagentSessionCount)}</span>
            {/if}
          </div>
        </div>
      {/each}
    </div>
  </section>
{/if}

<style>
  .workspace-usage {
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
    gap: 8px;
  }
  .section-label {
    margin: 0;
    font-size: 11px;
    font-weight: 600;
    color: var(--text-strong);
  }
  .section-count {
    font-size: 10px;
    font-family: var(--code-font);
    color: var(--muted);
    background: var(--surface-subtle);
    border: 1px solid var(--surface-line);
    padding: 0 6px;
    border-radius: 999px;
    font-variant-numeric: tabular-nums;
  }
  .ws-list {
    display: flex;
    flex-direction: column;
    gap: 7px;
  }
  .ws-item {
    display: flex;
    flex-direction: column;
    gap: 3px;
  }
  .ws-top {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 8px;
  }
  .ws-name {
    font-family: var(--code-font);
    font-size: 11px;
    font-weight: 500;
    color: var(--text-strong);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    flex: 1;
    min-width: 0;
  }
  .ws-metrics {
    display: inline-flex;
    align-items: baseline;
    gap: 6px;
    flex-shrink: 0;
    font-family: var(--code-font);
    font-variant-numeric: tabular-nums;
  }
  .ws-hit {
    font-size: 10px;
    font-weight: 600;
    color: var(--emerald-text);
  }
  .ws-cost {
    font-size: 11px;
    font-weight: 600;
    color: var(--text-strong);
  }
  .bar-track {
    height: 4px;
    background: var(--track-bg);
    border-radius: 999px;
    overflow: hidden;
  }
  .bar-fill {
    height: 100%;
    background: linear-gradient(90deg, var(--accent-indigo), var(--accent));
    border-radius: 999px;
    opacity: 0.85;
    transition: width 0.45s var(--ease-spring);
  }
  .ws-meta {
    display: flex;
    align-items: center;
    gap: 4px;
    font-size: 10px;
    color: var(--muted);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .ws-sub {
    color: var(--accent-indigo);
  }
</style>
