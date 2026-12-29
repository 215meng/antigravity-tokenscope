<script lang="ts">
  import { onDestroy, onMount } from 'svelte';
  import { dashboardError, dashboardRefreshing, dashboardState } from '../lib/dashboardStore';
  import { deriveDashboardInsights } from '../lib/deriveDashboardInsights';
  import { i18n, toggleLocale } from '../lib/i18n';
  import { preferences, toggleCurrency } from '../lib/preferencesStore';
  import { cycleThemePreference, themePreference } from '../lib/themeBridge';
  import { sidebarApi } from './sidebarApi';
  import SidebarKpi from './components/SidebarKpi.svelte';
  import SidebarTokenMix from './components/SidebarTokenMix.svelte';
  import SidebarModelUsage from './components/SidebarModelUsage.svelte';
  import SidebarWorkspaceUsage from './components/SidebarWorkspaceUsage.svelte';
  import SidebarHeatmap from './components/SidebarHeatmap.svelte';
  import SidebarSessionList from './components/SidebarSessionList.svelte';
  import SidebarSyncStatus from './components/SidebarSyncStatus.svelte';

  function getLocalDateKey(date: Date): string {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  }

  let todayDate = new Date();
  let todayKey = getLocalDateKey(todayDate);
  let dayCheckTimer: ReturnType<typeof setInterval> | null = null;

  onMount(() => {
    dayCheckTimer = setInterval(() => {
      const now = new Date();
      const nextKey = getLocalDateKey(now);
      if (nextKey !== todayKey) {
        todayKey = nextKey;
        todayDate = now;
        sidebarApi.postMessage({ type: 'sidebar/ready' });
      }
    }, 60_000);
  });

  onDestroy(() => {
    if (dayCheckTimer !== null) {
      clearInterval(dayCheckTimer);
      dayCheckTimer = null;
    }
  });

  $: insights = $dashboardState ? deriveDashboardInsights($dashboardState, todayDate) : null;
  $: isRefreshing = $dashboardRefreshing || insights?.syncStatus === 'running';
  $: latestActiveSessionMs = insights?.sortedSessions.find((s) => s.status === 'active')?.lastModifiedMs
    ?? insights?.sortedSessions[0]?.lastModifiedMs;
  $: themeIcon = $themePreference === 'light' ? '☀' : $themePreference === 'dark' ? '☾' : 'A';
  $: themeLabel = $themePreference === 'light'
    ? $i18n.themeLight
    : $themePreference === 'dark'
      ? $i18n.themeDark
      : $i18n.themeAuto;
  $: currencyGlyph = $preferences.currency === 'CNY' ? '¥' : '$';

  function handleRefresh() {
    sidebarApi.postMessage({ type: 'sidebar/refresh' });
  }

  function handleOpenDashboard() {
    sidebarApi.postMessage({ type: 'sidebar/openDashboard' });
  }

  function handleOpenSession(sessionId: string) {
    sidebarApi.postMessage({ type: 'sidebar/openSession', sessionId });
  }
</script>

