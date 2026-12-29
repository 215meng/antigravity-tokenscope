<script lang="ts">
  import { onDestroy, onMount } from 'svelte';
  import type { DashboardSession } from '../../../types';
  import { formatModelDisplayName } from '../../../modelAliases';
  import { computeInputCacheHitRate } from '../../lib/deriveDashboardInsights';
  import { formatCompact, formatCurrency, formatRelative } from '../../lib/formatters';
  import { i18n, locale } from '../../lib/i18n';
  import { preferences } from '../../lib/preferencesStore';

  export let sessions: DashboardSession[];
  export let onOpenSession: (sessionId: string) => void;

  const MAX_COLLAPSED = 5;
  const MAX_EXPANDED = 30;
  let expanded = false;
  let expandedSessionId: string | null = null;
  let nowMs = Date.now();
  let clockTimer: ReturnType<typeof setInterval> | null = null;

  onMount(() => {
    clockTimer = setInterval(() => { nowMs = Date.now(); }, 15_000);
  });
  onDestroy(() => {
    if (clockTimer !== null) clearInterval(clockTimer);
  });

  $: activeSessions = sessions.filter(s => s.status === 'active');
  $: archivedSessions = sessions.filter(s => s.status === 'archived');
  $: visibleActive = expanded ? activeSessions.slice(0, MAX_EXPANDED) : activeSessions.slice(0, MAX_COLLAPSED);
  $: visibleArchived = expanded ? archivedSessions.slice(0, 10) : [];
  $: hiddenActiveCount = Math.max(0, activeSessions.length - MAX_COLLAPSED);
  $: maxSessionTokens = Math.max(...sessions.map(s => s.latest.totalTokens), 1);

  function toggle() {
    expanded = !expanded;
  }

  function toggleDetail(sessionId: string) {
    expandedSessionId = expandedSessionId === sessionId ? null : sessionId;
  }

  function getSessionHitRate(session: DashboardSession): number | null {
    const computed = computeInputCacheHitRate(session.latest.inputTokens, session.latest.cacheReadTokens);
    if (computed !== null) {
      return computed;
    }
    return typeof session.cacheHitRate === 'number' && Number.isFinite(session.cacheHitRate)
      ? session.cacheHitRate
      : null;
  }

  function getPrimaryModelLabel(session: DashboardSession): string {
    const raw = session.primaryModel || session.models?.[0];
    return raw ? formatModelDisplayName(raw) : '—';
  }
</script>

