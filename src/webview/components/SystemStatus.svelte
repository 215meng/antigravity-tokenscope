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

  function formatBytes(bytes: number | undefined): string {
    if (!bytes || bytes <= 0) return '—';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }

  $: diagnostics = state.diagnostics;
  $: pricingSourceText = diagnostics?.pricingSource === 'litellm'
    ? $i18n.pricingSourceLitellm
    : diagnostics?.pricingSource === 'baseline'
      ? $i18n.pricingSourceBaseline
      : diagnostics?.pricingSource === 'mixed'
        ? $i18n.pricingSourceMixed
        : $i18n.pricingSourceUnavailable;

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

    {#if diagnostics}
      <div class="status-card diagnostics-card">
        <div class="diag-title">{$i18n.diagnosticsTitle}</div>
        <div class="status-footer">
          <div class="kv-row">
            <span class="footer-label">{$i18n.stateSizeLabel}</span>
            <span class="footer-value">{formatBytes(diagnostics.stateFileBytes)}</span>
          </div>
          <div class="kv-row">
            <span class="footer-label">{$i18n.dedupSizeLabel}</span>
            <span class="footer-value">{formatBytes(diagnostics.dedupIndexBytes)}</span>
          </div>
          <div class="kv-row">
            <span class="footer-label">{$i18n.titleCoverageLabel}</span>
            <span class="footer-value">{diagnostics.titleCoveragePct !== undefined ? `${diagnostics.titleCoveragePct.toFixed(1)}%` : '—'}</span>
          </div>
          <div class="kv-row">
            <span class="footer-label">{$i18n.snapshotsCountLabel}</span>
            <span class="footer-value">{diagnostics.totalSnapshots ?? '—'}</span>
          </div>
          <div class="kv-row">
            <span class="footer-label">{$i18n.pricingSourceLabel}</span>
            <span class="footer-value">{pricingSourceText}</span>
          </div>
        </div>
      </div>
    {/if}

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
    background: var(--surface-glass);
    backdrop-filter: var(--glass-blur);
    -webkit-backdrop-filter: var(--glass-blur);
    border: 1px solid var(--line);
    border-radius: var(--radius);
    display: flex;
    flex-direction: column;
    overflow: hidden;
    box-shadow: var(--shadow-elevated);
    position: relative;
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
  .card-body {
    padding: 14px 16px 16px;
    display: flex;
    flex-direction: column;
    gap: 12px;
    flex: 1;
    justify-content: space-between;
  }
  .status-card {
    background: var(--surface-subtle);
    border: 1px solid var(--surface-line);
    border-radius: var(--radius-sm);
    padding: 12px;
  }
  .status-header {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-bottom: 8px;
  }
  .status-icon {
    width: 7px;
    height: 7px;
    border-radius: 50%;
  }
  .status-icon.idle { background: var(--accent-emerald); }
  .status-icon.running { background: var(--warm); animation: pulse 1.5s infinite; }
  .status-icon.error { background: var(--danger); }
  .status-name {
    font-size: 12px;
    font-weight: 600;
    color: var(--text-strong);
  }
  .status-body {
    margin-bottom: 8px;
    padding-bottom: 8px;
    border-bottom: 1px solid var(--surface-line);
  }
  .status-value {
    font-size: 13px;
    font-weight: 600;
    color: var(--text-strong);
    margin-bottom: 2px;
  }
  .status-desc {
    font-size: 11px;
    color: var(--muted);
    line-height: 1.45;
  }
  .status-footer {
    display: flex;
    flex-direction: column;
    gap: 5px;
  }
  .kv-row {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 8px;
  }
  .footer-label {
    font-size: 11px;
    color: var(--muted);
  }
  .footer-value {
    font-size: 11px;
    color: var(--text-strong);
    font-family: var(--code-font);
    text-align: right;
  }
  .footer-sub {
    font-size: 11px;
    color: var(--muted);
    margin-top: 2px;
  }
  .footer-warn {
    font-size: 11px;
    color: var(--warm);
    margin-top: 2px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .diagnostics-card {
    padding: 10px 12px;
  }
  .diag-title {
    font-size: 11.5px;
    font-weight: 600;
    color: var(--text-strong);
    margin-bottom: 6px;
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
    background: var(--pill-active-bg);
    color: var(--text-strong);
    border-radius: var(--radius-sm);
    padding: 6px 10px;
    font-size: 11.5px;
    font-weight: 500;
    cursor: pointer;
    transition: border-color 140ms, background 140ms, color 140ms;
  }
  .action-btn:hover:not(:disabled) {
    border-color: var(--accent);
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
    padding: 10px;
    border-radius: var(--radius-sm);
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
    0%, 100% { opacity: 0.45; }
    50% { opacity: 1; }
  }
</style>