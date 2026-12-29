<script context="module" lang="ts">
  export type DashboardTab = 'overview' | 'sessions' | 'system';
</script>

<script lang="ts">
  import { onMount, onDestroy } from 'svelte';
  import type { DashboardState } from '../../types';
  import { dashboardRefreshing } from '../lib/dashboardStore';
  import { computeCacheTtlFreshness } from '../lib/deriveDashboardInsights';
  import {
    exportDashboardCsvWithFallback,
    exportDashboardJsonWithFallback,
    exportDashboardRedactedJsonWithFallback,
    exportDashboardSessionsCsvWithFallback,
    type ExportOutcome
  } from '../lib/exporters';
  import { i18n, locale, toggleLocale } from '../lib/i18n';
  import {
    preferences,
    setCurrency,
    setDailyBudgetUsd,
    setMonthlyBudgetUsd,
    setUsdToCnyRate
  } from '../lib/preferencesStore';
  import { setThemePreference, themePreference } from '../lib/themeBridge';
  import { vscodeApi } from '../lib/vscodeApi';

  export let state: DashboardState;
  export let activeTab: DashboardTab = 'overview';
  export let onTabChange: (tab: DashboardTab) => void = () => {};

  let exportFeedback = '';
  let exportMenuOpen = false;
  let prefsMenuOpen = false;
  let feedbackTimer: ReturnType<typeof setTimeout> | null = null;
  let nowTickMs = Date.now();
  let exportWrapEl: HTMLElement | null = null;
  let prefsWrapEl: HTMLElement | null = null;

  let rateInput = String($preferences.usdToCnyRate);
  let dailyBudgetInput = $preferences.dailyBudgetUsd !== null ? String($preferences.dailyBudgetUsd) : '';
  let monthlyBudgetInput = $preferences.monthlyBudgetUsd !== null ? String($preferences.monthlyBudgetUsd) : '';

  $: if (!prefsMenuOpen) {
    rateInput = String($preferences.usdToCnyRate);
    dailyBudgetInput = $preferences.dailyBudgetUsd !== null ? String($preferences.dailyBudgetUsd) : '';
    monthlyBudgetInput = $preferences.monthlyBudgetUsd !== null ? String($preferences.monthlyBudgetUsd) : '';
  }

  function showFeedback(outcome: ExportOutcome, fmt: string) {
    exportFeedback =
      outcome === 'downloaded'
        ? $i18n.exportSuccess(fmt)
        : outcome === 'copied'
          ? $i18n.exportCopiedFallback(fmt)
          : $i18n.exportFailed;
    if (feedbackTimer) clearTimeout(feedbackTimer);
    feedbackTimer = setTimeout(() => { exportFeedback = ''; }, 2400);
  }

  async function handleExportDailyCsv() {
    exportMenuOpen = false;
    showFeedback(await exportDashboardCsvWithFallback(state), 'Daily CSV');
  }

  async function handleExportSessionsCsv() {
    exportMenuOpen = false;
    showFeedback(await exportDashboardSessionsCsvWithFallback(state), 'Sessions CSV');
  }

  async function handleExportJson() {
    exportMenuOpen = false;
    showFeedback(await exportDashboardJsonWithFallback(state), 'JSON');
  }

  async function handleExportRedactedJson() {
    exportMenuOpen = false;
    showFeedback(await exportDashboardRedactedJsonWithFallback(state), 'Redacted JSON');
  }

  function toggleExportMenu() {
    exportMenuOpen = !exportMenuOpen;
    if (exportMenuOpen) prefsMenuOpen = false;
  }

  function togglePrefsMenu() {
    prefsMenuOpen = !prefsMenuOpen;
    if (prefsMenuOpen) exportMenuOpen = false;
  }

  function handleDocumentClick(event: MouseEvent) {
    const target = event.target as Node | null;
    if (exportMenuOpen && exportWrapEl && target && !exportWrapEl.contains(target)) {
      exportMenuOpen = false;
    }
    if (prefsMenuOpen && prefsWrapEl && target && !prefsWrapEl.contains(target)) {
      prefsMenuOpen = false;
    }
  }

  function handleDocumentKeydown(event: KeyboardEvent) {
    if (event.key === 'Escape' && (exportMenuOpen || prefsMenuOpen)) {
      exportMenuOpen = false;
      prefsMenuOpen = false;
    }
  }

  function commitRateInput() {
    const parsed = Number(rateInput);
    if (Number.isFinite(parsed) && parsed > 0) {
      setUsdToCnyRate(parsed);
    } else {
      rateInput = String($preferences.usdToCnyRate);
    }
  }

  function commitDailyBudget() {
    const trimmed = dailyBudgetInput.trim();
    if (!trimmed) {
      setDailyBudgetUsd(null);
      return;
    }
    const parsed = Number(trimmed);
    setDailyBudgetUsd(Number.isFinite(parsed) && parsed > 0 ? parsed : null);
  }

  function commitMonthlyBudget() {
    const trimmed = monthlyBudgetInput.trim();
    if (!trimmed) {
      setMonthlyBudgetUsd(null);
      return;
    }
    const parsed = Number(trimmed);
    setMonthlyBudgetUsd(Number.isFinite(parsed) && parsed > 0 ? parsed : null);
  }

  $: isRefreshing = $dashboardRefreshing || state.syncStatus === 'running';
  $: effectiveStatus = isRefreshing ? 'running' : state.syncStatus;
  $: latestActiveSessionMs = state.sessions.find((s) => s.status === 'active')?.lastModifiedMs
    ?? state.sessions[0]?.lastModifiedMs;
  $: ttlFreshness = computeCacheTtlFreshness(latestActiveSessionMs, nowTickMs);
  $: ttlLabel = ttlFreshness.state === 'warm'
    ? $i18n.ttlWarmLabel
    : ttlFreshness.state === 'cooling'
      ? $i18n.ttlCoolingLabel
      : $i18n.ttlColdLabel;
  $: themeIcon = $themePreference === 'light' ? '☀' : $themePreference === 'dark' ? '☾' : 'A';
  $: hasBudgetActive = $preferences.dailyBudgetUsd !== null || $preferences.monthlyBudgetUsd !== null;

  let timeRemaining = 0;
  let progress = 0;
  let intervalId: ReturnType<typeof setInterval> | null = null;
  let firedAutoRefresh = false;
  let lastSeenPollAt: number | undefined;
  let lastAutoRefreshAt = 0;
  let wasRefreshing = false;

  $: {
    if (wasRefreshing && !isRefreshing) {
      firedAutoRefresh = false;
    }
    wasRefreshing = isRefreshing;
  }

  function tick() {
    if (typeof document !== 'undefined' && document.hidden) {
      return;
    }
    nowTickMs = Date.now();
    if (state.lastPollAt && state.config.pollIntervalMs && state.syncStatus === 'idle' && !isRefreshing) {
      if (lastSeenPollAt !== state.lastPollAt) {
        lastSeenPollAt = state.lastPollAt;
        firedAutoRefresh = false;
      }

      const now = Date.now();
      const nextPollAt = state.lastPollAt + state.config.pollIntervalMs;
      const remaining = Math.max(0, nextPollAt - now);
      timeRemaining = Math.ceil(remaining / 1000);
      progress = 1 - (remaining / state.config.pollIntervalMs);

      const minCooldown = Math.max(10_000, Math.floor(state.config.pollIntervalMs / 2));
      if (remaining === 0 && !firedAutoRefresh && now - lastAutoRefreshAt >= minCooldown) {
        firedAutoRefresh = true;
        lastAutoRefreshAt = now;
        vscodeApi.postMessage({ type: 'dashboard/autoRefresh' });
      }
    } else {
      timeRemaining = 0;
      progress = 0;
      if (isRefreshing) {
        firedAutoRefresh = false;
      }
    }
  }

  function handleVisibilityChange() {
    if (typeof document !== 'undefined' && !document.hidden) {
      tick();
    }
  }

  onMount(() => {
    tick();
    intervalId = setInterval(tick, 1000);
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityChange);
      document.addEventListener('mousedown', handleDocumentClick);
      document.addEventListener('keydown', handleDocumentKeydown);
    }
  });

  onDestroy(() => {
    if (intervalId !== null) {
      clearInterval(intervalId);
      intervalId = null;
    }
    if (feedbackTimer) {
      clearTimeout(feedbackTimer);
      feedbackTimer = null;
    }
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      document.removeEventListener('mousedown', handleDocumentClick);
      document.removeEventListener('keydown', handleDocumentKeydown);
    }
  });

  function handleRefresh() {
    vscodeApi.postMessage({ type: 'dashboard/refresh' });
  }
