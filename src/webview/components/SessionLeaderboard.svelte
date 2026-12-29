<script lang="ts">
  import { onDestroy } from 'svelte';
  import type {
    DashboardSession,
    SessionQueryFilter,
    SessionQueryResult,
    SessionQuerySortKey,
    SessionQueryViewMode
  } from '../../types';
  import { formatLocalDateKey } from '../../core/usageSummary';
  import { formatModelDisplayName } from '../../modelAliases';
  import { formatCompact, formatCurrency, formatDate, formatNumber, formatSource } from '../lib/formatters';
  import { hasHostSessionQuery, queryHostSessions } from '../lib/hostBridge';
  import { i18n, locale } from '../lib/i18n';
  import { preferences, updatePreferences } from '../lib/preferencesStore';
  import SparkBars from './SparkBars.svelte';

  export let sessions: DashboardSession[];
  export let totalSessionCount: number | undefined = undefined;
  export let initialWorkspace = '';
  export let initialModel = '';
  export let initialDate = '';
  export let drillSeq = 0;
  export let onClearExternalFilters: (() => void) | undefined = undefined;

  const PAGE_SIZE = 20;
  let searchQuery = '';
  let filterMode: SessionQueryFilter = 'all';
  let workspaceFilter = initialWorkspace;
  let modelFilter = initialModel;
  let dateFilter = initialDate;
  let viewMode: SessionQueryViewMode = $preferences.sessionViewMode;
  let hideSubagents = $preferences.hideSubagents;
  let sortKey: SessionQuerySortKey = 'recent';
  let sortDesc = true;
  let page = 1;
  let expandedSessionId: string | null = null;
  let copiedSessionId: string | null = null;
  let copyFeedbackTimer: ReturnType<typeof setTimeout> | null = null;

  let remoteResult: SessionQueryResult | null = null;
  let remoteLoading = false;
  let querySeq = 0;
  let searchTimer: ReturnType<typeof setTimeout> | null = null;
  let lastDrillSeq = drillSeq;
  let lastSessionsRef: DashboardSession[] | null = null;

  $: serverMode = hasHostSessionQuery();

  async function runRemoteQuery() {
    if (!serverMode) return;
    const seq = ++querySeq;
    remoteLoading = true;
    try {
      const res = await queryHostSessions({
        query: searchQuery.trim() || undefined,
        filter: filterMode,
        workspace: workspaceFilter || undefined,
        model: modelFilter || undefined,
        date: dateFilter || undefined,
        hideSubagents,
        viewMode,
        sortKey,
        sortDesc,
        page,
        pageSize: PAGE_SIZE
      });
      if (seq === querySeq && res) {
        remoteResult = res;
        if (res.page !== page) {
          page = res.page;
        }
      }
    } finally {
      if (seq === querySeq) remoteLoading = false;
    }
  }

  function scheduleRemoteQuery(delayMs = 180) {
    if (!serverMode) return;
    if (searchTimer) {
      clearTimeout(searchTimer);
      searchTimer = null;
    }
    if (delayMs <= 0) {
      void runRemoteQuery();
      return;
    }
    searchTimer = setTimeout(() => {
      searchTimer = null;
      void runRemoteQuery();
    }, delayMs);
  }

  // 同步外部跳转（使用单调递增 drillSeq 避免重复点击同一工作区/模型失效）
  $: if (drillSeq !== lastDrillSeq) {
    lastDrillSeq = drillSeq;
    workspaceFilter = initialWorkspace;
    modelFilter = initialModel;
    dateFilter = initialDate;
    page = 1;
    scheduleRemoteQuery(0);
  }

  // 仅当上游 sessions 引用实际更新时再同步服务端分页，避免切 Tab/下钻双重请求
  $: if (serverMode && sessions && sessions !== lastSessionsRef) {
    lastSessionsRef = sessions;
    scheduleRemoteQuery(0);
  }

  onDestroy(() => {
    if (searchTimer) clearTimeout(searchTimer);
    if (copyFeedbackTimer) clearTimeout(copyFeedbackTimer);
  });

  // 本地内存回退过滤（VS Code Webview / 测试环境）
  $: localWorkspaceOptions = (() => {
    const map = new Map<string, { name: string; count: number }>();
    for (const s of sessions) {
      if (!s.workspaceUri || !s.workspaceName) continue;
      const cur = map.get(s.workspaceUri) ?? { name: s.workspaceName, count: 0 };
      cur.count += 1;
      map.set(s.workspaceUri, cur);
    }
    return Array.from(map.entries())
      .map(([uri, m]) => ({ uri, name: m.name, count: m.count }))
      .sort((a, b) => b.count - a.count);
  })();

  $: localModelOptions = (() => {
    const map = new Map<string, number>();
    for (const s of sessions) {
      for (const m of (s.models ?? (s.primaryModel ? [s.primaryModel] : []))) {
        map.set(m, (map.get(m) ?? 0) + 1);
      }
    }
    return Array.from(map.entries())
      .map(([model, count]) => ({ model, count }))
      .sort((a, b) => b.count - a.count);
  })();

  function matchesLocalDate(session: DashboardSession, targetDate: string): boolean {
    if (Array.isArray(session.activeDates) && session.activeDates.length > 0) {
      return session.activeDates.includes(targetDate);
    }
    if (session.lastModifiedMs > 0) {
      return formatLocalDateKey(new Date(session.lastModifiedMs)) === targetDate;
    }
    return false;
  }

  $: localFiltered = (() => {
    const q = searchQuery.trim().toLowerCase();
    const excludeSub = hideSubagents || viewMode === 'grouped';
    const list = sessions.filter((s) => {
      if (filterMode === 'active' && s.status !== 'active') return false;
      if (filterMode === 'archived' && s.status !== 'archived') return false;
      if (filterMode === 'reported' && s.mode !== 'reported') return false;
      if (filterMode === 'estimated' && s.mode !== 'estimated') return false;
      if (excludeSub && s.isSubagent) return false;
      if (workspaceFilter) {
        if (workspaceFilter === '__none__' && s.workspaceUri) return false;
        if (workspaceFilter !== '__none__' && s.workspaceUri !== workspaceFilter) return false;
      }
      if (modelFilter) {
        const models = s.models ?? (s.primaryModel ? [s.primaryModel] : []);
        if (!models.includes(modelFilter)) return false;
      }
      if (dateFilter && !matchesLocalDate(s, dateFilter)) {
        return false;
      }
      if (q) {
        const hay = `${s.label} ${s.sessionId} ${s.workspaceName ?? ''} ${s.primaryModel ?? ''} ${(s.models ?? []).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    return [...list].sort((a, b) => {
      const grouped = viewMode === 'grouped';
      let diff = 0;
      if (sortKey === 'total') {
        diff = (grouped ? (a.rollupTokens ?? a.latest.totalTokens) : a.latest.totalTokens)
          - (grouped ? (b.rollupTokens ?? b.latest.totalTokens) : b.latest.totalTokens);
      } else if (sortKey === 'cost') {
        diff = (grouped ? (a.rollupCostUsd ?? a.costUsd ?? 0) : (a.costUsd ?? 0))
          - (grouped ? (b.rollupCostUsd ?? b.costUsd ?? 0) : (b.costUsd ?? 0));
      } else if (sortKey === 'messages') diff = a.messageCount - b.messageCount;
      else if (sortKey === 'delta') diff = a.latestDelta.totalTokens - b.latestDelta.totalTokens;
      else if (sortKey === 'cacheHit') diff = (a.cacheHitRate ?? -1) - (b.cacheHitRate ?? -1);
      else diff = a.lastModifiedMs - b.lastModifiedMs;
      return sortDesc ? -diff : diff;
    });
  })();

  $: workspaceOptions = remoteResult ? remoteResult.workspaceOptions : localWorkspaceOptions;
  $: modelOptions = remoteResult ? remoteResult.modelOptions : localModelOptions;
  $: totalFilteredCount = remoteResult ? remoteResult.totalFiltered : localFiltered.length;
  $: totalPages = Math.max(1, Math.ceil(totalFilteredCount / PAGE_SIZE));
  $: if (page > totalPages) {
    page = totalPages;
  }
  $: pagedSessions = remoteResult
    ? remoteResult.items
    : localFiltered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  $: isTruncated = !remoteResult && totalSessionCount !== undefined && totalSessionCount > sessions.length;

  function setFilter(next: SessionQueryFilter) {
    filterMode = next;
    page = 1;
    scheduleRemoteQuery(0);
  }

  function setViewMode(next: SessionQueryViewMode) {
    viewMode = next;
    updatePreferences({ sessionViewMode: next });
    page = 1;
    scheduleRemoteQuery(0);
  }

  function handleHideSubagentsChange() {
    updatePreferences({ hideSubagents });
    page = 1;
    scheduleRemoteQuery(0);
  }

  function toggleSort(key: SessionQuerySortKey) {
    if (sortKey === key) sortDesc = !sortDesc;
    else { sortKey = key; sortDesc = true; }
    page = 1;
    scheduleRemoteQuery(0);
  }

  function goPage(nextPage: number) {
    page = Math.max(1, Math.min(totalPages, nextPage));
    scheduleRemoteQuery(0);
  }

  function clearDateFilter() {
    dateFilter = '';
    page = 1;
    onClearExternalFilters?.();
    scheduleRemoteQuery(0);
  }

  function clearFilters() {
    searchQuery = '';
    filterMode = 'all';
    workspaceFilter = '';
    modelFilter = '';
    dateFilter = '';
    hideSubagents = false;
    updatePreferences({ hideSubagents: false });
    page = 1;
    onClearExternalFilters?.();
    scheduleRemoteQuery(0);
  }

  function toggleExpand(sessionId: string) {
    expandedSessionId = expandedSessionId === sessionId ? null : sessionId;
  }

  async function copySessionId(event: MouseEvent, sessionId: string) {
    event.stopPropagation();
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(sessionId);
        copiedSessionId = sessionId;
        if (copyFeedbackTimer) clearTimeout(copyFeedbackTimer);
        copyFeedbackTimer = setTimeout(() => { copiedSessionId = null; }, 1800);
      }
    } catch {
      // Ignore clipboard rejection
    }
  }

  function getDetailBarWidths(session: DashboardSession) {
    const l = session.latest;
    const sum = Math.max(l.inputTokens + l.outputTokens + l.cacheReadTokens + l.cacheWriteTokens + l.reasoningTokens, 1);
    return {
      cache: ((l.cacheReadTokens + l.cacheWriteTokens) / sum) * 100,
      input: (l.inputTokens / sum) * 100,
      output: (l.outputTokens / sum) * 100,
      reasoning: (l.reasoningTokens / sum) * 100
    };
  }
</script>

<article class="analytical-table-container frosted-card">
  <div class="table-header">
    <div class="title-group">
      <h2 class="section-title">{$i18n.sessionDeckTitle}</h2>
      <div class="table-meta">
        {#if remoteResult}
          <span class="server-badge">{$i18n.serverQueryActive} · {remoteResult.totalSessions}</span>
        {:else if isTruncated && totalSessionCount !== undefined}
          <span class="truncate-badge">{$i18n.truncatedSessionsNotice(sessions.length, totalSessionCount)}</span>
        {:else}
          {$i18n.sessionDeckSubtitle}
        {/if}
      </div>
    </div>

    <div class="toolbar">
      <input
        type="search"
        class="search-input"
        data-sessions-search="true"
        placeholder={$i18n.searchSessionsPlaceholder}
        bind:value={searchQuery}
        on:input={() => { page = 1; scheduleRemoteQuery(180); }}
      />
      <div class="filter-group" role="group">
        <button class="filter-btn" class:active={viewMode === 'flat'} type="button" on:click={() => setViewMode('flat')}>{$i18n.viewFlat}</button>
        <button class="filter-btn" class:active={viewMode === 'grouped'} type="button" on:click={() => setViewMode('grouped')}>{$i18n.viewGrouped}</button>
      </div>
      <div class="filter-group" role="group">
        <button class="filter-btn" class:active={filterMode === 'all'} type="button" on:click={() => setFilter('all')}>{$i18n.filterAll}</button>
        <button class="filter-btn" class:active={filterMode === 'active'} type="button" on:click={() => setFilter('active')}>{$i18n.filterActive}</button>
        <button class="filter-btn" class:active={filterMode === 'archived'} type="button" on:click={() => setFilter('archived')}>{$i18n.filterArchived}</button>
        <button class="filter-btn" class:active={filterMode === 'reported'} type="button" on:click={() => setFilter('reported')}>{$i18n.filterReported}</button>
        <button class="filter-btn" class:active={filterMode === 'estimated'} type="button" on:click={() => setFilter('estimated')}>{$i18n.filterEstimated}</button>
      </div>
    </div>
  </div>

  {#if workspaceOptions.length > 0 || modelOptions.length > 0 || viewMode === 'flat' || dateFilter}
    <div class="sub-toolbar">
      {#if workspaceOptions.length > 0}
        <select class="select-chip" bind:value={workspaceFilter} on:change={() => { page = 1; onClearExternalFilters?.(); scheduleRemoteQuery(0); }}>
          <option value="">{$i18n.workspaceFilterAll}</option>
          <option value="__none__">{$i18n.workspaceUnbound}</option>
          {#each workspaceOptions as opt (opt.uri)}
            <option value={opt.uri}>{opt.name} ({opt.count})</option>
          {/each}
        </select>
      {/if}
      {#if modelOptions.length > 0}
        <select class="select-chip" bind:value={modelFilter} on:change={() => { page = 1; onClearExternalFilters?.(); scheduleRemoteQuery(0); }}>
          <option value="">{$i18n.modelFilterAll}</option>
          {#each modelOptions as opt (opt.model)}
            <option value={opt.model}>{formatModelDisplayName(opt.model)} ({opt.count})</option>
          {/each}
        </select>
      {/if}
      {#if dateFilter}
        <button class="date-chip" type="button" on:click={clearDateFilter}>
          {$i18n.dateFilterChip(dateFilter)} ×
        </button>
      {/if}
      {#if viewMode === 'flat'}
        <label class="toggle-sub">
          <input type="checkbox" bind:checked={hideSubagents} on:change={handleHideSubagentsChange} />
          <span>{$i18n.hideSubagents}</span>
        </label>
      {/if}
      {#if searchQuery || workspaceFilter || modelFilter || dateFilter || filterMode !== 'all' || hideSubagents}
        <button class="clear-btn" type="button" on:click={clearFilters} title="Clear filters">×</button>
      {/if}
      {#if remoteLoading}
        <span class="loading-dot">…</span>
      {/if}
    </div>
  {/if}

  <div class="table-scroll-area">
    <table class="data-table">
      <thead>
        <tr>
          <th class="col-session">
            <button class="sort-btn" type="button" on:click={() => toggleSort('recent')}>{$i18n.colSession}{sortKey === 'recent' ? (sortDesc ? ' ↓' : ' ↑') : ''}</button>
          </th>
          <th class="col-mode">{$i18n.colMode}</th>
          <th class="col-num num">
            <button class="sort-btn" type="button" on:click={() => toggleSort('cost')}>{$i18n.colCost}{sortKey === 'cost' ? (sortDesc ? ' ↓' : ' ↑') : ''}</button>
          </th>
          <th class="col-hit num">
            <button class="sort-btn" type="button" on:click={() => toggleSort('cacheHit')}>{$i18n.colCacheHit}{sortKey === 'cacheHit' ? (sortDesc ? ' ↓' : ' ↑') : ''}</button>
          </th>
          <th class="col-num num">
            <button class="sort-btn" type="button" on:click={() => toggleSort('messages')}>{$i18n.colMessages}{sortKey === 'messages' ? (sortDesc ? ' ↓' : ' ↑') : ''}</button>
          </th>
          <th class="col-total num">
            <button class="sort-btn" type="button" on:click={() => toggleSort('total')}>{$i18n.colTotal}{sortKey === 'total' ? (sortDesc ? ' ↓' : ' ↑') : ''}</button>
          </th>
          <th class="col-delta num">
            <button class="sort-btn" type="button" on:click={() => toggleSort('delta')}>{$i18n.colDelta}{sortKey === 'delta' ? (sortDesc ? ' ↓' : ' ↑') : ''}</button>
          </th>
          <th class="col-pulse">{$i18n.colPulse}</th>
        </tr>
      </thead>
      <tbody>
        {#if pagedSessions.length > 0}
          {#each pagedSessions as session (session.sessionId)}
            {@const showRollup = viewMode === 'grouped' && (session.subagentCount ?? 0) > 0}
            {@const displayTokens = showRollup ? (session.rollupTokens ?? session.latest.totalTokens) : session.latest.totalTokens}
            {@const displayCost = showRollup ? (session.rollupCostUsd ?? session.costUsd) : session.costUsd}
            {@const isExpanded = expandedSessionId === session.sessionId}
            <tr
              class="data-row"
              class:expanded={isExpanded}
              tabindex="0"
              aria-expanded={isExpanded}
              on:click={() => toggleExpand(session.sessionId)}
              on:keydown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggleExpand(session.sessionId); } }}
            >
              <td class="col-session">
                <div class="session-info">
                  <div class="session-title-line">
                    <span class="session-name" title="{session.label} ({session.sessionId})">{session.label}</span>
                    {#if session.subagentCount && session.subagentCount > 0}
                      <span class="sub-chip">{$i18n.subagentBadge(session.subagentCount)}</span>
                    {/if}
                  </div>
                  <div class="session-details">
                    <span>{formatDate(session.lastModifiedMs, $locale)}</span>
                    {#if session.workspaceName}
                      <span class="ws-chip">{session.workspaceName}</span>
                    {/if}
                    {#if session.primaryModel}
                      <span class="model-chip">{formatModelDisplayName(session.primaryModel)}</span>
                    {/if}
                  </div>
                </div>
              </td>
              <td class="col-mode">
                <div class="tags">
                  <span class:tag={true} class:status-archived={session.status === 'archived'}>{session.status === 'active' ? $i18n.statusActive : $i18n.statusArchived}</span>
                  <span class="tag mode-{session.mode}">{session.mode === 'reported' ? $i18n.modeReported : $i18n.modeEstimated}</span>
                  <span class="tag source-{session.source}">{formatSource(session.source, $locale)}</span>
                </div>
              </td>
              <td class="col-num num"><span class="value-mono">{displayCost !== undefined && displayCost > 0 ? formatCurrency(displayCost, $preferences) : '—'}</span></td>
              <td class="col-hit num"><span class="value-hit" title={$i18n.cacheHitFormulaHint}>{session.cacheHitRate !== undefined ? `${session.cacheHitRate.toFixed(0)}%` : '—'}</span></td>
              <td class="col-num num"><span class="value-large">{formatNumber(session.messageCount)}</span></td>
              <td class="col-total num"><span class="value-large">{formatNumber(displayTokens)}</span></td>
              <td class="col-delta num">
                {#if session.latestDelta.totalTokens > 0}
                  <span class="delta-positive">+{formatNumber(session.latestDelta.totalTokens)}</span>
                {:else}
                  <span class="delta-neutral">0</span>
                {/if}
              </td>
              <td class="col-pulse"><div class="spark-container"><SparkBars series={session.recentTotals} /></div></td>
            </tr>
            {#if isExpanded}
              {@const barW = getDetailBarWidths(session)}
              {@const sessionModels = session.models && session.models.length > 0 ? session.models : (session.primaryModel ? [session.primaryModel] : [])}
              <tr class="detail-row">
                <td colspan="8">
                  <div class="detail-panel">
                    <div class="detail-col">
                      <div class="detail-bar">
                        {#if barW.cache > 0}<span class="seg-cache" style="width: {barW.cache}%"></span>{/if}
                        {#if barW.input > 0}<span class="seg-input" style="width: {barW.input}%"></span>{/if}
                        {#if barW.output > 0}<span class="seg-output" style="width: {barW.output}%"></span>{/if}
                        {#if barW.reasoning > 0}<span class="seg-reasoning" style="width: {barW.reasoning}%"></span>{/if}
                      </div>
                      <div class="detail-metrics">
                        <span>{$i18n.inputShort}: <strong>{formatNumber(session.latest.inputTokens)}</strong></span>
                        <span>{$i18n.outputShort}: <strong>{formatNumber(session.latest.outputTokens)}</strong></span>
                        <span>{$i18n.cacheReadDesc}: <strong>{formatNumber(session.latest.cacheReadTokens)}</strong></span>
                        <span>{$i18n.cacheWriteDesc}: <strong>{formatNumber(session.latest.cacheWriteTokens)}</strong></span>
                        <span>{$i18n.reasoningShort}: <strong>{formatNumber(session.latest.reasoningTokens)}</strong></span>
                      </div>
                    </div>

                    <div class="detail-col detail-meta-col">
                      <div class="detail-id-row">
                        <span class="detail-k">ID</span>
                        <code class="detail-id">{session.sessionId}</code>
                        <button
                          type="button"
                          class="copy-btn"
                          on:click={(e) => copySessionId(e, session.sessionId)}
                        >
                          {copiedSessionId === session.sessionId ? $i18n.copiedLabel : $i18n.copyIdLabel}
                        </button>
                      </div>
                      {#if sessionModels.length > 0}
                        <div class="detail-models-row">
                          <span class="detail-k">{$i18n.modelsUsedLabel}</span>
                          <div class="detail-chips">
                            {#each sessionModels as m}
                              <span class="model-chip">{formatModelDisplayName(m)}</span>
                            {/each}
                          </div>
                        </div>
                      {/if}
                      <div class="detail-extra-row">
                        <span>{$i18n.snapshotsCountLabel}: <strong>{session.snapshotCount}</strong></span>
                        {#if session.parentSessionId}
                          <span>Parent: <code>{session.parentSessionId.slice(0, 8)}</code></span>
                        {/if}
                        {#if session.workspaceUri}
                          <span class="ws-path" title={session.workspaceUri}>{session.workspaceName ?? session.workspaceUri}</span>
                        {/if}
                        {#if session.recentTotals.length > 1}
                          <span class="detail-peak">Peak: <strong>{formatCompact(Math.max(...session.recentTotals))}</strong></span>
                        {/if}
                      </div>
                    </div>
                  </div>
                </td>
              </tr>
            {/if}
          {/each}
        {:else}
          <tr><td colspan="8" class="empty-state">{sessions.length === 0 ? $i18n.emptySessions : $i18n.noMatchingSessions}</td></tr>
        {/if}
      </tbody>
    </table>
  </div>

  {#if totalFilteredCount > PAGE_SIZE}
    <div class="pagination-bar">
      <span class="page-info">{$i18n.pageSummary(page, totalPages, totalFilteredCount)}</span>
      <div class="page-actions">
        <button class="page-btn" type="button" disabled={page <= 1} on:click={() => goPage(page - 1)}>{$i18n.prevPage}</button>
        <button class="page-btn" type="button" disabled={page >= totalPages} on:click={() => goPage(page + 1)}>{$i18n.nextPage}</button>
      </div>
    </div>
  {/if}
</article>

<style>
  .analytical-table-container { display: flex; flex-direction: column; overflow: hidden; }
  .table-header { padding: 12px 16px; border-bottom: 1px solid var(--surface-line); display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px; }
  .sub-toolbar { padding: 7px 16px; border-bottom: 1px solid var(--surface-line); display: flex; align-items: center; gap: 8px; flex-wrap: wrap; background: var(--surface-subtle); }
  .title-group { display: flex; flex-direction: column; gap: 2px; }
  .section-title { margin: 0; font-size: 13.5px; font-weight: 600; color: var(--text-strong); font-family: var(--font-display); }
  .table-meta { font-size: 11px; color: var(--muted); }
  .server-badge { color: var(--accent-text); font-weight: 500; }
  .truncate-badge { color: var(--warm); font-weight: 500; }
  .toolbar { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  .search-input { border: 1px solid var(--line); background: var(--surface-subtle); color: var(--text-strong); border-radius: 999px; padding: 4px 12px; font-size: 11.5px; min-width: 180px; }
  .search-input::placeholder { color: var(--muted); }
  .select-chip { border: 1px solid var(--line); background: var(--pill-active-bg); color: var(--text-strong); border-radius: 999px; padding: 3px 10px; font-size: 11px; max-width: 210px; }
  .date-chip { border: 1px solid color-mix(in srgb, var(--accent) 34%, transparent); background: color-mix(in srgb, var(--accent) 12%, transparent); color: var(--accent-text); border-radius: 999px; padding: 2px 10px; font-size: 11px; font-family: var(--code-font); cursor: pointer; }
  .toggle-sub { display: inline-flex; align-items: center; gap: 5px; font-size: 11px; color: var(--muted); cursor: pointer; }
  .clear-btn { border: 1px solid var(--line); background: transparent; color: var(--muted); border-radius: 999px; padding: 1px 8px; cursor: pointer; font-size: 12px; }
  .loading-dot { color: var(--accent-text); font-size: 12px; }
  .filter-group { display: inline-flex; border: 1px solid var(--surface-line); border-radius: 999px; padding: 2px; background: var(--surface-subtle); flex-wrap: wrap; }
  .filter-btn { border: 1px solid transparent; background: transparent; color: var(--muted); font-size: 11px; font-weight: 500; padding: 2px 9px; border-radius: 999px; cursor: pointer; }
  .filter-btn.active { background: var(--pill-active-bg); border-color: var(--pill-active-border); color: var(--text-strong); font-weight: 600; }
  .table-scroll-area { overflow-x: auto; }
  .data-table { width: 100%; border-collapse: collapse; text-align: left; }
  th { padding: 9px 12px; font-size: 11px; font-weight: 600; color: var(--muted); border-bottom: 1px solid var(--surface-line); background: var(--surface-subtle); white-space: nowrap; }
  .sort-btn { border: none; background: transparent; color: inherit; font: inherit; padding: 0; cursor: pointer; }
  td { padding: 10px 12px; border-bottom: 1px solid var(--surface-line); vertical-align: middle; }
  tbody tr.data-row { cursor: pointer; transition: background-color 120ms; }
  tbody tr.data-row:hover, tbody tr.data-row.expanded { background: var(--surface-subtle); }
  .detail-row td { background: var(--surface-subtle); padding: 10px 16px 12px; }
  .detail-panel { display: grid; grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr); gap: 12px 20px; align-items: start; }
  .detail-col { display: flex; flex-direction: column; gap: 7px; min-width: 0; }
  .detail-bar { display: flex; height: 6px; border-radius: 999px; overflow: hidden; background: var(--track-bg); gap: 1.5px; }
  .seg-cache { background: var(--accent-cache); }
  .seg-input { background: var(--accent); }
  .seg-output { background: var(--accent-emerald); }
  .seg-reasoning { background: var(--accent-indigo); }
  .detail-metrics, .detail-extra-row { display: flex; flex-wrap: wrap; gap: 6px 14px; font-size: 11px; color: var(--muted); font-family: var(--code-font); }
  .detail-metrics strong, .detail-extra-row strong, .detail-extra-row code { color: var(--text-strong); }
  .detail-id-row, .detail-models-row { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; font-size: 11px; }
  .detail-k { color: var(--muted); font-size: 10.5px; font-weight: 500; }
  .detail-id { font-family: var(--code-font); font-size: 10.5px; color: var(--text-strong); word-break: break-all; }
  .detail-chips { display: flex; flex-wrap: wrap; gap: 4px; }
  .copy-btn { border: 1px solid var(--line); background: var(--pill-active-bg); color: var(--text-strong); border-radius: 999px; padding: 1px 8px; font-size: 10px; font-family: var(--code-font); cursor: pointer; }
  .copy-btn:hover { border-color: var(--accent); }
  .ws-path { color: var(--accent-text); }
  .num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .col-session { min-width: 240px; width: 34%; }
  .col-mode { width: 18%; }
  .col-num { width: 8%; }
  .col-hit { width: 7%; }
  .col-total { width: 11%; }
  .col-delta { width: 9%; }
  .col-pulse { width: 8%; }
  .session-info { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
  .session-title-line { display: flex; align-items: center; gap: 6px; min-width: 0; }
  .session-name { font-size: 12.5px; font-weight: 500; color: var(--text-strong); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 340px; }
  .session-details { display: flex; align-items: center; flex-wrap: wrap; gap: 5px; font-size: 10.5px; font-family: var(--code-font); color: var(--muted); }
  .ws-chip, .model-chip, .sub-chip { padding: 1px 6px; border-radius: 999px; font-size: 9.5px; border: 1px solid var(--surface-line); background: var(--surface-subtle); }
  .ws-chip { color: var(--accent-text); border-color: color-mix(in srgb, var(--accent) 26%, transparent); }
  .sub-chip { color: var(--accent-indigo); border-color: color-mix(in srgb, var(--accent-indigo) 30%, transparent); flex-shrink: 0; }
  .tags { display: flex; flex-wrap: wrap; gap: 4px; }
  .tag { display: inline-flex; align-items: center; padding: 2px 7px; border-radius: 999px; font-size: 10px; font-weight: 500; }
  .status-archived { background: var(--surface-subtle); color: var(--muted); border: 1px dashed var(--line-strong); }
  .mode-reported { background: color-mix(in srgb, var(--accent-emerald) 14%, transparent); color: var(--text-strong); border: 1px solid color-mix(in srgb, var(--accent-emerald) 32%, transparent); }
  .mode-estimated { background: color-mix(in srgb, var(--warm) 14%, transparent); color: var(--warm); border: 1px solid color-mix(in srgb, var(--warm) 32%, transparent); }
  .source-rpc-artifact, .source-filesystem { background: var(--surface-subtle); color: var(--muted); border: 1px solid var(--surface-line); }
  .value-large { font-size: 12px; font-weight: 600; font-family: var(--font-display); color: var(--text-strong); }
  .value-mono { font-size: 11.5px; font-family: var(--code-font); color: var(--text-strong); font-weight: 600; }
  .value-hit { font-size: 11px; font-family: var(--code-font); color: var(--emerald-text); }
  .delta-positive { color: var(--accent-text); font-weight: 600; background: color-mix(in srgb, var(--accent) 12%, transparent); padding: 2px 6px; border-radius: 999px; font-family: var(--code-font); font-size: 10.5px; }
  .delta-neutral { color: var(--muted); font-family: var(--code-font); font-size: 10.5px; }
  .spark-container { width: 68px; height: 22px; }
  .empty-state { padding: 40px 24px; text-align: center; font-size: 13px; color: var(--muted); }
  .pagination-bar { display: flex; justify-content: space-between; align-items: center; padding: 10px 16px; border-top: 1px solid var(--surface-line); background: var(--surface-subtle); font-size: 11px; color: var(--muted); }
  .page-actions { display: flex; gap: 6px; }
  .page-btn { border: 1px solid var(--line); background: var(--pill-active-bg); color: var(--text-strong); border-radius: 999px; padding: 3px 12px; font-size: 11px; cursor: pointer; }
  .page-btn:disabled { opacity: 0.45; cursor: not-allowed; }
  @media (max-width: 820px) {
    .detail-panel { grid-template-columns: 1fr; }
  }
</style>
