<script lang="ts">
  import type { ActivityHeatmapBin, DashboardState } from '../../types';
  import { createEmptyPeriodUsage, type PeriodUsageSummary } from '../../core/usageSummary';
  import { formatNumber, formatUsd } from '../lib/formatters';
  import { i18n } from '../lib/i18n';

  export let summary: DashboardState['summary'];
  export let pricing: DashboardState['pricing'];
  export let monthlyUsage: PeriodUsageSummary = createEmptyPeriodUsage();
  export let todayUsage: PeriodUsageSummary = createEmptyPeriodUsage();
  export let heatmap: ActivityHeatmapBin[] = [];

  function buildSparkPath(bins: ActivityHeatmapBin[], width: number, height: number): { line: string; area: string } {
    if (!bins || bins.length < 2) {
      return { line: '', area: '' };
    }
    const vals = bins.map((b) => b.totalTokens || 0);
    const max = Math.max(...vals, 1);
    const step = width / Math.max(vals.length - 1, 1);
    const pts = vals.map((v, i) => ({
      x: i * step,
      y: height - 3 - (v / max) * (height - 8)
    }));
    const line = pts
      .map((p, i) => {
        if (i === 0) return `M ${p.x.toFixed(1)} ${p.y.toFixed(1)}`;
        const prev = pts[i - 1];
        const cx = (prev.x + p.x) / 2;
        return `C ${cx.toFixed(1)} ${prev.y.toFixed(1)}, ${cx.toFixed(1)} ${p.y.toFixed(1)}, ${p.x.toFixed(1)} ${p.y.toFixed(1)}`;
      })
      .join(' ');
    const area = `${line} L ${width.toFixed(1)} ${height.toFixed(1)} L 0 ${height.toFixed(1)} Z`;
    return { line, area };
  }

  $: spark7 = buildSparkPath(heatmap.slice(-14), 120, 38);
  $: spark30 = buildSparkPath(heatmap.slice(-30), 120, 38);
</script>