</script>

<header class="top-bar-wrap">
  <div class="top-bar frosted-card">
    <div class="brand">
      <div class="logo-mark" aria-hidden="true">
        <svg width="16" height="16" viewBox="0 0 18 18" fill="none">
          <path d="M2.5 6V3.5C2.5 2.95 2.95 2.5 3.5 2.5H6M12 2.5H14.5C15.05 2.5 15.5 2.95 15.5 3.5V6M15.5 12V14.5C15.5 15.05 15.05 15.5 14.5 15.5H12M6 15.5H3.5C2.95 15.5 2.5 15.05 2.5 14.5V12" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" opacity="0.85"/>
          <circle cx="9" cy="9" r="3" stroke="currentColor" stroke-width="1.3" opacity="0.9"/>
          <circle cx="9" cy="9" r="1.2" fill="currentColor"/>
        </svg>
      </div>
      <div class="brand-text">
        <h1 class="title">Antigravity TokenScope</h1>
        <span class="subtitle">{$i18n.dashboardSubtitle}</span>
      </div>
    </div>

    <div class="tab-nav" role="tablist" aria-label="Dashboard sections">
      <button
        type="button"
        role="tab"
        aria-selected={activeTab === 'overview'}
        class="tab-pill"
        class:active={activeTab === 'overview'}
        on:click={() => onTabChange('overview')}
      >
        {$i18n.tabOverview}
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={activeTab === 'sessions'}
        class="tab-pill"
        class:active={activeTab === 'sessions'}
        on:click={() => onTabChange('sessions')}
      >
        {$i18n.tabSessions}
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={activeTab === 'system'}
        class="tab-pill"
        class:active={activeTab === 'system'}
        on:click={() => onTabChange('system')}
      >
        {$i18n.tabSystem}
      </button>
    </div>

    <div class="actions">
      {#if !isRefreshing && state.syncStatus === 'idle' && state.lastPollAt && state.config.pollIntervalMs}
        <div class="countdown-container" title="{$i18n.countdownTitle}: {timeRemaining}s">
          <svg viewBox="0 0 24 24" class="ring-svg" aria-hidden="true">
            <circle class="ring-bg" cx="12" cy="12" r="9.5"></circle>
            <circle class="ring-fg" cx="12" cy="12" r="9.5" stroke-dasharray="59.69" stroke-dashoffset="{59.69 * (1 - Math.max(0, Math.min(1, progress)))}"></circle>
          </svg>
          <span class="time-text">{timeRemaining}</span>
        </div>
      {/if}

      {#if ttlFreshness.state !== 'idle'}
        <div class="ttl-pill ttl-{ttlFreshness.state}" title={$i18n.ttlActiveHint}>
          <span class="ttl-dot"></span>
          <span class="ttl-text">{ttlLabel}</span>
        </div>
      {/if}

      <div class="status-pill {effectiveStatus}" title={state.syncStatus === 'error' ? state.syncMessage : (isRefreshing ? $i18n.syncRunningLabel : $i18n.syncIdleLabel)}>
        <span class="status-indicator"></span>
        <span class="status-label">{isRefreshing ? $i18n.syncRunningLabel : (state.syncStatus === 'error' && state.syncMessage ? state.syncMessage : $i18n.syncIdleLabel)}</span>
      </div>

      {#if exportFeedback}
        <span class="export-toast" role="status">{exportFeedback}</span>
      {/if}

      <div class="chip-group">
        <div class="dropdown-wrap" bind:this={exportWrapEl}>
          <button
            class="chip-btn"
            type="button"
            aria-expanded={exportMenuOpen}
            aria-haspopup="menu"
            on:click={toggleExportMenu}
            title={$i18n.exportMenuLabel}
          >{$i18n.exportMenuLabel} ▾</button>
          {#if exportMenuOpen}
            <div class="popover-menu frosted-card" role="menu">
              <button type="button" role="menuitem" on:click={handleExportDailyCsv}>{$i18n.exportDailyCsv}</button>
              <button type="button" role="menuitem" on:click={handleExportSessionsCsv}>{$i18n.exportSessionsCsv}</button>
              <div class="menu-sep"></div>
              <button type="button" role="menuitem" on:click={handleExportJson}>{$i18n.exportFullJson}</button>
              <button type="button" role="menuitem" on:click={handleExportRedactedJson}>{$i18n.exportRedactedJson}</button>
            </div>
          {/if}
        </div>

        <div class="dropdown-wrap" bind:this={prefsWrapEl}>
          <button
            class="chip-btn"
            class:has-indicator={hasBudgetActive || $preferences.currency === 'CNY'}
            type="button"
            aria-expanded={prefsMenuOpen}
            aria-haspopup="dialog"
            on:click={togglePrefsMenu}
            title={$i18n.preferencesTitle}
          >{themeIcon} {$preferences.currency === 'CNY' ? '¥' : '$'} ▾</button>
          {#if prefsMenuOpen}
            <div class="prefs-popover frosted-card" role="dialog" aria-label={$i18n.preferencesTitle}>
              <div class="prefs-header">
                <span class="prefs-title">{$i18n.preferencesTitle}</span>
              </div>

              <div class="prefs-row">
                <span class="prefs-label">{$i18n.themeLabel}</span>
                <div class="prefs-seg" role="group">
                  <button type="button" class:active={$themePreference === 'auto'} on:click={() => setThemePreference('auto')}>{$i18n.themeAuto}</button>
                  <button type="button" class:active={$themePreference === 'light'} on:click={() => setThemePreference('light')}>{$i18n.themeLight}</button>
                  <button type="button" class:active={$themePreference === 'dark'} on:click={() => setThemePreference('dark')}>{$i18n.themeDark}</button>
                </div>
              </div>

              <div class="prefs-row">
                <span class="prefs-label">{$i18n.currencyLabel}</span>
                <div class="prefs-seg" role="group">
                  <button type="button" class:active={$preferences.currency === 'USD'} on:click={() => setCurrency('USD')}>USD $</button>
                  <button type="button" class:active={$preferences.currency === 'CNY'} on:click={() => setCurrency('CNY')}>CNY ¥</button>
                </div>
              </div>

              {#if $preferences.currency === 'CNY'}
                <label class="prefs-row">
                  <span class="prefs-label">{$i18n.fxRateLabel}</span>
                  <input
                    class="prefs-input"
                    type="number"
                    step="0.05"
                    min="0.1"
                    max="100"
                    bind:value={rateInput}
                    on:change={commitRateInput}
                    on:blur={commitRateInput}
                  />
                </label>
              {/if}

              <div class="menu-sep"></div>

              <label class="prefs-row">
                <span class="prefs-label">{$i18n.dailyBudgetLabel}</span>
                <input
                  class="prefs-input"
                  type="number"
                  step="1"
                  min="0"
                  placeholder={$i18n.budgetPlaceholder}
                  bind:value={dailyBudgetInput}
                  on:change={commitDailyBudget}
                  on:blur={commitDailyBudget}
                />
              </label>

              <label class="prefs-row">
                <span class="prefs-label">{$i18n.monthlyBudgetLabel}</span>
                <input
                  class="prefs-input"
                  type="number"
                  step="5"
                  min="0"
                  placeholder={$i18n.budgetPlaceholder}
                  bind:value={monthlyBudgetInput}
                  on:change={commitMonthlyBudget}
                  on:blur={commitMonthlyBudget}
                />
              </label>

              <div class="menu-sep"></div>

              <div class="prefs-row">
                <span class="prefs-label">{$i18n.languageLabel}</span>
                <div class="prefs-seg" role="group">
                  <button type="button" class:active={$locale === 'zh'} on:click={() => { if ($locale !== 'zh') toggleLocale(); }}>中文</button>
                  <button type="button" class:active={$locale === 'en'} on:click={() => { if ($locale !== 'en') toggleLocale(); }}>EN</button>
                </div>
              </div>

              <div class="prefs-footnote">{$i18n.shortcutsHint}</div>
            </div>
          {/if}
        </div>

        <button class="chip-btn" type="button" on:click={toggleLocale} title={$i18n.langSwitchTitle}>{$i18n.langSwitchLabel}</button>
      </div>

      <button class="refresh-btn" type="button" on:click={handleRefresh} disabled={isRefreshing}>
        <svg class="refresh-icon" class:spinning={isRefreshing} width="12" height="12" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
          <path d="M13.451 5.609l-.579-.939-1.068.812-.076.094c.335.57.528 1.236.528 1.949 0 2.044-1.6 3.703-3.588 3.703-1.987 0-3.599-1.659-3.599-3.703C5.069 5.481 6.681 3.822 8.668 3.822c.32 0 .631.047.926.131l-.85.85h2.932V1.87l-.907.906A5.266 5.266 0 008.668 2.12c-2.898 0-5.244 2.421-5.244 5.405 0 2.985 2.346 5.405 5.244 5.405 2.898 0 5.244-2.42 5.244-5.405a5.44 5.44 0 00-.461-2.176v.26z"/>
        </svg>
        <span class="refresh-text">{isRefreshing ? $i18n.refreshingNow : $i18n.refreshNow}</span>
      </button>
    </div>
  </div>
</header>

<style>
  .top-bar-wrap {
    position: sticky;
    top: 0;
    z-index: 100;
    padding: 12px var(--spacing-xl) 0;
    max-width: 1600px;
    margin: 0 auto;
    width: 100%;
  }
  .top-bar {
    padding: 9px 14px;
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
    align-items: center;
    gap: 10px;
    overflow: visible;
  }
  .top-bar::after {
    content: '';
    position: absolute;
    left: 0;
    right: 0;
    top: 0;
    height: 1px;
    background: var(--edge-highlight);
    opacity: 0.9;
    pointer-events: none;
  }
  .brand {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
  }
  .logo-mark {
    width: 28px;
    height: 28px;
    border-radius: 8px;
    display: flex;
    align-items: center;
    justify-content: center;
    color: var(--accent-strong);
    background: color-mix(in srgb, var(--accent) 14%, var(--surface-elevated));
    border: 1px solid color-mix(in srgb, var(--accent) 30%, var(--line));
    flex-shrink: 0;
  }
  .brand-text {
    display: flex;
    align-items: baseline;
    gap: 8px;
    min-width: 0;
  }
  .title {
    font-size: 13.5px;
    font-weight: 600;
    margin: 0;
    letter-spacing: -0.01em;
    color: var(--text-strong);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .subtitle {
    font-size: 11px;
    font-weight: 500;
    color: var(--muted);
    white-space: nowrap;
  }
  .tab-nav {
    display: inline-flex;
    align-items: center;
    padding: 3px;
    border-radius: 999px;
    background: var(--surface-subtle);
    border: 1px solid var(--surface-line);
    gap: 2px;
  }
  .tab-pill {
    border: 1px solid transparent;
    background: transparent;
    color: var(--muted);
    font-size: 12px;
    font-weight: 500;
    padding: 4px 14px;
    border-radius: 999px;
    cursor: pointer;
    white-space: nowrap;
    transition: background 180ms var(--ease-spring), color 180ms var(--ease-spring), border-color 180ms var(--ease-spring);
  }
  .tab-pill:hover:not(.active) {
    color: var(--text-strong);
  }
  .tab-pill.active {
    background: var(--pill-active-bg);
    border-color: var(--pill-active-border);
    color: var(--text-strong);
    font-weight: 600;
    box-shadow: 0 2px 8px rgba(15, 23, 42, 0.06);
  }
  .actions {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 7px;
    min-width: 0;
  }
  .chip-group {
    display: inline-flex;
    align-items: center;
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    background: var(--surface-subtle);
    position: relative;
    flex-shrink: 0;
  }
  .dropdown-wrap {
    position: relative;
    display: inline-flex;
    border-right: 1px solid var(--surface-line);
  }
  .popover-menu {
    position: absolute;
    top: calc(100% + 6px);
    right: 0;
    min-width: 162px;
    padding: 4px;
    display: flex;
    flex-direction: column;
    gap: 1px;
    background: var(--popover-bg);
    z-index: 200;
    box-shadow: 0 12px 28px rgba(15, 23, 42, 0.22);
  }
  .popover-menu button {
    border: none;
    background: transparent;
    color: var(--text-strong);
    text-align: left;
    padding: 6px 10px;
    font-size: 11.5px;
    border-radius: 6px;
    cursor: pointer;
    white-space: nowrap;
  }
  .popover-menu button:hover {
    background: var(--pill-active-bg);
  }
  .prefs-popover {
    position: absolute;
    top: calc(100% + 6px);
    right: 0;
    width: 268px;
    padding: 12px;
    display: flex;
    flex-direction: column;
    gap: 9px;
    background: var(--popover-bg);
    z-index: 210;
    box-shadow: 0 14px 32px rgba(15, 23, 42, 0.24);
  }
  .prefs-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .prefs-title {
    font-size: 11.5px;
    font-weight: 600;
    color: var(--text-strong);
  }
  .prefs-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }
  .prefs-label {
    font-size: 11px;
    color: var(--muted);
    white-space: nowrap;
  }
  .prefs-seg {
    display: inline-flex;
    border: 1px solid var(--surface-line);
    border-radius: 999px;
    padding: 2px;
    background: var(--surface-subtle);
  }
  .prefs-seg button {
    border: 1px solid transparent;
    background: transparent;
    color: var(--muted);
    font-size: 10.5px;
    font-weight: 500;
    padding: 2px 7px;
    border-radius: 999px;
    cursor: pointer;
    white-space: nowrap;
  }
  .prefs-seg button.active {
    background: var(--pill-active-bg);
    border-color: var(--pill-active-border);
    color: var(--text-strong);
    font-weight: 600;
  }
  .prefs-input {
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
  .prefs-footnote {
    font-size: 10px;
    color: var(--muted);
    line-height: 1.4;
    padding-top: 2px;
    border-top: 1px solid var(--surface-line);
  }
  .menu-sep {
    height: 1px;
    background: var(--surface-line);
    margin: 2px 2px;
  }
  .ttl-pill {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 0 8px;
    height: 26px;
    border-radius: 999px;
    font-size: 10.5px;
    font-family: var(--code-font);
    font-weight: 500;
    border: 1px solid var(--surface-line);
    background: var(--surface-subtle);
    color: var(--muted);
    white-space: nowrap;
    flex-shrink: 0;
  }
  .ttl-dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    flex-shrink: 0;
  }
  .ttl-warm {
    color: var(--text-strong);
    border-color: color-mix(in srgb, var(--accent-emerald) 38%, transparent);
    background: color-mix(in srgb, var(--accent-emerald) 12%, transparent);
  }
  .ttl-warm .ttl-dot { background: var(--accent-emerald); }
  .ttl-cooling {
    color: var(--warm);
    border-color: color-mix(in srgb, var(--warm) 38%, transparent);
    background: color-mix(in srgb, var(--warm) 12%, transparent);
  }
  .ttl-cooling .ttl-dot { background: var(--warm); animation: pulse 1.2s infinite; }
  .ttl-cold .ttl-dot { background: var(--muted-soft); }
  .chip-btn {
    border: none;
    border-right: 1px solid var(--surface-line);
    background: transparent;
    color: var(--muted);
    padding: 4px 8px;
    font-size: 11px;
    font-family: var(--code-font);
    font-weight: 500;
    cursor: pointer;
    height: 26px;
    white-space: nowrap;
    transition: background 160ms, color 160ms;
  }
  .chip-btn:last-child {
    border-right: none;
  }
  .chip-btn:hover {
    background: var(--pill-active-bg);
    color: var(--text-strong);
  }
  .chip-btn.has-indicator {
    color: var(--accent-text);
  }
  .refresh-btn {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    border: 1px solid var(--line-strong);
    background: var(--pill-active-bg);
    color: var(--text-strong);
    border-radius: var(--radius-sm);
    padding: 0 11px;
    height: 28px;
    font-size: 12px;
    font-weight: 500;
    cursor: pointer;
    white-space: nowrap;
    flex-shrink: 0;
    transition: border-color 180ms var(--ease-spring), background 180ms, transform 180ms var(--ease-spring);
  }
  .refresh-btn:hover:not(:disabled) {
    border-color: var(--accent);
    transform: translateY(-1px);
  }
  .refresh-btn:disabled {
    opacity: 0.6;
    cursor: wait;
  }
  .refresh-icon.spinning {
    animation: spin-icon 0.8s linear infinite;
  }
  @keyframes spin-icon {
    to { transform: rotate(360deg); }
  }
  .status-pill {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 0 8px;
    height: 26px;
    border-radius: 999px;
    border: 1px solid var(--surface-line);
    color: var(--muted);
    font-size: 11px;
    font-weight: 500;
    background: var(--surface-subtle);
    max-width: 132px;
    white-space: nowrap;
    flex-shrink: 1;
    min-width: 0;
  }
  .status-label {
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .status-indicator {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--muted);
    flex-shrink: 0;
  }
  .status-pill.idle .status-indicator {
    background: var(--accent-emerald);
  }
  .status-pill.running .status-indicator {
    background: var(--warm);
    animation: pulse 1.4s infinite;
  }
  .status-pill.error .status-indicator {
    background: var(--danger);
  }
  .status-pill.error {
    color: var(--danger);
    border-color: color-mix(in srgb, var(--danger) 35%, transparent);
  }
  .export-toast {
    font-size: 11px;
    color: var(--accent-text);
    font-weight: 500;
    white-space: nowrap;
  }
  @keyframes pulse {
    0%, 100% { opacity: 0.45; }
    50% { opacity: 1; }
  }
  .countdown-container {
    position: relative;
    width: 26px;
    height: 26px;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }
  .ring-svg {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    transform: rotate(-90deg);
  }
  .ring-bg {
    fill: none;
    stroke: var(--surface-line);
    stroke-width: 1.8;
  }
  .ring-fg {
    fill: none;
    stroke: var(--accent);
    stroke-width: 1.8;
    stroke-linecap: round;
    transition: stroke-dashoffset 0.25s linear;
  }
  .time-text {
    position: relative;
    font-size: 9.5px;
    font-weight: 600;
    font-family: var(--code-font);
    color: var(--muted);
    font-variant-numeric: tabular-nums;
  }

  @media (max-width: 1340px) {
    .status-label {
      display: none;
    }
    .status-pill {
      padding: 0 7px;
      flex-shrink: 0;
    }
  }
  @media (max-width: 1200px) {
    .top-bar-wrap {
      padding: 10px var(--spacing-md) 0;
    }
    .subtitle {
      display: none;
    }
    .ttl-text {
      display: none;
    }
  }
  @media (max-width: 960px) {
    .top-bar {
      grid-template-columns: 1fr;
      justify-items: center;
      gap: 10px;
    }
    .brand,
    .actions {
      justify-content: center;
      flex-wrap: wrap;
    }
    .status-pill {
      display: none;
    }
    .ttl-text {
      display: inline;
    }
  }
</style>
