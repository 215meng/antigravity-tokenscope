<script lang="ts">
  import type { ActivityHeatmapBin } from '../../types';
  import { formatCompact, formatUsd } from '../lib/formatters';
  import { i18n, locale } from '../lib/i18n';

  export let heatmap: ActivityHeatmapBin[];

  type MetricMode = 'tokens' | 'cost' | 'cacheHit';
  type RangeDays = 7 | 30 | 90;

  let metric: MetricMode = 'tokens';
  let rangeDays: RangeDays = 30;
  let hoveredIdx: number | null = null;

  const SVG_W = 680;
  const SVG_H = 160;
  const PAD_L = 46;
  const PAD_R = 12;
  const PAD_T = 14;
  const PAD_B = 24;
  const PLOT_W = SVG_W - PAD_L - PAD_R;
  const PLOT_H = SVG_H - PAD_T - PAD_B;

  function calcCacheHit(bin: ActivityHeatmapBin): number {
    const total = (bin.inputTokens || 0) + (bin.outputTokens || 0) + (bin.cacheReadTokens || 0) + (bin.cacheWriteTokens || 0) + (bin.reasoningTokens || 0);
    return total > 0 ? (bin.cacheReadTokens / total) * 100 : 0;
  }

  function getValue(bin: ActivityHeatmapBin, mode: MetricMode): number {
    if (mode === 'cost') return bin.costUsd || 0;
    if (mode === 'cacheHit') return calcCacheHit(bin);
    return bin.totalTokens || 0;
  }

  function formatMetricValue(val: number, mode: MetricMode): string {
    if (mode === 'cost') return formatUsd(val);
    if (mode === 'cacheHit') return `${val.toFixed(1)}%`;
    return formatCompact(val);
  }

  function shortDate(dateStr: string): string {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr;
    const [, m, d] = dateStr.split('-').map(Number);
    return $locale === 'en' ? `${m}/${d}` : `${m}/${d}`;
  }

  $: bins = heatmap.slice(-rangeDays);
  $: values = bins.map((b) => getValue(b, metric));
  $: rawMax = Math.max(...values, 0);
  $: yMax = metric === 'cacheHit' ? 100 : (rawMax > 0 ? rawMax * 1.12 : 1);

  $: totalStat = metric === 'cacheHit'
    ? (() => {
        const sumIn = bins.reduce((a, b) => a + (b.inputTokens || 0) + (b.outputTokens || 0) + (b.cacheReadTokens || 0) + (b.cacheWriteTokens || 0) + (b.reasoningTokens || 0), 0);
        const sumCache = bins.reduce((a, b) => a + (b.cacheReadTokens || 0), 0);
        return sumIn > 0 ? (sumCache / sumIn) * 100 : 0;
      })()
    : values.reduce((a, b) => a + b, 0);

  $: peakStat = rawMax;
  $: activeCount = bins.filter((b) => (b.totalTokens || 0) > 0).length;
  $: avgStat = metric === 'cacheHit'
    ? totalStat
    : (activeCount > 0 ? totalStat / activeCount : 0);

  $: slotW = bins.length > 0 ? PLOT_W / bins.length : PLOT_W;
  $: barW = Math.max(2, Math.min(20, slotW * 0.62));

  $: chartPoints = bins.map((bin, idx) => {
    const val = values[idx] ?? 0;
    const x = PAD_L + idx * slotW + slotW / 2;
    const ratio = Math.max(0, Math.min(1, val / yMax));
    const y = PAD_T + PLOT_H - ratio * PLOT_H;
    const barH = Math.max(val > 0 ? 2 : 0, ratio * PLOT_H);
    return { idx, bin, val, x, y, barH };
  });

  $: linePath = chartPoints
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(' ');

  $: areaPath = chartPoints.length > 0
    ? `${linePath} L ${chartPoints[chartPoints.length - 1].x.toFixed(1)} ${(PAD_T + PLOT_H).toFixed(1)} L ${chartPoints[0].x.toFixed(1)} ${(PAD_T + PLOT_H).toFixed(1)} Z`
    : '';

  $: yTicks = [0, 0.5, 1].map((t) => ({
    y: PAD_T + PLOT_H - t * PLOT_H,
    label: formatMetricValue(yMax * t, metric)
  }));

  $: xTickIndices = bins.length <= 7
    ? bins.map((_, i) => i)
    : [0, Math.floor((bins.length - 1) / 3), Math.floor(((bins.length - 1) * 2) / 3), bins.length - 1];

  $: hoveredPoint = hoveredIdx !== null ? chartPoints[hoveredIdx] ?? null : null;
  $: accentVar = metric === 'cost' ? 'var(--accent-emerald)' : metric === 'cacheHit' ? 'var(--accent-cache)' : 'var(--accent)';