<section class="hero-overview">
  <div class="hero-dual-grid">
    <article class="focal-card frosted-card tech-corners focal-today">
      <div class="focal-top">
        <span class="focal-badge">{$i18n.todayFocus} <span class="badge-date">· {todayUsage.label || $i18n.todayLabel}</span></span>
        <span class="cost-chip chip-today">{todayUsage.costUsd > 0 ? formatUsd(todayUsage.costUsd) : '$0.00'}</span>
      </div>
      <div class="focal-main-row">
        <div class="focal-value-col">
          <div class="focal-value">{formatNumber(todayUsage.totalTokens)}</div>
          <div class="focal-meta">
            <span>{$i18n.inputShort} {formatNumber(todayUsage.inputTokens)}</span>
            <span class="dot">·</span>
            <span>{$i18n.outputShort} {formatNumber(todayUsage.outputTokens)}</span>
            <span class="dot">·</span>
            <span>{$i18n.cacheShort} {formatNumber(todayUsage.cacheReadTokens + todayUsage.cacheWriteTokens)}</span>
          </div>
        </div>
        {#if spark7.line}
          <svg class="mini-spark" viewBox="0 0 120 38" preserveAspectRatio="none" aria-hidden="true">
            <defs>
              <linearGradient id="ts-spark-today" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stop-color="var(--accent)" stop-opacity="0.28" />
                <stop offset="100%" stop-color="var(--accent)" stop-opacity="0" />
              </linearGradient>
            </defs>
            <path d={spark7.area} fill="url(#ts-spark-today)" />
            <path d={spark7.line} fill="none" stroke="var(--accent-strong)" stroke-width="1.6" stroke-linecap="round" />
          </svg>
        {/if}
      </div>
      <div class="micro-ruler" aria-hidden="true"></div>
    </article>

    <article class="focal-card frosted-card tech-corners focal-month">
      <div class="focal-top">
        <span class="focal-badge">{$i18n.monthlyCumulative} <span class="badge-date">· {monthlyUsage.label || ''}</span></span>
        <span class="cost-chip chip-month">{monthlyUsage.costUsd > 0 ? formatUsd(monthlyUsage.costUsd) : '$0.00'}</span>
      </div>
      <div class="focal-main-row">
        <div class="focal-value-col">
          <div class="focal-value">{formatNumber(monthlyUsage.totalTokens)}</div>
          <div class="focal-meta">
            <span>{monthlyUsage.activeDays} {$i18n.activeDaysSuffix}</span>
            {#if monthlyUsage.dailyAvgTokens > 0}
              <span class="dot">·</span>
              <span>{$i18n.dailyAvgPrefix} {formatNumber(monthlyUsage.dailyAvgTokens)}</span>
            {/if}
            <span class="dot">·</span>
            <span>{formatNumber(monthlyUsage.messageCount)} {$i18n.messagesShort}</span>
          </div>
        </div>
        {#if spark30.line}
          <svg class="mini-spark" viewBox="0 0 120 38" preserveAspectRatio="none" aria-hidden="true">
            <defs>
              <linearGradient id="ts-spark-month" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stop-color="var(--accent-indigo)" stop-opacity="0.28" />
                <stop offset="100%" stop-color="var(--accent-indigo)" stop-opacity="0" />
              </linearGradient>
            </defs>
            <path d={spark30.area} fill="url(#ts-spark-month)" />
            <path d={spark30.line} fill="none" stroke="var(--accent-indigo)" stroke-width="1.6" stroke-linecap="round" />
          </svg>
        {/if}
      </div>
      <div class="micro-ruler" aria-hidden="true"></div>
    </article>
  </div>

  <div class="metrics-strip frosted-card">
    <article class="metric-cell">
      <div class="metric-label">{$i18n.totalTokens}</div>
      <div class="metric-value">{formatNumber(summary.totalTokens)}</div>
    </article>

    <article class="metric-cell">
      <div class="metric-label">{$i18n.totalSessions}</div>
      <div class="metric-value">{formatNumber(summary.sessionCount)}</div>
      <div class="metric-context">{formatNumber(summary.activeSessionCount)} {$i18n.activeLabel} · {formatNumber(summary.archivedSessionCount)} {$i18n.archivedLabel}</div>
    </article>

    <article class="metric-cell">
      <div class="metric-label">{$i18n.totalMessages}</div>
      <div class="metric-value">{formatNumber(summary.messageCount)}</div>
    </article>

    <article class="metric-cell">
      <div class="metric-label">{$i18n.totalCost}</div>
      <div class="metric-value">{pricing.pricedModelCount > 0 ? formatUsd(pricing.totalCostUsd) : $i18n.costUnavailable}</div>
      {#if pricing.pricedModelCount === 0 && pricing.message}
        <div class="metric-context">{pricing.message}</div>
      {/if}
    </article>
  </div>
</section>

<style>
  .hero-overview {
    display: flex;
    flex-direction: column;
    gap: var(--spacing-md);
  }
  .hero-dual-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--spacing-md);
  }
  .focal-card {
    overflow: hidden;
    padding: 18px 22px 10px;
    display: flex;
    flex-direction: column;
    gap: 10px;
    transition: border-color 220ms var(--ease-spring), transform 220ms var(--ease-spring);
  }
  .focal-card::before {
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
  .focal-card:hover {
    border-color: var(--line-hover);
    transform: translateY(-1px);
  }
  .focal-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }
  .focal-badge {
    font-size: 11px;
    font-weight: 600;
    color: var(--muted);
    letter-spacing: 0.03em;
  }
  .badge-date {
    font-family: var(--code-font);
    font-weight: 400;
    opacity: 0.82;
  }
  .cost-chip {
    padding: 2px 9px;
    border-radius: 999px;
    font-size: 11px;
    font-weight: 600;
    font-family: var(--code-font);
    font-variant-numeric: tabular-nums;
    border: 1px solid var(--line);
  }
  .chip-today {
    color: var(--accent-text);
    background: color-mix(in srgb, var(--accent) 12%, transparent);
    border-color: color-mix(in srgb, var(--accent) 28%, transparent);
  }
  .chip-month {
    color: var(--text-strong);
    background: color-mix(in srgb, var(--accent-indigo) 14%, transparent);
    border-color: color-mix(in srgb, var(--accent-indigo) 30%, transparent);
  }
  .focal-main-row {
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: 16px;
  }
  .focal-value-col {
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-width: 0;
  }
  .focal-value {
    font-size: clamp(26px, 2.7vw, 36px);
    font-weight: 600;
    line-height: 1.06;
    color: var(--text-strong);
    font-family: var(--font-display);
    font-variant-numeric: tabular-nums;
    letter-spacing: -0.032em;
    overflow-wrap: anywhere;
  }
  .focal-meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    font-size: 11.5px;
    color: var(--muted);
    font-variant-numeric: tabular-nums;
  }
  .dot {
    opacity: 0.45;
  }
  .mini-spark {
    width: 120px;
    height: 38px;
    flex-shrink: 0;
    opacity: 0.9;
  }

  .metrics-strip {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    overflow: hidden;
  }
  .metric-cell {
    padding: 14px 20px;
    display: flex;
    flex-direction: column;
    gap: 4px;
    border-right: 1px solid var(--surface-line);
    min-width: 0;
  }
  .metric-cell:last-child {
    border-right: none;
  }
  .metric-label {
    color: var(--muted);
    font-size: 11px;
    font-weight: 500;
  }
  .metric-value {
    font-size: clamp(18px, 1.5vw, 22px);
    font-weight: 600;
    line-height: 1.2;
    color: var(--text-strong);
    font-variant-numeric: tabular-nums;
    font-family: var(--font-display);
    letter-spacing: -0.025em;
    overflow-wrap: anywhere;
  }
  .metric-context {
    color: var(--muted);
    font-size: 11px;
    line-height: 1.35;
  }

  @media (max-width: 1100px) {
    .metrics-strip {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .metric-cell:nth-child(2n) {
      border-right: none;
    }
    .metric-cell:nth-child(-n+2) {
      border-bottom: 1px solid var(--surface-line);
    }
  }
  @media (max-width: 720px) {
    .hero-dual-grid,
    .metrics-strip {
      grid-template-columns: 1fr;
    }
    .mini-spark {
      display: none;
    }
    .metric-cell {
      border-right: none;
      border-bottom: 1px solid var(--surface-line);
    }
    .metric-cell:last-child {
      border-bottom: none;
    }
  }
</style>
