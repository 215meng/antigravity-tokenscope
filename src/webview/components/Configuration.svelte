<script lang="ts">
  import type { DashboardState } from '../../types';
  import { i18n } from '../lib/i18n';
  import {
    preferences,
    setCurrency,
    setDailyBudgetUsd,
    setMonthlyBudgetUsd,
    setUsdToCnyRate
  } from '../lib/preferencesStore';

  export let state: DashboardState;

  let fxInput = String($preferences.usdToCnyRate);
  let dailyInput = $preferences.dailyBudgetUsd !== null ? String($preferences.dailyBudgetUsd) : '';
  let monthlyInput = $preferences.monthlyBudgetUsd !== null ? String($preferences.monthlyBudgetUsd) : '';

  $: fxInput = String($preferences.usdToCnyRate);
  $: dailyInput = $preferences.dailyBudgetUsd !== null ? String($preferences.dailyBudgetUsd) : '';
  $: monthlyInput = $preferences.monthlyBudgetUsd !== null ? String($preferences.monthlyBudgetUsd) : '';

  function onFxChange(event: Event) {
    const val = Number((event.currentTarget as HTMLInputElement).value);
    if (Number.isFinite(val) && val > 0) setUsdToCnyRate(val);
  }

  function onDailyChange(event: Event) {
    const raw = (event.currentTarget as HTMLInputElement).value.trim();
    if (!raw) { setDailyBudgetUsd(null); return; }
    const val = Number(raw);
    setDailyBudgetUsd(Number.isFinite(val) && val > 0 ? val : null);
  }

  function onMonthlyChange(event: Event) {
    const raw = (event.currentTarget as HTMLInputElement).value.trim();
    if (!raw) { setMonthlyBudgetUsd(null); return; }
    const val = Number(raw);
    setMonthlyBudgetUsd(Number.isFinite(val) && val > 0 ? val : null);
  }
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

    <div class="config-card">
      <div class="pref-inline-row">
        <span class="config-label">{$i18n.currencyLabel}</span>
        <div class="seg-group" role="group">
          <button type="button" class:active={$preferences.currency === 'USD'} on:click={() => setCurrency('USD')}>USD $</button>
          <button type="button" class:active={$preferences.currency === 'CNY'} on:click={() => setCurrency('CNY')}>CNY ¥</button>
        </div>
      </div>

      {#if $preferences.currency === 'CNY'}
        <label class="pref-inline-row">
          <span class="config-label">{$i18n.fxRateLabel}</span>
          <input class="pref-num" type="number" step="0.05" min="0.1" max="100" value={fxInput} on:change={onFxChange} />
        </label>
      {/if}

      <label class="pref-inline-row">
        <span class="config-label">{$i18n.dailyBudgetLabel}</span>
        <input class="pref-num" type="number" step="1" min="0" placeholder={$i18n.budgetPlaceholder} value={dailyInput} on:change={onDailyChange} />
      </label>

      <label class="pref-inline-row">
        <span class="config-label">{$i18n.monthlyBudgetLabel}</span>
        <input class="pref-num" type="number" step="5" min="0" placeholder={$i18n.budgetPlaceholder} value={monthlyInput} on:change={onMonthlyChange} />
      </label>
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
  .pref-inline-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 4px 0;
  }
  .seg-group {
    display: inline-flex;
    border: 1px solid var(--surface-line);
    border-radius: 999px;
    padding: 2px;
    background: var(--surface-subtle);
  }
  .seg-group button {
    border: 1px solid transparent;
    background: transparent;
    color: var(--muted);
    font-size: 10.5px;
    padding: 2px 8px;
    border-radius: 999px;
    cursor: pointer;
  }
  .seg-group button.active {
    background: var(--pill-active-bg);
    border-color: var(--pill-active-border);
    color: var(--text-strong);
    font-weight: 600;
  }
  .pref-num {
    width: 96px;
    padding: 3px 8px;
    border-radius: 6px;
    border: 1px solid var(--line);
    background: var(--surface-subtle);
    color: var(--text-strong);
    font-size: 11px;
    font-family: var(--code-font);
    text-align: right;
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
