<script lang="ts">
  import { onDestroy, onMount, tick } from 'svelte';
  import { dashboardError, dashboardState } from './lib/dashboardStore';
  import { deriveDashboardInsights } from './lib/deriveDashboardInsights';
  import { i18n } from './lib/i18n';
  import { vscodeApi } from './lib/vscodeApi';
  import HeaderBar, { type DashboardTab } from './components/HeaderBar.svelte';
  import KpiStrip from './components/KpiStrip.svelte';
  import SessionLeaderboard from './components/SessionLeaderboard.svelte';
  import UsageTrendChart from './components/UsageTrendChart.svelte';
  import ActivityHeatmap from './components/ActivityHeatmap.svelte';
  import ModelUsage from './components/ModelUsage.svelte';
  import WorkspaceBreakdown from './components/WorkspaceBreakdown.svelte';
  import SourceModeBreakdown from './components/SourceModeBreakdown.svelte';
  import TokenBreakdownPanel from './components/TokenBreakdownPanel.svelte';
  import SystemStatus from './components/SystemStatus.svelte';
  import Configuration from './components/Configuration.svelte';
  import AboutMetrics from './components/AboutMetrics.svelte';

  function getLocalDateKey(date: Date): string {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  }

  function isEditableTarget(target: EventTarget | null): boolean {
    if (!(target instanceof HTMLElement)) return false;
    const tag = target.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
  }

  let todayDate = new Date();
  let todayKey = getLocalDateKey(todayDate);
  let dayCheckTimer: ReturnType<typeof setInterval> | null = null;
  let activeTab: DashboardTab = 'overview';
  let selectedDate: string | null = null;
  let drillWorkspace = '';
  let drillModel = '';
  let drillDate = '';
  let drillSeq = 0;

  function handleTabChange(nextTab: DashboardTab) {
    activeTab = nextTab;
  }

  function handleDrillWorkspace(workspaceUri: string) {
    drillWorkspace = workspaceUri;
    drillModel = '';
    drillDate = '';
    drillSeq += 1;
    activeTab = 'sessions';
  }

  function handleDrillModel(model: string) {
    drillModel = model;
    drillWorkspace = '';
    drillDate = '';
    drillSeq += 1;
    activeTab = 'sessions';
  }

  function handleDrillDate(date: string) {
    drillDate = date;
    drillWorkspace = '';
    drillModel = '';
    drillSeq += 1;
    activeTab = 'sessions';
  }

  async function focusSessionsSearch() {
    activeTab = 'sessions';
    await tick();
    const input = document.querySelector<HTMLInputElement>('[data-sessions-search="true"]');
    input?.focus();
    input?.select();
  }

  function handleGlobalKeydown(event: KeyboardEvent) {
    if (event.metaKey || event.ctrlKey || event.altKey) {
      return;
    }
    if (event.key === 'Escape') {
      if (selectedDate !== null) {
        selectedDate = null;
      }
      return;
    }
    if (isEditableTarget(event.target)) {
      return;
    }
    if (event.key === '1') {
      activeTab = 'overview';
    } else if (event.key === '2') {
      activeTab = 'sessions';
    } else if (event.key === '3') {
      activeTab = 'system';
    } else if (event.key === 'r' || event.key === 'R') {
      vscodeApi.postMessage({ type: 'dashboard/refresh' });
    } else if (event.key === '/') {
      event.preventDefault();
      void focusSessionsSearch();
    }
  }

  onMount(() => {
    dayCheckTimer = setInterval(() => {
      const now = new Date();
      const nextKey = getLocalDateKey(now);
      if (nextKey !== todayKey) {
        todayKey = nextKey;
        todayDate = now;
        vscodeApi.postMessage({ type: 'dashboard/ready' });
      }
    }, 60_000);
    if (typeof window !== 'undefined') {
      window.addEventListener('keydown', handleGlobalKeydown);
    }
  });

  onDestroy(() => {
    if (dayCheckTimer !== null) {
      clearInterval(dayCheckTimer);
      dayCheckTimer = null;
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('keydown', handleGlobalKeydown);
    }
  });

  $: insights = $dashboardState ? deriveDashboardInsights($dashboardState, todayDate) : null;
  $: selectedDayBin = selectedDate && insights
    ? insights.analytics.activityHeatmap.find((b) => b.date === selectedDate) ?? null
    : null;
  $: totalCacheSavingsUsd = insights
    ? insights.analytics.modelUsage.reduce((sum, m) => sum + (m.estimatedCacheSavingsUsd ?? 0), 0)
    : 0;
</script>

