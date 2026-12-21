<script lang="ts">
  import type { DashboardSession } from '../../types';
  import { formatNumber, formatDate, formatSource } from '../lib/formatters';
  import { i18n, locale } from '../lib/i18n';
  import SparkBars from './SparkBars.svelte';

  export let sessions: DashboardSession[];
  export let totalSessionCount: number | undefined = undefined;

  type FilterMode = 'all' | 'active' | 'archived' | 'reported' | 'estimated';
  type SortKey = 'recent' | 'total' | 'messages' | 'delta';

  const PAGE_SIZE = 20;
  let searchQuery = '';
  let filterMode: FilterMode = 'all';
  let sortKey: SortKey = 'recent';
  let sortDesc = true;
  let page = 1;

  $: isTruncated = totalSessionCount !== undefined && totalSessionCount > sessions.length;

  $: filteredSessions = (() => {
    const q = searchQuery.trim().toLowerCase();
    const list = sessions.filter((s) => {
      if (filterMode === 'active' && s.status !== 'active') return false;
      if (filterMode === 'archived' && s.status !== 'archived') return false;
      if (filterMode === 'reported' && s.mode !== 'reported') return false;
      if (filterMode === 'estimated' && s.mode !== 'estimated') return false;
      if (q) {
        return s.label.toLowerCase().includes(q) || s.sessionId.toLowerCase().includes(q);
      }
      return true;
    });

    const sorted = [...list].sort((a, b) => {
      let diff = 0;
      if (sortKey === 'total') diff = a.latest.totalTokens - b.latest.totalTokens;
      else if (sortKey === 'messages') diff = a.messageCount - b.messageCount;
      else if (sortKey === 'delta') diff = a.latestDelta.totalTokens - b.latestDelta.totalTokens;
      else diff = a.lastModifiedMs - b.lastModifiedMs;
      return sortDesc ? -diff : diff;
    });
    return sorted;
  })();

  $: totalPages = Math.max(1, Math.ceil(filteredSessions.length / PAGE_SIZE));
  $: if (page > totalPages) page = totalPages;
  $: pagedSessions = filteredSessions.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  function setFilter(next: FilterMode) {
    filterMode = next;
    page = 1;
  }

  function toggleSort(key: SortKey) {
    if (sortKey === key) {
      sortDesc = !sortDesc;
    } else {
      sortKey = key;
      sortDesc = true;
    }
    page = 1;
  }
</script>

