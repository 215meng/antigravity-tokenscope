<script lang="ts">
  import type { DashboardState } from '../../types';
  import { dashboardRefreshing } from '../lib/dashboardStore';
  import { formatExportStatus, formatDate } from '../lib/formatters';
  import { i18n, locale } from '../lib/i18n';
  import { vscodeApi } from '../lib/vscodeApi';

  export let state: DashboardState;

  let confirmReset = false;

  $: isBusy = $dashboardRefreshing || state.syncStatus === 'running' || state.exportStatus.status === 'running';
  $: exportMessage = state.exportStatus.message === 'Background JSONL export is idle.'
    ? $i18n.exportPipelineIdleMsg
    : state.exportStatus.message === 'Exporting Antigravity sessions...'
      ? $i18n.exportPipelineRunningMsg
      : state.exportStatus.message;

  function handleExportAll() {
    vscodeApi.postMessage({ type: 'dashboard/exportAll' });
  }

  function handleConfirmReset() {
    confirmReset = false;
    vscodeApi.postMessage({ type: 'dashboard/resetCache' });
  }
</script>

<article class="analytical-card">
  <div class="card-header">
    <h2 class="section-title">{$i18n.systemStatusTitle}</h2>
    <div class="card-meta">{$i18n.systemStatusSubtitle}</div>
  </div>

  <div class="card-body">
    <div class="status-card">
      <div class="status-header">
        <div class="status-icon {state.exportStatus.status}"></div>
        <div class="status-name">{$i18n.exportPipeline}</div>
      </div>
      <div class="status-body">
        <div class="status-value">{formatExportStatus(state.exportStatus.status, $locale)}</div>
        <div class="status-desc">{exportMessage}</div>
      </div>
      <div class="status-footer">
        <div class="kv-row">
          <span class="footer-label">{$i18n.lastExportTime}</span>
          <span class="footer-value">
            {state.exportStatus.lastExportAt ? formatDate(state.exportStatus.lastExportAt, $locale) : $i18n.neverExported}
          </span>
        </div>
        <div class="kv-row">
          <span class="footer-label">{$i18n.lastSyncLabel}</span>
          <span class="footer-value">
            {state.lastPollAt ? formatDate(state.lastPollAt, $locale) : $i18n.neverExported}
          </span>
        </div>
        <div class="kv-row">
          <span class="footer-label">{$i18n.pollIntervalLabel}</span>
          <span class="footer-value">{Math.round(state.config.pollIntervalMs / 1000)}s</span>
        </div>
        {#if state.exportStatus.lastExportedCount > 0}
          <div class="footer-sub">{$i18n.lastExportWrite}: {$i18n.sessionsUnit(state.exportStatus.lastExportedCount)}</div>
        {/if}
        {#if state.pricing.missingModels.length > 0}
          <div class="footer-warn" title={state.pricing.missingModels.join(', ')}>
            {$i18n.missingModelsLabel}: {state.pricing.missingModels.join(', ')}
          </div>
        {/if}
      </div>
    </div>

    {#if confirmReset}
      <div class="confirm-box">
        <span class="confirm-text">{$i18n.resetCacheConfirm}</span>
        <div class="confirm-actions">
          <button class="action-btn danger" type="button" on:click={handleConfirmReset}>{$i18n.confirmBtn}</button>
          <button class="action-btn" type="button" on:click={() => confirmReset = false}>{$i18n.cancelBtn}</button>
        </div>
      </div>
    {:else}
      <div class="action-row">
        <button class="action-btn" type="button" disabled={isBusy} on:click={handleExportAll}>
          {$i18n.forceExportBtn}
        </button>
        <button class="action-btn danger-ghost" type="button" disabled={isBusy} on:click={() => confirmReset = true}>
          {$i18n.resetCacheBtn}
        </button>
      </div>
    {/if}
  </div>
</article>

<style>
  .analytical-card {
    background: var(--panel);
    border: 1px solid var(--line);
    border-radius: var(--radius);
    display: flex;
    flex-direction: column;
    overflow: hidden;
    box-shadow: var(--shadow-elevated);
    flex: 1;
  }
  .card-header {
    padding: var(--spacing-sm) var(--spacing-md);
    border-bottom: 1px solid var(--line);
    display: flex;
    justify-content: space-between;
    align-items: center;
    background: var(--surface-subtle);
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
  .card-body {
    padding: var(--spacing-md);
    display: flex;
    flex-direction: column;
    gap: 10px;
    flex: 1;
    justify-content: space-between;
  }
  .status-card {
    background: var(--surface-subtle);
    border: 1px solid var(--surface-line);
    border-radius: 8px;
    padding: var(--spacing-sm);
  }
  .status-header {
    display: flex;
    align-items: center;
    gap: var(--spacing-sm);
    margin-bottom: var(--spacing-sm);
  }
  .status-icon {
    width: 8px;
    height: 8px;
    border-radius: 50%;
  }
  .status-icon.idle { background: var(--accent); box-shadow: 0 0 8px color-mix(in srgb, var(--accent) 45%, transparent); }
  .status-icon.running { background: var(--warm); animation: pulse 1.5s infinite; box-shadow: 0 0 8px color-mix(in srgb, var(--warm) 45%, transparent); }
  .status-icon.error { background: var(--danger); box-shadow: 0 0 8px color-mix(in srgb, var(--danger) 45%, transparent); }
  .status-name {
    font-size: 12px;
    font-weight: 500;
    color: var(--text);
  }
  .status-body {
    margin-bottom: var(--spacing-sm);
    padding-bottom: var(--spacing-sm);
    border-bottom: 1px solid var(--surface-line);
  }
  .status-value {
    font-size: 13px;
    font-weight: 500;
    margin-bottom: 2px;
  }
  .status-desc {
    font-size: 11px;
    color: var(--muted);
    line-height: 1.4;
  }
  .status-footer {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .kv-row {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 8px;
  }
  .footer-label {
    font-size: 10px;
    color: var(--muted);
    letter-spacing: 0.03em;
  }
  .footer-value {
    font-size: 10.5px;
    color: var(--text);
    font-family: var(--code-font);
    text-align: right;
  }
  .footer-sub {
    font-size: 10px;
    color: var(--muted);
    margin-top: 2px;
  }
  .footer-warn {
    font-size: 10px;
    color: var(--warm);
    margin-top: 2px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .action-row {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
  }
  .action-btn {
    flex: 1;
    min-width: 96px;
    border: 1px solid var(--line);
    background: var(--surface-subtle);
    color: var(--text);
    border-radius: 8px;
    padding: 5px 10px;
    font-size: 11px;
    font-weight: 500;
    cursor: pointer;
    transition: border-color 140ms, background 140ms, color 140ms;
  }
  .action-btn:hover:not(:disabled) {
    border-color: var(--accent);
    background: color-mix(in srgb, var(--accent) 10%, transparent);
  }
  .action-btn:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
  .action-btn.danger-ghost:hover:not(:disabled) {
    border-color: var(--danger);
    color: var(--danger);
    background: color-mix(in srgb, var(--danger) 10%, transparent);
  }
  .action-btn.danger {
    border-color: var(--danger);
    background: color-mix(in srgb, var(--danger) 14%, transparent);
    color: var(--danger);
  }
  .confirm-box {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 8px;
    border-radius: 8px;
    border: 1px solid color-mix(in srgb, var(--danger) 35%, transparent);
    background: color-mix(in srgb, var(--danger) 8%, transparent);
  }
  .confirm-text {
    font-size: 11px;
    color: var(--danger);
  }
  .confirm-actions {
    display: flex;
    gap: 6px;
  }
  @keyframes pulse {
    0% { opacity: 0.5; }
    50% { opacity: 1; }
    100% { opacity: 0.5; }
  }
</style>