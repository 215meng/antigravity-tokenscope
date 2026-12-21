<script lang="ts">
  import type { DashboardState } from '../../types';
  import { i18n } from '../lib/i18n';

  export let state: DashboardState;
</script>

<article class="analytical-card">
  <div class="card-header">
    <h2 class="section-title">{$i18n.configTitle}</h2>
    <div class="card-meta">{$i18n.configSubtitle}</div>
  </div>

  <div class="card-body">
    <div class="config-card">
      <div class="config-item">
        <div class="config-label">{$i18n.sessionRootLabel}</div>
        <div class="config-value mono" title={state.rootPath}>{state.rootPath}</div>
      </div>

      <div class="config-item">
        <div class="config-label">{$i18n.rpcExportLabel}</div>
        <div class="config-value">{state.config.useRpcExport ? $i18n.enabled : $i18n.disabled}</div>
      </div>

      <div class="config-item">
        <div class="config-label">{$i18n.stepsExportLabel}</div>
        <div class="config-value">{state.config.exportStepsJsonl ? $i18n.enabled : $i18n.disabled}</div>
      </div>
    </div>

    {#if !state.config.exportStepsJsonl}
      <div class="info-card" role="status" aria-live="polite">
        <div class="info-title">{$i18n.stepsMetaOnlyTitle}</div>
        <div class="info-copy">{$i18n.stepsMetaOnlyCopy}</div>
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
  }
  .config-card {
    background: var(--surface-subtle);
    border: 1px solid var(--surface-line);
    border-radius: var(--radius-sm);
    padding: 12px;
  }
  .config-item {
    display: flex;
    flex-direction: column;
    gap: 4px;
    margin-bottom: 10px;
  }
  .config-item:last-child {
    margin-bottom: 0;
  }
  .config-label {
    font-size: 11px;
    color: var(--muted);
  }
  .config-value {
    font-size: 11px;
    color: var(--text-strong);
    background: var(--surface-subtle);
    padding: 5px 8px;
    border-radius: 6px;
    border: 1px solid var(--surface-line);
    word-break: break-all;
  }
  .mono {
    font-family: var(--code-font);
  }
  .info-card {
    border: 1px solid color-mix(in srgb, var(--accent) 28%, var(--line));
    background: color-mix(in srgb, var(--accent) 8%, transparent);
    border-radius: var(--radius-sm);
    padding: 10px 12px;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .info-title {
    font-size: 11.5px;
    font-weight: 600;
    color: var(--accent-text);
  }
  .info-copy {
    font-size: 11px;
    line-height: 1.5;
    color: var(--text);
    word-break: break-word;
  }
</style>
