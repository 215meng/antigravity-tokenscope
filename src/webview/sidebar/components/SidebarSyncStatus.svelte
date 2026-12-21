<script lang="ts">
  import { onDestroy, onMount } from 'svelte';
  import type { DashboardState } from '../../../types';
  import { dashboardRefreshing } from '../../lib/dashboardStore';
  import { formatRelative } from '../../lib/formatters';
  import { i18n, locale } from '../../lib/i18n';

  type InsightsState = DashboardState;
  export let state: InsightsState;

  let nowMs = Date.now();
  let clockTimer: ReturnType<typeof setInterval> | null = null;
  onMount(() => {
    clockTimer = setInterval(() => { nowMs = Date.now(); }, 15_000);
  });
  onDestroy(() => {
    if (clockTimer !== null) clearInterval(clockTimer);
  });

  $: isSyncRunning = $dashboardRefreshing || state.syncStatus === 'running';
  $: syncIcon = isSyncRunning ? '↻' : state.syncStatus === 'error' ? '⚠' : '✓';
  $: exportIcon = state.exportStatus.status === 'running' ? '↻' : state.exportStatus.status === 'error' ? '⚠' : '✓';
</script>

<section class="sync-status">
  <h3 class="section-label">{$i18n.runtimeStatusTitle}</h3>

  <div class="status-rows">
    <div class="status-row">
      <span class="status-icon" class:running={isSyncRunning} class:error={!isSyncRunning && state.syncStatus === 'error'}>
        {syncIcon}
      </span>
      <span class="status-text">{$i18n.dataSyncLabel}</span>
      <span class="status-detail">
        {#if isSyncRunning}
          {$i18n.syncingText}
        {:else if state.lastPollAt}
          {formatRelative(state.lastPollAt, nowMs, $locale)}
        {:else}
          {$i18n.notStarted}
        {/if}
      </span>
    </div>

    {#if state.config.useRpcExport}
      <div class="status-row">
        <span class="status-icon" class:running={state.exportStatus.status === 'running'} class:error={state.exportStatus.status === 'error'}>
          {exportIcon}
        </span>
        <span class="status-text">{$i18n.backgroundExportLabel}</span>
        <span class="status-detail">
          {#if state.exportStatus.status === 'running'}
            {$i18n.exportingText}
          {:else if state.exportStatus.lastExportAt}
            {formatRelative(state.exportStatus.lastExportAt, nowMs, $locale)}
          {:else}
            {$i18n.idleText}
          {/if}
        </span>
      </div>
    {/if}

    {#if state.syncStatus === 'error' && state.syncMessage}
      <div class="error-banner">
        {state.syncMessage}
      </div>
    {/if}
  </div>
</section>

<style>
  .sync-status {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 10px 11px;
    background: var(--surface-glass);
    backdrop-filter: var(--glass-blur);
    -webkit-backdrop-filter: var(--glass-blur);
    border: 1px solid var(--line);
    border-radius: var(--radius);
    box-shadow: var(--shadow-elevated);
  }
  .section-label {
    margin: 0;
    font-size: 11px;
    font-weight: 600;
    color: var(--text-strong);
  }
  .status-rows {
    display: flex;
    flex-direction: column;
    gap: 3px;
  }
  .status-row {
    display: flex;
    align-items: center;
    gap: var(--spacing-xs);
    font-size: 11px;
  }
  .status-icon {
    font-size: 10px;
    width: 14px;
    text-align: center;
    color: var(--accent);
  }
  .status-icon.running {
    color: var(--warm);
    animation: pulse 1.2s ease-in-out infinite;
  }
  .status-icon.error {
    color: var(--danger);
  }
  .status-text {
    color: var(--muted);
    font-weight: 500;
    min-width: 40px;
  }
  .status-detail {
    color: var(--muted);
    flex: 1;
    text-align: right;
    font-variant-numeric: tabular-nums;
  }
  .error-banner {
    font-size: 10px;
    color: var(--danger);
    background: rgba(239, 125, 120, 0.08);
    border: 1px solid rgba(239, 125, 120, 0.2);
    border-radius: var(--radius-sm);
    padding: var(--spacing-xs) var(--spacing-sm);
    line-height: 1.4;
    word-break: break-word;
  }
  @keyframes pulse {
    0%, 100% { opacity: 1; }
    50% { opacity: 0.4; }
  }
</style>