</script>

<article class="analytical-card">
  <div class="card-header">
    <div class="header-left">
      <h2 class="section-title">{$i18n.trendTitle}</h2>
      <span class="card-meta">{$i18n.trendSubtitle}</span>
    </div>

    <div class="controls">
      <div class="segmented" role="group" aria-label="metric">
        <button class="seg-btn" class:active={metric === 'tokens'} type="button" on:click={() => metric = 'tokens'}>{$i18n.trendTokens}</button>
        <button class="seg-btn" class:active={metric === 'cost'} type="button" on:click={() => metric = 'cost'}>{$i18n.trendCost}</button>
        <button class="seg-btn" class:active={metric === 'cacheHit'} type="button" on:click={() => metric = 'cacheHit'}>{$i18n.trendCacheHit}</button>
      </div>
      <div class="segmented" role="group" aria-label="window">
        <button class="seg-btn" class:active={rangeDays === 7} type="button" on:click={() => { rangeDays = 7; hoveredIdx = null; }}>{$i18n.range7d}</button>
        <button class="seg-btn" class:active={rangeDays === 30} type="button" on:click={() => { rangeDays = 30; hoveredIdx = null; }}>{$i18n.range30d}</button>
        <button class="seg-btn" class:active={rangeDays === 90} type="button" on:click={() => { rangeDays = 90; hoveredIdx = null; }}>{$i18n.range90d}</button>
      </div>
    </div>
  </div>

  <div class="summary-strip">
    <div class="mini-stat">
      <span class="stat-label">{metric === 'cacheHit' ? $i18n.cacheHitLabel : $i18n.trendTotalLabel}</span>
      <span class="stat-value" style="color: {accentVar};">{formatMetricValue(totalStat, metric)}</span>
    </div>
    <div class="mini-stat">
      <span class="stat-label">{$i18n.trendPeakLabel}</span>
      <span class="stat-value">{formatMetricValue(peakStat, metric)}</span>
    </div>
    <div class="mini-stat">
      <span class="stat-label">{$i18n.trendAvgLabel}</span>
      <span class="stat-value">{formatMetricValue(avgStat, metric)}</span>
    </div>
    {#if hoveredPoint}
      <div class="hover-readout">
        <span class="readout-date">{hoveredPoint.bin.date}</span>
        <span class="readout-val" style="color: {accentVar};">{formatMetricValue(hoveredPoint.val, metric)}</span>
        <span class="readout-sub">
          {hoveredPoint.bin.messageCount} {$i18n.msgShort}
          {#if metric !== 'cost' && hoveredPoint.bin.costUsd > 0}
            · {formatUsd(hoveredPoint.bin.costUsd)}
          {/if}
        </span>
      </div>
    {/if}
  </div>

  <div class="chart-wrap">
    <svg viewBox="0 0 {SVG_W} {SVG_H}" class="trend-svg" preserveAspectRatio="xMidYMid meet">
      <defs>
        <linearGradient id="ts-trend-fill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color={accentVar} stop-opacity="0.24" />
          <stop offset="100%" stop-color={accentVar} stop-opacity="0.01" />
        </linearGradient>
      </defs>

      {#each yTicks as tick}
        <line x1={PAD_L} x2={SVG_W - PAD_R} y1={tick.y} y2={tick.y} class="grid-line" />
        <text x={PAD_L - 6} y={tick.y + 3} class="axis-label y-label" text-anchor="end">{tick.label}</text>
      {/each}

      {#if metric === 'cacheHit' && areaPath}
        <path d={areaPath} fill="url(#ts-trend-fill)" />
        <path d={linePath} fill="none" stroke={accentVar} stroke-width="2" stroke-linejoin="round" stroke-linecap="round" />
      {:else}
        {#each chartPoints as p}
          {#if p.barH > 0}
            <rect
              x={p.x - barW / 2}
              y={p.y}
              width={barW}
              height={p.barH}
              rx="2"
              fill={accentVar}
              opacity={hoveredIdx === p.idx ? 1 : 0.72}
              class="trend-bar"
            />
          {/if}
        {/each}
      {/if}

      {#if hoveredPoint}
        <line
          x1={hoveredPoint.x}
          x2={hoveredPoint.x}
          y1={PAD_T}
          y2={PAD_T + PLOT_H}
          class="cursor-line"
        />
        <circle cx={hoveredPoint.x} cy={hoveredPoint.y} r="3.5" fill={accentVar} stroke="var(--panel)" stroke-width="1.5" />
      {/if}

      {#each chartPoints as p}
        <rect
          x={p.x - slotW / 2}
          y={PAD_T}
          width={slotW}
          height={PLOT_H}
          fill="transparent"
          role="presentation"
          on:mouseenter={() => hoveredIdx = p.idx}
          on:mouseleave={() => hoveredIdx = null}
        />
      {/each}

      {#each xTickIndices as i}
        {#if chartPoints[i]}
          <text x={chartPoints[i].x} y={SVG_H - 6} class="axis-label" text-anchor="middle">
            {shortDate(chartPoints[i].bin.date)}
          </text>
        {/if}
      {/each}
    </svg>
  </div>
</article>

<style>
  .analytical-card {
    background: var(--surface-glass, var(--panel));
    border: 1px solid var(--line);
    border-radius: var(--radius);
    display: flex;
    flex-direction: column;
    overflow: hidden;
    box-shadow: var(--shadow-elevated);
    position: relative;
  }
  .analytical-card::before {
    content: '';
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    height: 1px;
    background: var(--edge-highlight);
    opacity: 0.45;
  }
  .card-header {
    padding: var(--spacing-sm) var(--spacing-md);
    border-bottom: 1px solid var(--line);
    display: flex;
    justify-content: space-between;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    background: var(--surface-subtle);
  }
  .header-left {
    display: flex;
    align-items: baseline;
    gap: 10px;
  }
  .section-title {
    margin: 0;
    font-size: 12px;
    font-weight: 600;
    color: var(--text);
    text-transform: uppercase;
    letter-spacing: 0.06em;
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
    border: none;
    background: transparent;
    color: var(--muted);
    font-size: 10px;
    font-weight: 600;
    padding: 3px 9px;
    border-radius: 999px;
    cursor: pointer;
    transition: background 140ms, color 140ms;
  }
  .seg-btn:hover {
    color: var(--text);
  }
  .seg-btn.active {
    background: color-mix(in srgb, var(--accent) 18%, var(--panel));
    color: var(--text);
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--accent) 32%, transparent);
  }
  .summary-strip {
    display: flex;
    align-items: center;
    gap: 18px;
    padding: 10px var(--spacing-md) 0;
    flex-wrap: wrap;
    min-height: 30px;
  }
  .mini-stat {
    display: inline-flex;
    align-items: baseline;
    gap: 6px;
  }
  .stat-label {
    font-size: 10px;
    color: var(--muted);
    letter-spacing: 0.04em;
  }
  .stat-value {
    font-size: 13px;
    font-weight: 600;
    font-family: var(--code-font);
    font-variant-numeric: tabular-nums;
    color: var(--text);
  }
  .hover-readout {
    margin-left: auto;
    display: inline-flex;
    align-items: baseline;
    gap: 8px;
    padding: 2px 10px;
    border-radius: 999px;
    background: var(--surface-subtle);
    border: 1px solid var(--surface-line);
    font-size: 11px;
    font-family: var(--code-font);
  }
  .readout-date {
    color: var(--text);
    font-weight: 600;
  }
  .readout-val {
    font-weight: 700;
  }
  .readout-sub {
    color: var(--muted);
    font-size: 10px;
  }
  .chart-wrap {
    padding: 8px var(--spacing-md) var(--spacing-sm);
    width: 100%;
  }
  .trend-svg {
    width: 100%;
    height: auto;
    display: block;
    max-height: 180px;
  }
  .grid-line {
    stroke: var(--surface-line);
    stroke-width: 1;
    stroke-dasharray: 2 3;
  }
  .cursor-line {
    stroke: var(--line-hover);
    stroke-width: 1;
    stroke-dasharray: 3 3;
  }
  .axis-label {
    fill: var(--muted);
    font-size: 9.5px;
    font-family: var(--code-font);
  }
  .trend-bar {
    transition: opacity 120ms ease;
  }
</style>
