<script lang="ts">
  import type { ActivityHeatmapBin } from '../../types';
  import { computeInputCacheHitRate } from '../lib/deriveDashboardInsights';
  import { formatCompact, formatCurrency } from '../lib/formatters';
  import { formatModelDisplayName } from '../../modelAliases';
  import { i18n } from '../lib/i18n';
  import {
    preferences,
    updatePreferences,
    type TrendMetricMode,
    type TrendRangeDays
  } from '../lib/preferencesStore';

  export let heatmap: ActivityHeatmapBin[];
  export let selectedDate: string | null = null;
  export let onSelectDate: ((date: string | null) => void) | undefined = undefined;

  let metric: TrendMetricMode = $preferences.trendMetric;
  let rangeDays: TrendRangeDays = $preferences.trendRange;
  let hoveredIdx: number | null = null;

  function selectMetric(next: TrendMetricMode) {
    metric = next;
    updatePreferences({ trendMetric: next });
  }

  function selectRange(next: TrendRangeDays) {
    rangeDays = next;
    hoveredIdx = null;
    updatePreferences({ trendRange: next });
  }

  const SVG_W = 680;
  const SVG_H = 176;
  const PAD_L = 52;
  const PAD_R = 14;
  const PAD_T = 18;
  const PAD_B = 26;
  const PLOT_W = SVG_W - PAD_L - PAD_R;
  const PLOT_H = SVG_H - PAD_T - PAD_B;

  function calcCacheHit(bin: ActivityHeatmapBin): number {
    return computeInputCacheHitRate(bin.inputTokens || 0, bin.cacheReadTokens || 0) ?? 0;
  }

  function getValue(bin: ActivityHeatmapBin, mode: TrendMetricMode): number {
    if (mode === 'cost') return bin.costUsd || 0;
    if (mode === 'cacheHit') return calcCacheHit(bin);
    return bin.totalTokens || 0;
  }

  function formatMetricValue(val: number, mode: TrendMetricMode, prefs = $preferences): string {
    if (mode === 'cost') return formatCurrency(val, prefs);
    if (mode === 'cacheHit') return `${val.toFixed(1)}%`;
    return formatCompact(val);
  }

  function shortDate(dateStr: string, showYear: boolean): string {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr;
    const [y, m, d] = dateStr.split('-').map(Number);
    return showYear ? `${String(y).slice(-2)}/${m}/${d}` : `${m}/${d}`;
  }

  function buildSmoothPath(points: Array<{ x: number; y: number }>): string {
    if (points.length === 0) return '';
    if (points.length === 1) return `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
    return points
      .map((p, i) => {
        if (i === 0) return `M ${p.x.toFixed(1)} ${p.y.toFixed(1)}`;
        const prev = points[i - 1];
        const cx = (prev.x + p.x) / 2;
        return `C ${cx.toFixed(1)} ${prev.y.toFixed(1)}, ${cx.toFixed(1)} ${p.y.toFixed(1)}, ${p.x.toFixed(1)} ${p.y.toFixed(1)}`;
      })
      .join(' ');
  }

  $: bins = heatmap.slice(-rangeDays);
  $: spansMultipleYears = bins.length >= 2 && bins[0].date.slice(0, 4) !== bins[bins.length - 1].date.slice(0, 4);
  $: values = bins.map((b) => getValue(b, metric));
  $: rawMax = Math.max(...values, 0);
  $: yMax = metric === 'cacheHit' ? 100 : (rawMax > 0 ? rawMax * 1.15 : 1);

  $: totalStat = metric === 'cacheHit'
    ? (() => {
        const sumInput = bins.reduce((a, b) => a + (b.inputTokens || 0), 0);
        const sumCache = bins.reduce((a, b) => a + (b.cacheReadTokens || 0), 0);
        return computeInputCacheHitRate(sumInput, sumCache) ?? 0;
      })()
    : values.reduce((a, b) => a + b, 0);

  $: peakStat = rawMax;
  $: activeCount = bins.filter((b) => (b.totalTokens || 0) > 0).length;
  $: avgStat = metric === 'cacheHit'
    ? totalStat
    : (activeCount > 0 ? totalStat / activeCount : 0);

  $: slotW = bins.length > 0 ? PLOT_W / bins.length : PLOT_W;

  $: chartPoints = bins.map((bin, idx) => {
    const val = values[idx] ?? 0;
    const x = bins.length === 1 ? PAD_L + PLOT_W / 2 : PAD_L + (idx * PLOT_W) / Math.max(bins.length - 1, 1);
    const ratio = Math.max(0, Math.min(1, val / yMax));
    const y = PAD_T + PLOT_H - ratio * PLOT_H;
    return { idx, bin, val, x, y };
  });

  $: linePath = buildSmoothPath(chartPoints);
  $: areaPath = chartPoints.length > 0
    ? `${linePath} L ${chartPoints[chartPoints.length - 1].x.toFixed(1)} ${(PAD_T + PLOT_H).toFixed(1)} L ${chartPoints[0].x.toFixed(1)} ${(PAD_T + PLOT_H).toFixed(1)} Z`
    : '';

  $: yTicks = [0, 0.5, 1].map((t) => ({
    y: PAD_T + PLOT_H - t * PLOT_H,
    label: formatMetricValue(yMax * t, metric, $preferences)
  }));

  $: xTickIndices = bins.length <= 7
    ? bins.map((_, i) => i)
    : Array.from(new Set([0, Math.floor((bins.length - 1) / 3), Math.floor(((bins.length - 1) * 2) / 3), bins.length - 1]));

  $: hoveredPoint = hoveredIdx !== null ? chartPoints[hoveredIdx] ?? null : null;
  $: avgLineY = avgStat > 0 && metric !== 'cacheHit'
    ? PAD_T + PLOT_H - Math.max(0, Math.min(1, avgStat / yMax)) * PLOT_H
    : null;
  $: strokeStart = metric === 'cost' ? 'var(--accent-emerald)' : metric === 'cacheHit' ? 'var(--accent-cache)' : 'var(--accent)';
  $: strokeEnd = metric === 'cost' ? 'var(--accent)' : metric === 'cacheHit' ? 'var(--accent-indigo)' : 'var(--accent-indigo)';
  $: valueColor = metric === 'cost' ? 'var(--emerald-text)' : metric === 'cacheHit' ? 'var(--cache-text)' : 'var(--accent-text)';
  $: tooltipLeftPct = hoveredPoint ? Math.min(82, Math.max(18, (hoveredPoint.x / SVG_W) * 100)) : 50;
</script>

<article class="analytical-card frosted-card">
  <div class="card-header">
    <div class="header-left">
      <h2 class="section-title">{$i18n.trendTitle}</h2>
      <span class="card-meta">{$i18n.trendSubtitle}</span>
    </div>

    <div class="controls">
      <div class="segmented" role="group" aria-label="metric">
        <button class="seg-btn" class:active={metric === 'tokens'} type="button" on:click={() => selectMetric('tokens')}>{$i18n.trendTokens}</button>
        <button class="seg-btn" class:active={metric === 'cost'} type="button" on:click={() => selectMetric('cost')}>{$i18n.trendCost}</button>
        <button class="seg-btn" class:active={metric === 'cacheHit'} type="button" on:click={() => selectMetric('cacheHit')} title={$i18n.cacheHitFormulaHint}>{$i18n.trendCacheHit}</button>
      </div>
      <div class="segmented" role="group" aria-label="window">
        <button class="seg-btn" class:active={rangeDays === 7} type="button" on:click={() => selectRange(7)}>{$i18n.range7d}</button>
        <button class="seg-btn" class:active={rangeDays === 30} type="button" on:click={() => selectRange(30)}>{$i18n.range30d}</button>
        <button class="seg-btn" class:active={rangeDays === 90} type="button" on:click={() => selectRange(90)}>{$i18n.range90d}</button>
        <button class="seg-btn" class:active={rangeDays === 180} type="button" on:click={() => selectRange(180)}>{$i18n.range180d}</button>
      </div>
    </div>
  </div>

  <div class="summary-strip">
    <div class="mini-stat" title={metric === 'cacheHit' ? $i18n.cacheHitFormulaHint : ''}>
      <span class="stat-label">{metric === 'cacheHit' ? $i18n.cacheHitLabel : $i18n.trendTotalLabel}</span>
      <span class="stat-value" style="color: {valueColor};">{formatMetricValue(totalStat, metric, $preferences)}</span>
    </div>
    <div class="mini-stat">
      <span class="stat-label">{$i18n.trendPeakLabel}</span>
      <span class="stat-value">{formatMetricValue(peakStat, metric, $preferences)}</span>
    </div>
    <div class="mini-stat">
      <span class="stat-label">{$i18n.trendAvgLabel}</span>
      <span class="stat-value">{formatMetricValue(avgStat, metric, $preferences)}</span>
    </div>
  </div>

  <div class="chart-wrap">
    {#if hoveredPoint}
      <div class="floating-tooltip" style="left: {tooltipLeftPct}%;">
        <div class="tt-date">{hoveredPoint.bin.date}</div>
        <div class="tt-val" style="color: {valueColor};">{formatMetricValue(hoveredPoint.val, metric, $preferences)}</div>
        <div class="tt-sub">
          {hoveredPoint.bin.messageCount} {$i18n.msgShort}
          {#if metric !== 'cost' && hoveredPoint.bin.costUsd > 0}
            · {formatCurrency(hoveredPoint.bin.costUsd, $preferences)}
          {/if}
        </div>
        {#if hoveredPoint.bin.topModel}
          <div class="tt-model">{formatModelDisplayName(hoveredPoint.bin.topModel)}</div>
        {/if}
      </div>
    {/if}

    <svg viewBox="0 0 {SVG_W} {SVG_H}" class="trend-svg" preserveAspectRatio="xMidYMid meet">
      <defs>
        <linearGradient id="ts-trend-line" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stop-color={strokeStart} />
          <stop offset="100%" stop-color={strokeEnd} />
        </linearGradient>
        <linearGradient id="ts-trend-fill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color={strokeStart} stop-opacity="0.22" />
          <stop offset="65%" stop-color={strokeEnd} stop-opacity="0.06" />
          <stop offset="100%" stop-color={strokeEnd} stop-opacity="0" />
        </linearGradient>
      </defs>

      {#each yTicks as tick}
        <line x1={PAD_L} x2={SVG_W - PAD_R} y1={tick.y} y2={tick.y} class="grid-line" />
        <text x={PAD_L - 8} y={tick.y + 3} class="axis-label" text-anchor="end">{tick.label}</text>
      {/each}

      {#if avgLineY !== null}
        <line x1={PAD_L} x2={SVG_W - PAD_R} y1={avgLineY} y2={avgLineY} class="avg-line" />
        <text x={SVG_W - PAD_R - 2} y={Math.max(PAD_T + 8, avgLineY - 4)} class="avg-label" text-anchor="end">{$i18n.avgLineLabel}</text>
      {/if}

      {#if areaPath}
        <path d={areaPath} fill="url(#ts-trend-fill)" />
        <path d={linePath} fill="none" stroke="url(#ts-trend-line)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" />
      {/if}

      {#if bins.length <= 31}
        {#each chartPoints as p}
          <circle cx={p.x} cy={p.y} r={hoveredIdx === p.idx ? 4.5 : 2} class="data-dot" class:active={hoveredIdx === p.idx} fill={hoveredIdx === p.idx ? strokeStart : 'var(--popover-bg)'} stroke={strokeStart} />
        {/each}
      {/if}

      {#if hoveredPoint}
        <line x1={hoveredPoint.x} x2={hoveredPoint.x} y1={PAD_T} y2={PAD_T + PLOT_H} class="crosshair-line" />
        <circle cx={hoveredPoint.x} cy={hoveredPoint.y} r="7" fill={strokeStart} opacity="0.18" />
        <circle cx={hoveredPoint.x} cy={hoveredPoint.y} r="3.5" fill={strokeStart} stroke="var(--popover-bg)" stroke-width="1.5" />
      {/if}

      {#each xTickIndices as i}
        {#if chartPoints[i]}
          <text x={chartPoints[i].x} y={SVG_H - 6} class="axis-label" text-anchor="middle">
            {shortDate(chartPoints[i].bin.date, spansMultipleYears || rangeDays >= 180)}
          </text>
        {/if}
      {/each}

      {#each chartPoints as p}
        {#if selectedDate && p.bin.date === selectedDate}
          <line x1={p.x} x2={p.x} y1={PAD_T} y2={PAD_T + PLOT_H} class="selected-line" />
          <circle cx={p.x} cy={p.y} r="4.5" fill={strokeStart} stroke="var(--popover-bg)" stroke-width="1.6" />
        {/if}
        <rect
          x={Math.max(PAD_L, p.x - slotW / 2)}
          y={PAD_T}
          width={Math.max(4, slotW)}
          height={PLOT_H}
          fill="transparent"
          style="cursor: {onSelectDate ? 'pointer' : 'default'};"
          role="button"
          tabindex="0"
          aria-label="{p.bin.date}: {formatMetricValue(p.val, metric, $preferences)}"
          on:mouseenter={() => hoveredIdx = p.idx}
          on:mouseleave={() => hoveredIdx = null}
          on:focus={() => hoveredIdx = p.idx}
          on:blur={() => hoveredIdx = null}
          on:click={() => onSelectDate?.(selectedDate === p.bin.date ? null : p.bin.date)}
          on:keydown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelectDate?.(selectedDate === p.bin.date ? null : p.bin.date); } }}
        />
      {/each}
    </svg>
    <div class="micro-ruler" aria-hidden="true"></div>
  </div>
</article>

<style>
  .analytical-card {
    display: flex;
    flex-direction: column;
    overflow: hidden;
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
    flex-wrap: wrap;
    gap: 10px;
  }
  .header-left {
    display: flex;
    align-items: baseline;
    gap: 10px;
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
  .controls {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }
  .segmented {
    display: inline-flex;
    border: 1px solid var(--surface-line);
    border-radius: 999px;
    padding: 2px;
    background: var(--surface-subtle);
  }
  .seg-btn {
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
  .seg-btn:hover {
    color: var(--text-strong);
  }
  .seg-btn.active {
    background: var(--pill-active-bg);
    border-color: var(--pill-active-border);
    color: var(--text-strong);
    font-weight: 600;
  }
  .summary-strip {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 20px;
    padding: 10px 16px 2px;
  }
  .mini-stat {
    display: flex;
    align-items: baseline;
    gap: 6px;
  }
  .stat-label {
    font-size: 11px;
    color: var(--muted);
  }
  .stat-value {
    font-size: 13px;
    font-weight: 600;
    font-family: var(--font-display);
    font-variant-numeric: tabular-nums;
    color: var(--text-strong);
  }
  .chart-wrap {
    padding: 4px 14px 10px;
    width: 100%;
    position: relative;
  }
  .floating-tooltip {
    position: absolute;
    top: 8px;
    transform: translateX(-50%);
    pointer-events: none;
    z-index: 10;
    padding: 6px 10px;
    border-radius: 9px;
    background: var(--popover-bg);
    backdrop-filter: blur(16px);
    -webkit-backdrop-filter: blur(16px);
    border: 1px solid var(--line-strong);
    box-shadow: 0 8px 22px rgba(15, 23, 42, 0.14);
    display: flex;
    flex-direction: column;
    gap: 1px;
    white-space: nowrap;
  }
  .tt-date {
    font-size: 10px;
    font-family: var(--code-font);
    color: var(--muted);
  }
  .tt-val {
    font-size: 12.5px;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }
  .tt-sub {
    font-size: 10.5px;
    color: var(--muted);
  }
  .tt-model {
    font-size: 10px;
    color: var(--accent-text);
    font-family: var(--code-font);
    margin-top: 1px;
  }
  .avg-line {
    stroke: var(--accent-indigo);
    stroke-width: 1;
    stroke-dasharray: 4 4;
    opacity: 0.6;
  }
  .avg-label {
    fill: var(--accent-indigo);
    font-size: 9px;
    font-family: var(--code-font);
    opacity: 0.8;
  }
  .selected-line {
    stroke: var(--accent);
    stroke-width: 1.4;
    opacity: 0.7;
  }
  .trend-svg {
    width: 100%;
    height: auto;
    display: block;
  }
  .grid-line {
    stroke: var(--surface-line);
    stroke-width: 1;
    stroke-dasharray: 2 4;
  }
  .crosshair-line {
    stroke: var(--corner-tick);
    stroke-width: 1;
    stroke-dasharray: 2 3;
  }
  .data-dot {
    stroke-width: 1.4;
    transition: r 120ms ease;
  }
  .axis-label {
    fill: var(--muted);
    font-size: 10px;
    font-family: var(--code-font);
  }
</style>