{#if insights}
  <div class="sidebar-shell">
    <header class="sidebar-header frosted-card">
      <div class="sidebar-brand">
        <span class="sidebar-logo" aria-hidden="true">
          <svg width="13" height="13" viewBox="0 0 18 18" fill="none">
            <path d="M2.5 6V3.5C2.5 2.95 2.95 2.5 3.5 2.5H6M12 2.5H14.5C15.05 2.5 15.5 2.95 15.5 3.5V6M15.5 12V14.5C15.5 15.05 15.05 15.5 14.5 15.5H12M6 15.5H3.5C2.95 15.5 2.5 15.05 2.5 14.5V12" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
            <circle cx="9" cy="9" r="2.2" fill="currentColor"/>
          </svg>
        </span>
        <h1 class="sidebar-title"><span>{$i18n.sidebarTitle}</span></h1>
      </div>
      <div class="sidebar-actions">
        <button
          class="pill-btn"
          type="button"
          on:click={toggleCurrency}
          title={`${$i18n.currencyLabel}: ${$preferences.currency}`}
          aria-label={`${$i18n.currencyLabel}: ${$preferences.currency}`}
        >
          {currencyGlyph}
        </button>
        <button
          class="pill-btn"
          type="button"
          on:click={cycleThemePreference}
          title={`${$i18n.themeSwitchTitle} (${themeLabel})`}
          aria-label={`${$i18n.themeSwitchTitle} (${themeLabel})`}
        >
          {themeIcon}
        </button>
        <button class="lang-btn" type="button" on:click={toggleLocale} title={$i18n.langSwitchTitle}>
          {$i18n.langSwitchLabel}
        </button>
        <button class="icon-btn" type="button" on:click={handleRefresh} disabled={isRefreshing} title={$i18n.sidebarRefreshTitle} aria-label={$i18n.sidebarRefreshTitle}>
          <svg class:spinning={isRefreshing} width="14" height="14" viewBox="0 0 16 16" fill="currentColor"><path d="M13.451 5.609l-.579-.939-1.068.812-.076.094c.335.57.528 1.236.528 1.949 0 2.044-1.6 3.703-3.588 3.703-1.987 0-3.599-1.659-3.599-3.703C5.069 5.481 6.681 3.822 8.668 3.822c.32 0 .631.047.926.131l-.85.85h2.932V1.87l-.907.906A5.266 5.266 0 008.668 2.12c-2.898 0-5.244 2.421-5.244 5.405 0 2.985 2.346 5.405 5.244 5.405 2.898 0 5.244-2.42 5.244-5.405a5.44 5.44 0 00-.461-2.176v.26z"/></svg>
        </button>
        <button class="icon-btn" type="button" on:click={handleOpenDashboard} title={$i18n.sidebarOpenDashboardTitle} aria-label={$i18n.sidebarOpenDashboardTitle}>
          <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor"><path d="M1.5 1H6v1H2v12h12v-4h1v4.5l-.5.5h-13l-.5-.5v-13l.5-.5z"/><path d="M15 1.5V8h-1V2.707L7.243 9.465l-.707-.708L13.293 2H8V1h6.5l.5.5z"/></svg>
        </button>
      </div>
    </header>

    <main class="sidebar-content">
      {#if $dashboardError}
        <div class="error-banner" role="alert">
          <span>{$dashboardError}</span>
          <button class="retry-btn" on:click={() => sidebarApi.postMessage({ type: 'sidebar/ready' })}>{$i18n.retry}</button>
        </div>
      {/if}

      {#if !insights.hasSessions && (insights.syncStatus === 'running' || insights.exportStatus.status === 'running')}
        <div class="sync-banner" role="status">
          {$i18n.initialScanBannerShort}
        </div>
      {/if}

      <SidebarKpi
        summary={insights.summary}
        pricing={insights.pricing}
        monthlyUsage={insights.monthlyUsage}
        todayUsage={insights.todayUsage}
        heatmap={insights.analytics.activityHeatmap}
        models={insights.analytics.modelUsage}
        lastActivityAt={latestActiveSessionMs}
      />
      <SidebarTokenMix
        breakdown={insights.todayUsage}
        monthlyBreakdown={insights.monthlyUsage}
        dateLabel={insights.todayUsage.label}
        monthLabel={insights.monthlyUsage.label}
      />
      <SidebarModelUsage models={insights.analytics.modelUsage} />
      <SidebarWorkspaceUsage workspaces={insights.analytics.workspaceUsage ?? []} />
      <SidebarHeatmap heatmap={insights.analytics.activityHeatmap} />
      <SidebarSessionList
        sessions={insights.sortedSessions}
        onOpenSession={handleOpenSession}
      />
      <SidebarSyncStatus state={insights} />
    </main>
  </div>
{:else if $dashboardError}
  <div class="loading error-state">
    <span class="error-text">{$dashboardError}</span>
    <button class="retry-btn" on:click={() => sidebarApi.postMessage({ type: 'sidebar/ready' })}>{$i18n.retryLoad}</button>
  </div>
{:else}
  <div class="loading">
    <div class="loading-spinner"></div>
    <span>{$i18n.loadingSidebar}</span>
  </div>
{/if}

<style>
  .sidebar-shell {
    display: flex;
    flex-direction: column;
    min-height: 100vh;
    animation: fade-in 220ms var(--ease-spring);
  }
  .sidebar-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 8px 10px;
    margin: 8px 10px 0;
    border-radius: var(--radius);
    position: sticky;
    top: 8px;
    z-index: 10;
    gap: 6px;
  }
  .sidebar-brand {
    display: flex;
    align-items: center;
    gap: 7px;
    min-width: 0;
  }
  .sidebar-logo {
    width: 22px;
    height: 22px;
    border-radius: 6px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    color: var(--accent-strong);
    background: color-mix(in srgb, var(--accent) 14%, var(--surface-elevated));
    border: 1px solid color-mix(in srgb, var(--accent) 28%, var(--line));
    flex-shrink: 0;
  }
  .sidebar-title {
    margin: 0;
    font-size: 12px;
    font-weight: 600;
    color: var(--text-strong);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .sidebar-actions {
    display: flex;
    align-items: center;
    gap: 3px;
    flex-shrink: 0;
  }
  .icon-btn {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 24px;
    height: 24px;
    border: 1px solid transparent;
    background: transparent;
    color: var(--muted);
    border-radius: var(--radius-sm);
    cursor: pointer;
    transition: background 140ms, color 140ms, border-color 140ms;
  }
  .icon-btn:hover:not(:disabled) {
    background: var(--pill-active-bg);
    border-color: var(--line);
    color: var(--text-strong);
  }
  .icon-btn:disabled {
    opacity: 0.55;
    cursor: wait;
  }
  .icon-btn svg.spinning {
    animation: spin 0.8s linear infinite;
  }
  .pill-btn,
  .lang-btn {
    height: 22px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--line);
    background: var(--surface-subtle);
    color: var(--muted);
    font-size: 10px;
    font-family: var(--code-font);
    cursor: pointer;
    transition: color 140ms, border-color 140ms, background 140ms;
  }
  .pill-btn {
    width: 22px;
    padding: 0;
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }
  .lang-btn {
    padding: 0 7px;
  }
  .pill-btn:hover,
  .lang-btn:hover {
    color: var(--text-strong);
    border-color: var(--accent);
    background: var(--pill-active-bg);
  }
  .sidebar-content {
    padding: 10px;
    display: flex;
    flex-direction: column;
    gap: 10px;
    overflow-y: auto;
  }
  .loading {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: var(--spacing-sm);
    height: 200px;
    padding: 0 var(--spacing-md);
    text-align: center;
    color: var(--muted);
    font-size: 12px;
  }
  .error-text {
    color: var(--danger);
    word-break: break-word;
  }
  .retry-btn {
    padding: 4px 12px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--line);
    background: var(--pill-active-bg);
    color: var(--text-strong);
    cursor: pointer;
    font-size: 12px;
  }
  .sync-banner {
    padding: 8px 10px;
    border-radius: var(--radius-sm);
    border: 1px solid color-mix(in srgb, var(--accent) 30%, var(--line));
    background: color-mix(in srgb, var(--accent) 10%, var(--surface-glass));
    color: var(--accent-text);
    font-size: 11px;
    line-height: 1.4;
  }
  .error-banner {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 8px 10px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--danger);
    background: var(--surface-glass);
    color: var(--danger);
    font-size: 11px;
    line-height: 1.4;
  }
  .loading-spinner {
    width: 18px;
    height: 18px;
    border: 2px solid var(--surface-line);
    border-top-color: var(--accent);
    border-radius: 50%;
    animation: spin 0.8s linear infinite;
  }
  @keyframes spin {
    to { transform: rotate(360deg); }
  }
  @keyframes fade-in {
    from { opacity: 0; }
    to { opacity: 1; }
  }
</style>