{#if insights}
  <div class="shell">
    <HeaderBar state={insights} {activeTab} onTabChange={handleTabChange} />

    <main class="main-content">
      {#if $dashboardError}
        <div class="error-banner frosted-card" role="alert">
          <span>{$dashboardError}</span>
          <button class="retry-btn" on:click={() => vscodeApi.postMessage({ type: 'dashboard/ready' })}>{$i18n.retry}</button>
        </div>
      {/if}

      {#if !insights.hasSessions && (insights.syncStatus === 'running' || insights.exportStatus.status === 'running')}
        <div class="sync-banner frosted-card" role="status">
          {$i18n.initialScanBanner}
        </div>
      {/if}

      {#if activeTab === 'overview'}
        <section aria-label="Overview Hero" class="hero-region">
          <KpiStrip
            summary={insights.summary}
            pricing={insights.pricing}
            monthlyUsage={insights.monthlyUsage}
            todayUsage={insights.todayUsage}
            heatmap={insights.analytics.activityHeatmap}
          />
        </section>

        <div class="dashboard-grid">
          <section aria-label="Analysis Canvas" class="analysis-canvas">
            <UsageTrendChart
              heatmap={insights.analytics.activityHeatmap}
              {selectedDate}
              onSelectDate={(d) => selectedDate = d}
            />
            <ActivityHeatmap
              heatmap={insights.analytics.activityHeatmap}
              {selectedDate}
              onSelectDate={(d) => selectedDate = d}
            />
            <ModelUsage models={insights.analytics.modelUsage} onSelectModel={handleDrillModel} />
          </section>

          <aside aria-label="Operations Rail" class="operations-rail">
            <TokenBreakdownPanel
              breakdown={insights.todayUsage}
              dateLabel={insights.todayUsage.label}
              monthBreakdown={insights.monthlyUsage}
              monthLabel={insights.monthlyUsage.label}
              last30DaysBreakdown={insights.last30DaysUsage}
              {selectedDayBin}
              onClearSelectedDay={() => selectedDate = null}
              onViewDaySessions={handleDrillDate}
              {totalCacheSavingsUsd}
            />
            {#if (insights.analytics.workspaceUsage?.length ?? 0) > 0}
              <WorkspaceBreakdown
                workspaces={insights.analytics.workspaceUsage ?? []}
                onSelectWorkspace={handleDrillWorkspace}
              />
            {/if}
          </aside>
        </div>
      {:else if activeTab === 'sessions'}
        <section aria-label="Session Deck" class="session-deck">
          <SessionLeaderboard
            sessions={insights.sortedSessions}
            totalSessionCount={insights.summary.sessionCount}
            initialWorkspace={drillWorkspace}
            initialModel={drillModel}
            initialDate={drillDate}
            {drillSeq}
            onClearExternalFilters={() => { drillWorkspace = ''; drillModel = ''; drillDate = ''; }}
          />
        </section>
      {:else}
        <section aria-label="System Status & Coverage" class="system-grid">
          <SourceModeBreakdown coverage={insights.analytics.rpcCoverage} exportedInLastRun={insights.exportStatus.lastExportedCount} />
          <SystemStatus state={insights} />
          <Configuration state={insights} />
          <AboutMetrics />
        </section>
      {/if}
    </main>
  </div>
{:else if $dashboardError}
  <div class="loading error-state">
    <p class="error-text">{$dashboardError}</p>
    <button class="retry-btn" on:click={() => vscodeApi.postMessage({ type: 'dashboard/ready' })}>{$i18n.retryLoad}</button>
  </div>
{:else}
  <div class="loading">
    <div class="skeleton-shell frosted-card">
      <div class="skeleton-pulse-dot"></div>
      <span>{$i18n.waitingDashboard}</span>
    </div>
  </div>
{/if}

<style>
  .shell {
    display: flex;
    flex-direction: column;
    min-height: 100vh;
    animation: fade-in 240ms var(--ease-spring, ease);
  }
  .main-content {
    padding: var(--spacing-md) var(--spacing-xl) var(--spacing-xl);
    display: flex;
    flex-direction: column;
    gap: var(--spacing-md);
    max-width: 1600px;
    margin: 0 auto;
    width: 100%;
  }
  .hero-region {
    width: 100%;
  }
  .dashboard-grid {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 360px;
    gap: var(--spacing-md);
    align-items: start;
  }
  .analysis-canvas {
    display: flex;
    flex-direction: column;
    gap: var(--spacing-md);
    min-width: 0;
  }
  .operations-rail {
    display: flex;
    flex-direction: column;
    gap: var(--spacing-md);
    position: sticky;
    top: 76px;
    min-width: 0;
  }
  .system-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--spacing-md);
    align-items: stretch;
  }
  .session-deck {
    width: 100%;
  }
  .loading {
    padding: 42px 20px;
    text-align: center;
    color: var(--muted);
    display: flex;
    flex-direction: column;
    gap: 12px;
    align-items: center;
    justify-content: center;
    height: 100vh;
    font-size: 13px;
  }
  .skeleton-shell {
    display: inline-flex;
    align-items: center;
    gap: 10px;
    padding: 12px 20px;
    border-radius: 999px;
  }
  .skeleton-pulse-dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--accent);
    animation: pulse-ring 1.6s ease-in-out infinite;
  }
  @keyframes pulse-ring {
    0%, 100% { transform: scale(0.9); opacity: 0.55; }
    50% { transform: scale(1.2); opacity: 1; }
  }
  .error-text {
    margin: 0;
    color: var(--danger);
    max-width: 520px;
    word-break: break-word;
  }
  .retry-btn {
    padding: 6px 14px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--line-strong);
    background: var(--pill-active-bg);
    color: var(--text-strong);
    cursor: pointer;
    font-size: 12px;
    transition: border-color 180ms var(--ease-spring), transform 180ms var(--ease-spring);
  }
  .retry-btn:hover {
    border-color: var(--accent);
    transform: translateY(-1px);
  }
  .sync-banner {
    padding: 10px 16px;
    border-color: color-mix(in srgb, var(--accent) 30%, var(--line));
    color: var(--accent-text);
    font-size: 12.5px;
  }
  .error-banner {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 10px 16px;
    border-color: color-mix(in srgb, var(--danger) 40%, var(--line));
    color: var(--danger);
    font-size: 12.5px;
  }
  @keyframes fade-in {
    from {
      opacity: 0;
      transform: translateY(4px);
    }
    to {
      opacity: 1;
      transform: none;
    }
  }

  @media (max-width: 1200px) {
    .dashboard-grid {
      grid-template-columns: 1fr;
    }
    .main-content {
      padding: var(--spacing-md);
    }
    .operations-rail {
      position: static;
    }
  }
  @media (max-width: 820px) {
    .system-grid {
      grid-template-columns: 1fr;
    }
  }
</style>