<section class="session-list">
  <div class="section-header">
    <h3 class="section-label">{$i18n.recentActiveSessions}</h3>
    <span class="session-count">{activeSessions.length} {$i18n.activeCountSuffix}</span>
  </div>

  {#if visibleActive.length > 0}
    <div class="sessions">
      {#each visibleActive as session (session.sessionId)}
        {@const isDetailOpen = expandedSessionId === session.sessionId}
        {@const hitRate = isDetailOpen ? getSessionHitRate(session) : null}
        <div class="session-entry" class:expanded={isDetailOpen}>
          <button
            type="button"
            class="session-item"
            aria-expanded={isDetailOpen}
            on:click={() => toggleDetail(session.sessionId)}
            title="{session.label} ({session.sessionId})"
          >
            <div class="session-row">
              <span class="session-caret" aria-hidden="true">{isDetailOpen ? '▾' : '▸'}</span>
              <span class="session-name">{session.label}</span>
              <span class="session-tokens">{formatCompact(session.latest.totalTokens)}</span>
            </div>
            <div class="session-meta">
              <span>{formatRelative(session.lastModifiedMs, nowMs, $locale)}</span>
              <span>•</span>
              <span>{session.messageCount} {$i18n.msgShort}</span>
              {#if typeof session.costUsd === 'number' && session.costUsd > 0}
                <span class="session-cost">{formatCurrency(session.costUsd, $preferences)}</span>
              {/if}
              {#if session.latestDelta.totalTokens > 0}
                <span class="delta">+{formatCompact(session.latestDelta.totalTokens)}</span>
              {/if}
            </div>
            <div class="session-bar-track">
              <div
                class="session-bar-fill"
                class:estimated={session.mode === 'estimated'}
                style="width: {sessions.length > 0 ? (session.latest.totalTokens / maxSessionTokens) * 100 : 0}%"
              ></div>
            </div>
          </button>

          {#if isDetailOpen}
            <div class="session-detail-card">
              <div class="detail-dims">
                <div class="dim-cell">
                  <span class="dim-label">{$i18n.inputShort}</span>
                  <span class="dim-val">{formatCompact(session.latest.inputTokens)}</span>
                </div>
                <div class="dim-cell">
                  <span class="dim-label">{$i18n.outputShort}</span>
                  <span class="dim-val">{formatCompact(session.latest.outputTokens)}</span>
                </div>
                <div class="dim-cell">
                  <span class="dim-label">{$i18n.cacheReadDesc}</span>
                  <span class="dim-val">{formatCompact(session.latest.cacheReadTokens)}</span>
                </div>
                <div class="dim-cell">
                  <span class="dim-label">{$i18n.cacheWriteDesc}</span>
                  <span class="dim-val">{formatCompact(session.latest.cacheWriteTokens)}</span>
                </div>
                <div class="dim-cell">
                  <span class="dim-label">{$i18n.reasoningShort}</span>
                  <span class="dim-val">{formatCompact(session.latest.reasoningTokens)}</span>
                </div>
              </div>

              <div class="detail-facts">
                <div class="fact-row">
                  <span class="fact-label">{$i18n.topModelLabel}</span>
                  <span class="fact-val mono" title={session.models?.join(', ') || getPrimaryModelLabel(session)}>
                    {getPrimaryModelLabel(session)}
                  </span>
                </div>
                <div class="fact-row">
                  <span class="fact-label">{$i18n.cacheHitLabel}</span>
                  <span class="fact-val mono hit-val" title={$i18n.cacheHitFormulaHint}>
                    {hitRate !== null ? `${hitRate.toFixed(1)}%` : '—'}
                  </span>
                </div>
                <div class="fact-row">
                  <span class="fact-label">{$i18n.workspaceTitle}</span>
                  <span class="fact-val mono" title={session.workspaceUri || ''}>
                    {session.workspaceName || $i18n.workspaceUnbound}
                  </span>
                </div>
              </div>

              <button
                type="button"
                class="open-dashboard-btn"
                on:click|stopPropagation={() => onOpenSession(session.sessionId)}
              >
                {$i18n.openInDashboard}
              </button>
            </div>
          {/if}
        </div>
      {/each}
    </div>

    {#if !expanded && hiddenActiveCount > 0}
      <button type="button" class="expand-btn" on:click={toggle}>
        {$i18n.expandMoreSessions(hiddenActiveCount)}
      </button>
    {:else if expanded && hiddenActiveCount > 0}
      <button type="button" class="expand-btn" on:click={toggle}>
        {$i18n.collapseSessions}
      </button>
    {/if}

    {#if expanded && archivedSessions.length > 0}
      <div class="archived-divider">
        <span>{archivedSessions.length} {$i18n.archivedCountSuffix}</span>
      </div>
      <div class="sessions">
        {#each visibleArchived as session (session.sessionId)}
          {@const isDetailOpen = expandedSessionId === session.sessionId}
          {@const hitRate = isDetailOpen ? getSessionHitRate(session) : null}
          <div class="session-entry archived-entry" class:expanded={isDetailOpen}>
            <button
              type="button"
              class="session-item archived"
              aria-expanded={isDetailOpen}
              on:click={() => toggleDetail(session.sessionId)}
              title="{session.label} ({session.sessionId})"
            >
              <div class="session-row">
                <span class="session-caret" aria-hidden="true">{isDetailOpen ? '▾' : '▸'}</span>
                <span class="session-name">{session.label}</span>
                <span class="session-tokens">{formatCompact(session.latest.totalTokens)}</span>
              </div>
              <div class="session-meta">
                <span>{formatRelative(session.lastModifiedMs, nowMs, $locale)}</span>
                {#if typeof session.costUsd === 'number' && session.costUsd > 0}
                  <span class="session-cost">{formatCurrency(session.costUsd, $preferences)}</span>
                {/if}
              </div>
            </button>

            {#if isDetailOpen}
              <div class="session-detail-card">
                <div class="detail-dims">
                  <div class="dim-cell">
                    <span class="dim-label">{$i18n.inputShort}</span>
                    <span class="dim-val">{formatCompact(session.latest.inputTokens)}</span>
                  </div>
                  <div class="dim-cell">
                    <span class="dim-label">{$i18n.outputShort}</span>
                    <span class="dim-val">{formatCompact(session.latest.outputTokens)}</span>
                  </div>
                  <div class="dim-cell">
                    <span class="dim-label">{$i18n.cacheReadDesc}</span>
                    <span class="dim-val">{formatCompact(session.latest.cacheReadTokens)}</span>
                  </div>
                  <div class="dim-cell">
                    <span class="dim-label">{$i18n.cacheWriteDesc}</span>
                    <span class="dim-val">{formatCompact(session.latest.cacheWriteTokens)}</span>
                  </div>
                  <div class="dim-cell">
                    <span class="dim-label">{$i18n.reasoningShort}</span>
                    <span class="dim-val">{formatCompact(session.latest.reasoningTokens)}</span>
                  </div>
                </div>

                <div class="detail-facts">
                  <div class="fact-row">
                    <span class="fact-label">{$i18n.topModelLabel}</span>
                    <span class="fact-val mono">{getPrimaryModelLabel(session)}</span>
                  </div>
                  <div class="fact-row">
                    <span class="fact-label">{$i18n.cacheHitLabel}</span>
                    <span class="fact-val mono hit-val" title={$i18n.cacheHitFormulaHint}>
                      {hitRate !== null ? `${hitRate.toFixed(1)}%` : '—'}
                    </span>
                  </div>
                  <div class="fact-row">
                    <span class="fact-label">{$i18n.workspaceTitle}</span>
                    <span class="fact-val mono">{session.workspaceName || $i18n.workspaceUnbound}</span>
                  </div>
                </div>

                <button
                  type="button"
                  class="open-dashboard-btn"
                  on:click|stopPropagation={() => onOpenSession(session.sessionId)}
                >
                  {$i18n.openInDashboard}
                </button>
              </div>
            {/if}
          </div>
        {/each}
      </div>
    {/if}
  {:else}
    <div class="empty">{$i18n.emptySidebarSessions}</div>
  {/if}
</section>

<style>
  .session-list {
    display: flex;
    flex-direction: column;
    gap: 7px;
    padding: 10px 11px;
    background: var(--surface-glass);
    backdrop-filter: var(--glass-blur);
    -webkit-backdrop-filter: var(--glass-blur);
    border: 1px solid var(--line);
    border-radius: var(--radius);
    box-shadow: var(--shadow-elevated);
  }
  .section-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
  }
  .section-label {
    margin: 0;
    font-size: 11px;
    font-weight: 600;
    color: var(--text-strong);
  }
  .session-count {
    font-size: 10px;
    color: var(--muted);
    font-variant-numeric: tabular-nums;
  }
  .sessions {
    display: flex;
    flex-direction: column;
    gap: 3px;
  }
  .session-entry {
    border-radius: var(--radius-sm);
    border: 1px solid transparent;
    transition: border-color 140ms, background 140ms;
  }
  .session-entry.expanded {
    border-color: var(--line);
    background: var(--surface-subtle);
  }
  .session-item {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: var(--spacing-sm);
    background: var(--surface-subtle, rgba(255, 255, 255, 0.02));
    border: 1px solid transparent;
    border-radius: var(--radius-sm);
    cursor: pointer;
    text-align: left;
    color: inherit;
    width: 100%;
    transition: background 120ms, border-color 120ms;
  }
  .session-entry.expanded .session-item {
    background: transparent;
  }
  .session-item:hover {
    background: var(--track-bg, rgba(255, 255, 255, 0.06));
    border-color: var(--line);
  }
  .session-entry.expanded .session-item:hover {
    border-color: transparent;
  }
  .session-item.archived {
    opacity: 0.6;
  }
  .session-row {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: var(--spacing-xs);
  }
  .session-caret {
    font-size: 9px;
    color: var(--muted);
    width: 9px;
    flex-shrink: 0;
  }
  .session-name {
    font-size: 11px;
    font-weight: 500;
    color: var(--text);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    flex: 1;
    min-width: 0;
  }
  .session-tokens {
    font-size: 11px;
    font-family: var(--code-font);
    color: var(--text);
    font-variant-numeric: tabular-nums;
    flex-shrink: 0;
  }
  .session-meta {
    display: flex;
    flex-wrap: wrap;
    gap: var(--spacing-xs);
    font-size: 10px;
    color: var(--muted);
    align-items: baseline;
    padding-left: 13px;
  }
  .session-cost {
    font-family: var(--code-font);
    color: var(--text-strong);
    font-weight: 500;
    font-variant-numeric: tabular-nums;
    margin-left: auto;
  }
  .delta {
    color: var(--accent-strong);
    font-family: var(--code-font);
    font-weight: 500;
  }
  .session-bar-track {
    height: 2px;
    background: var(--track-bg, rgba(255, 255, 255, 0.04));
    border-radius: 1px;
    overflow: hidden;
    margin-top: 2px;
  }
  .session-bar-fill {
    height: 100%;
    background: linear-gradient(90deg, var(--accent), var(--accent-strong));
    border-radius: 1px;
    transition: width 0.3s ease;
  }
  .session-bar-fill.estimated {
    background: linear-gradient(90deg, var(--warm), rgba(247, 200, 115, 0.6));
  }
  .session-detail-card {
    display: flex;
    flex-direction: column;
    gap: 7px;
    padding: 7px 8px 8px;
    border-top: 1px solid var(--surface-line);
    animation: detail-open 140ms var(--ease-spring);
  }
  .detail-dims {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 4px 8px;
  }
  .dim-cell {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 4px;
    font-size: 9.5px;
    min-width: 0;
  }
  .dim-label {
    color: var(--muted);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .dim-val {
    font-family: var(--code-font);
    font-weight: 600;
    color: var(--text-strong);
    font-variant-numeric: tabular-nums;
    flex-shrink: 0;
  }
  .detail-facts {
    display: flex;
    flex-direction: column;
    gap: 3px;
    padding-top: 4px;
    border-top: 1px dashed var(--surface-line);
  }
  .fact-row {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 8px;
    font-size: 10px;
  }
  .fact-label {
    color: var(--muted);
    flex-shrink: 0;
  }
  .fact-val {
    color: var(--text-strong);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    text-align: right;
  }
  .hit-val {
    color: var(--emerald-text);
    font-weight: 600;
  }
  .open-dashboard-btn {
    width: 100%;
    padding: 4px 8px;
    border-radius: var(--radius-sm);
    border: 1px solid color-mix(in srgb, var(--accent) 32%, var(--line));
    background: color-mix(in srgb, var(--accent) 12%, var(--surface-elevated));
    color: var(--accent-text);
    font-size: 10.5px;
    font-weight: 600;
    cursor: pointer;
    transition: background 140ms, border-color 140ms, color 140ms;
  }
  .open-dashboard-btn:hover {
    background: color-mix(in srgb, var(--accent) 20%, var(--surface-elevated));
    border-color: var(--accent);
    color: var(--text-strong);
  }
  .expand-btn {
    background: none;
    border: 1px dashed var(--line);
    border-radius: var(--radius-sm);
    color: var(--muted);
    font-size: 10px;
    padding: var(--spacing-xs) var(--spacing-sm);
    cursor: pointer;
    transition: color 120ms, border-color 120ms;
    width: 100%;
  }
  .expand-btn:hover {
    color: var(--text);
    border-color: var(--line-strong);
  }
  .archived-divider {
    display: flex;
    align-items: center;
    gap: var(--spacing-sm);
    font-size: 10px;
    color: var(--muted);
    padding: var(--spacing-xs) 0;
  }
  .archived-divider::before,
  .archived-divider::after {
    content: '';
    flex: 1;
    height: 1px;
    background: var(--line);
  }
  .empty {
    font-size: 11px;
    color: var(--muted);
    text-align: center;
    padding: var(--spacing-md) 0;
  }
  @keyframes detail-open {
    from { opacity: 0; transform: translateY(-2px); }
    to { opacity: 1; transform: translateY(0); }
  }
</style>
