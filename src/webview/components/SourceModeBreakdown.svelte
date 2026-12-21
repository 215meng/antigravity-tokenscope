<script lang="ts">
  import type { RpcCoverageBreakdown } from '../../types';
  import { formatNumber } from '../lib/formatters';
  import { i18n } from '../lib/i18n';

  export let coverage: RpcCoverageBreakdown;
  export let exportedInLastRun: number;

  $: stableSessions = Math.max(coverage.trackedSessions - coverage.changedSessions, 0);
  $: activeShare = coverage.trackedSessions > 0 ? (coverage.changedSessions / coverage.trackedSessions) * 100 : 0;
  $: exportedShare = coverage.trackedSessions > 0 ? (coverage.exportedSessions / coverage.trackedSessions) * 100 : 0;
</script>

<article class="analytical-card">
  <div class="card-header">
    <h2 class="section-title">{$i18n.coverageTitle}</h2>
    <div class="card-meta">{$i18n.coverageSubtitle}</div>
  </div>

  <div class="card-body">
    <div class="breakdown-section">
      <h3 class="subsection-title">{$i18n.trackingScope}</h3>
      <div class="breakdown-list">
        <div class="breakdown-item">
          <div class="item-info">
            <span class="item-name tag tag-neutral">{$i18n.trackedSessions}</span>
            <span class="item-stats">{formatNumber(coverage.trackedSessions)}</span>
          </div>
          <div class="bar-container">
            <div class="bar bar-neutral" style="width: 100%"></div>
          </div>
        </div>
        <div class="breakdown-item">
          <div class="item-info">
            <span class="item-name tag tag-active">{$i18n.changedSessions}</span>
            <span class="item-stats">{formatNumber(coverage.changedSessions)}</span>
          </div>
          <div class="bar-container">
            <div class="bar bar-active" style="width: {activeShare}%"></div>
          </div>
        </div>
      </div>
    </div>

    <div class="divider"></div>

    <div class="breakdown-section">
      <h3 class="subsection-title">{$i18n.exportHealth}</h3>
      <div class="breakdown-list">
        <div class="breakdown-item">
          <div class="item-info">
            <span class="item-name tag tag-exported">{$i18n.exportedCoverage}</span>
            <span class="item-stats">{formatNumber(coverage.exportedSessions)}</span>
          </div>
          <div class="bar-container">
            <div class="bar bar-exported" style="width: {exportedShare}%"></div>
          </div>
        </div>
        <div class="breakdown-item compact-note">
          <div class="note-row">
            <span>{$i18n.lastExportWrite}</span>
            <strong>{formatNumber(exportedInLastRun)}</strong>
          </div>
          <div class="note-row">
            <span>{$i18n.archivedStable}</span>
            <strong>{formatNumber(stableSessions)}</strong>
          </div>
        </div>
      </div>
    </div>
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
    gap: 14px;
  }
  .breakdown-section {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .subsection-title {
    margin: 0;
    font-size: 11px;
    font-weight: 600;
    color: var(--muted);
  }
  .breakdown-list {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .breakdown-item {
    display: flex;
    flex-direction: column;
    gap: 5px;
  }
  .item-info {
    display: flex;
    justify-content: space-between;
    align-items: center;
  }
  .item-stats {
    font-size: 11.5px;
    font-weight: 600;
    font-family: var(--font-display);
    font-variant-numeric: tabular-nums;
    color: var(--text-strong);
  }
  .bar-container {
    height: 5px;
    background: var(--track-bg);
    border-radius: 999px;
    overflow: hidden;
  }
  .bar {
    height: 100%;
    border-radius: 999px;
    transition: width 0.5s var(--ease-spring);
  }
  .divider {
    height: 1px;
    background: var(--surface-line);
  }

  .tag {
    display: inline-flex;
    align-items: center;
    padding: 2px 8px;
    border-radius: 999px;
    font-size: 10.5px;
    font-weight: 500;
  }
  .tag-neutral {
    background: var(--surface-subtle);
    color: var(--text);
    border: 1px solid var(--surface-line);
  }
  .tag-active {
    background: color-mix(in srgb, var(--accent-emerald) 14%, transparent);
    color: var(--text-strong);
    border: 1px solid color-mix(in srgb, var(--accent-emerald) 30%, transparent);
  }
  .tag-exported {
    background: color-mix(in srgb, var(--accent) 14%, transparent);
    color: var(--accent-text);
    border: 1px solid color-mix(in srgb, var(--accent) 30%, transparent);
  }
  .bar-neutral {
    background: var(--bar-neutral);
  }
  .bar-active {
    background: var(--accent-emerald);
  }
  .bar-exported {
    background: var(--accent);
  }
  .compact-note {
    gap: 6px;
    padding-top: 2px;
  }
  .note-row {
    display: flex;
    justify-content: space-between;
    align-items: center;
    color: var(--muted);
    font-size: 11px;
  }
  .note-row strong {
    color: var(--text-strong);
    font-size: 12px;
    font-weight: 600;
    font-family: var(--font-display);
    font-variant-numeric: tabular-nums;
  }
</style>