<article class="analytical-table-container">
  <div class="table-header">
    <div class="title-group">
      <h2 class="section-title">{$i18n.sessionDeckTitle}</h2>
      <div class="table-meta">
        {#if isTruncated && totalSessionCount !== undefined}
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
        placeholder={$i18n.searchSessionsPlaceholder}
        bind:value={searchQuery}
        on:input={() => page = 1}
      />
      <div class="filter-group" role="group">
        <button class="filter-btn" class:active={filterMode === 'all'} type="button" on:click={() => setFilter('all')}>{$i18n.filterAll}</button>
        <button class="filter-btn" class:active={filterMode === 'active'} type="button" on:click={() => setFilter('active')}>{$i18n.filterActive}</button>
        <button class="filter-btn" class:active={filterMode === 'archived'} type="button" on:click={() => setFilter('archived')}>{$i18n.filterArchived}</button>
        <button class="filter-btn" class:active={filterMode === 'reported'} type="button" on:click={() => setFilter('reported')}>{$i18n.filterReported}</button>
        <button class="filter-btn" class:active={filterMode === 'estimated'} type="button" on:click={() => setFilter('estimated')}>{$i18n.filterEstimated}</button>
      </div>
    </div>
  </div>

  <div class="table-scroll-area">
    <table class="data-table">
      <thead>
        <tr>
          <th class="col-session">
            <button class="sort-btn" type="button" on:click={() => toggleSort('recent')}>
              {$i18n.colSession}{sortKey === 'recent' ? (sortDesc ? ' ↓' : ' ↑') : ''}
            </button>
          </th>
          <th class="col-mode">{$i18n.colMode}</th>
          <th class="col-messages num">
            <button class="sort-btn" type="button" on:click={() => toggleSort('messages')}>
              {$i18n.colMessages}{sortKey === 'messages' ? (sortDesc ? ' ↓' : ' ↑') : ''}
            </button>
          </th>
          <th class="col-total num">
            <button class="sort-btn" type="button" on:click={() => toggleSort('total')}>
              {$i18n.colTotal}{sortKey === 'total' ? (sortDesc ? ' ↓' : ' ↑') : ''}
            </button>
          </th>
          <th class="col-delta num">
            <button class="sort-btn" type="button" on:click={() => toggleSort('delta')}>
              {$i18n.colDelta}{sortKey === 'delta' ? (sortDesc ? ' ↓' : ' ↑') : ''}
            </button>
          </th>
          <th class="col-pulse">{$i18n.colPulse}</th>
        </tr>
      </thead>
      <tbody>
        {#if pagedSessions.length > 0}
          {#each pagedSessions as session (session.sessionId)}
            <tr class="data-row">
              <td class="col-session">
                <div class="session-info">
                  <div class="session-name" title="{session.label} ({session.sessionId})">{session.label}</div>
                  <div class="session-details">
                    <span>{formatDate(session.lastModifiedMs, $locale)}</span>
                    {#if session.status === 'archived'}
                      <span class="dot-separator">•</span>
                      <span>{$i18n.lastActivePrefix} {formatDate(session.lastSeenAt, $locale)}</span>
                    {/if}
                  </div>
                </div>
              </td>
              <td class="col-mode">
                <div class="tags">
                  <span class:tag={true} class:status-archived={session.status === 'archived'}>
                    {session.status === 'active' ? $i18n.statusActive : $i18n.statusArchived}
                  </span>
                  <span class="tag mode-{session.mode}">{session.mode === 'reported' ? $i18n.modeReported : $i18n.modeEstimated}</span>
                  <span class="tag source-{session.source}">{formatSource(session.source, $locale)}</span>
                </div>
              </td>
              <td class="col-messages num">
                <span class="value-large">{formatNumber(session.messageCount)}</span>
              </td>
              <td class="col-total num">
                <span class="value-large">{formatNumber(session.latest.totalTokens)}</span>
              </td>
              <td class="col-delta num">
                {#if session.latestDelta.totalTokens > 0}
                  <span class="delta-positive">+{formatNumber(session.latestDelta.totalTokens)}</span>
                {:else}
                  <span class="delta-neutral">0</span>
                {/if}
              </td>
              <td class="col-pulse">
                <div class="spark-container">
                  <SparkBars series={session.recentTotals} />
                </div>
              </td>
            </tr>
          {/each}
        {:else}
          <tr>
            <td colspan="6" class="empty-state">
              <div class="empty-message">{sessions.length === 0 ? $i18n.emptySessions : $i18n.noMatchingSessions}</div>
            </td>
          </tr>
        {/if}
      </tbody>
    </table>
  </div>

  {#if filteredSessions.length > PAGE_SIZE}
    <div class="pagination-bar">
      <span class="page-info">{$i18n.pageSummary(page, totalPages, filteredSessions.length)}</span>
      <div class="page-actions">
        <button class="page-btn" type="button" disabled={page <= 1} on:click={() => page -= 1}>{$i18n.prevPage}</button>
        <button class="page-btn" type="button" disabled={page >= totalPages} on:click={() => page += 1}>{$i18n.nextPage}</button>
      </div>
    </div>
  {/if}
</article>

<style>
  .analytical-table-container {
    background: var(--surface-glass, var(--deck-bg));
    border: 1px solid var(--line);
    border-radius: var(--radius);
    display: flex;
    flex-direction: column;
    overflow: hidden;
    background: var(--surface-glass);
    backdrop-filter: var(--glass-blur);
    -webkit-backdrop-filter: var(--glass-blur);
    box-shadow: var(--shadow-elevated);
    position: relative;
  }
  .analytical-table-container::before {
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
  .table-header {
    padding: 14px 18px;
    border-bottom: 1px solid var(--surface-line);
    display: flex;
    justify-content: space-between;
    align-items: center;
    flex-wrap: wrap;
    gap: 10px;
  }
  .title-group {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .section-title {
    margin: 0;
    font-size: 13.5px;
    font-weight: 600;
    color: var(--text-strong);
    font-family: var(--font-display);
    letter-spacing: -0.01em;
  }
  .table-meta {
    font-size: 11px;
    color: var(--muted);
  }
  .truncate-badge {
    color: var(--warm);
    font-weight: 500;
  }
  .toolbar {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }
  .search-input {
    border: 1px solid var(--line);
    background: var(--surface-subtle);
    color: var(--text-strong);
    border-radius: 999px;
    padding: 4px 12px;
    font-size: 11.5px;
    min-width: 190px;
  }
  .search-input::placeholder {
    color: var(--muted);
  }
  .filter-group {
    display: inline-flex;
    border: 1px solid var(--surface-line);
    border-radius: 999px;
    padding: 2px;
    background: var(--surface-subtle);
    flex-wrap: wrap;
  }
  .filter-btn {
    border: 1px solid transparent;
    background: transparent;
    color: var(--muted);
    font-size: 11px;
    font-weight: 500;
    padding: 2px 9px;
    border-radius: 999px;
    cursor: pointer;
    transition: background 140ms, color 140ms, border-color 140ms;
  }
  .filter-btn:hover {
    color: var(--text-strong);
  }
  .filter-btn.active {
    background: var(--pill-active-bg);
    border-color: var(--pill-active-border);
    color: var(--text-strong);
    font-weight: 600;
  }
  .table-scroll-area {
    overflow-x: auto;
  }
  .data-table {
    width: 100%;
    border-collapse: collapse;
    text-align: left;
  }
  th {
    padding: 9px 16px;
    font-size: 11px;
    font-weight: 600;
    color: var(--muted);
    border-bottom: 1px solid var(--surface-line);
    background: var(--surface-subtle);
    white-space: nowrap;
    text-align: left;
  }
  .sort-btn {
    border: none;
    background: transparent;
    color: inherit;
    font: inherit;
    padding: 0;
    cursor: pointer;
  }
  .sort-btn:hover {
    color: var(--text-strong);
  }
  td {
    padding: 11px 16px;
    border-bottom: 1px solid var(--surface-line);
    vertical-align: middle;
  }
  tbody tr {
    transition: background-color 120ms;
  }
  tbody tr:hover {
    background: var(--surface-subtle);
  }
  tbody tr:last-child td {
    border-bottom: none;
  }
  .num {
    text-align: right;
    font-variant-numeric: tabular-nums;
  }

  .col-session { width: 38%; }
  .col-mode { width: 20%; }
  .col-messages { width: 9%; }
  .col-total { width: 13%; }
  .col-delta { width: 11%; }
  .col-pulse { width: 9%; }

  .session-info {
    display: flex;
    flex-direction: column;
    gap: 3px;
    min-width: 0;
  }
  .session-name {
    font-size: 12.5px;
    font-weight: 500;
    color: var(--text-strong);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    max-width: 420px;
  }
  .session-details {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 10.5px;
    font-family: var(--code-font);
    color: var(--muted);
  }
  .dot-separator {
    opacity: 0.45;
  }

  .tags {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }
  .tag {
    display: inline-flex;
    align-items: center;
    padding: 2px 7px;
    border-radius: 999px;
    font-size: 10.5px;
    font-weight: 500;
  }
  .status-archived {
    background: var(--surface-subtle);
    color: var(--muted);
    border: 1px dashed var(--line-strong);
  }
  .mode-reported {
    background: color-mix(in srgb, var(--accent-emerald) 14%, transparent);
    color: var(--text-strong);
    border: 1px solid color-mix(in srgb, var(--accent-emerald) 32%, transparent);
  }
  .mode-estimated {
    background: color-mix(in srgb, var(--warm) 14%, transparent);
    color: var(--warm);
    border: 1px solid color-mix(in srgb, var(--warm) 32%, transparent);
  }
  .source-rpc-artifact,
  .source-filesystem {
    background: var(--surface-subtle);
    color: var(--muted);
    border: 1px solid var(--surface-line);
  }

  .value-large {
    font-size: 12.5px;
    font-weight: 600;
    font-family: var(--font-display);
    font-variant-numeric: tabular-nums;
    color: var(--text-strong);
  }
  .delta-positive {
    color: var(--accent-text);
    font-weight: 600;
    background: color-mix(in srgb, var(--accent) 12%, transparent);
    padding: 2px 7px;
    border-radius: 999px;
    font-family: var(--code-font);
    font-size: 11px;
  }
  .delta-neutral {
    color: var(--muted);
    font-family: var(--code-font);
    font-size: 11px;
  }

  .spark-container {
    width: 76px;
    height: 24px;
  }

  .empty-state {
    padding: 48px 24px;
    text-align: center;
  }
  .empty-message {
    font-size: 13px;
    font-weight: 500;
    color: var(--muted);
  }
  .pagination-bar {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 10px 18px;
    border-top: 1px solid var(--surface-line);
    background: var(--surface-subtle);
    font-size: 11px;
    color: var(--muted);
  }
  .page-actions {
    display: flex;
    gap: 6px;
  }
  .page-btn {
    border: 1px solid var(--line);
    background: var(--pill-active-bg);
    color: var(--text-strong);
    border-radius: 999px;
    padding: 3px 12px;
    font-size: 11px;
    cursor: pointer;
  }
  .page-btn:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
</style>
