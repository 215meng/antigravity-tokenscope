<script lang="ts">
  import type { ActivityHeatmapBin } from '../../../types';
  import { formatCompact, formatUsd } from '../../lib/formatters';
  import { i18n, locale } from '../../lib/i18n';

  export let heatmap: ActivityHeatmapBin[];

  const DAYS_TO_SHOW = 30;

  $: recentBins = heatmap.slice(-DAYS_TO_SHOW);
  $: sortedNonZeroTokens = recentBins
    .map((b) => b.totalTokens)
    .filter((v) => v > 0)
    .sort((a, b) => a - b);
  $: maxTokens = sortedNonZeroTokens.length > 0 ? sortedNonZeroTokens[sortedNonZeroTokens.length - 1] : 1;

  function getHeatmapLevel(tokens: number, sorted: number[], maxVal: number): number {
    if (tokens <= 0 || sorted.length === 0) return 0;
    const count = sorted.length;
    if (count === 1) return 10;
    let rankIndex = sorted.findIndex((v) => v >= tokens);
    if (rankIndex < 0) rankIndex = count - 1;
    const rankRatio = rankIndex / Math.max(count - 1, 1);
    const powRatio = Math.pow(tokens / Math.max(maxVal, 1), 0.45);
    const score = 0.55 * rankRatio + 0.45 * powRatio;
    return Math.max(1, Math.min(10, Math.round(1 + score * 9)));
  }

  function formatDateLabel(dateStr: string): string {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr;
    const [y, m, d] = dateStr.split('-').map(Number);
    const date = new Date(y, m - 1, d);
    if (Number.isNaN(date.getTime())) return dateStr;
    return date.toLocaleDateString($locale === 'en' ? 'en-US' : 'zh-CN', { month: 'short', day: 'numeric' });
  }

  let hoveredBin: ActivityHeatmapBin | null = null;
  $: rangeStart = recentBins[0]?.date ? formatDateLabel(recentBins[0].date) : '';
  $: rangeEnd = recentBins.length > 0 ? formatDateLabel(recentBins[recentBins.length - 1].date) : '';
</script>

<section class="mini-heatmap">
  <div class="heatmap-head">
    <h3 class="section-label">{$i18n.last30Days}</h3>
    <div class="mini-legend" aria-hidden="true">
      <span class="mini-swatch" style="background: var(--hm-0); border-color: var(--hm-border-0);"></span>
      <span class="mini-swatch" style="background: var(--hm-3);"></span>
      <span class="mini-swatch" style="background: var(--hm-6);"></span>
      <span class="mini-swatch" style="background: var(--hm-9);"></span>
    </div>
  </div>

  <div class="heatmap-grid">
    {#each recentBins as bin}
      {@const level = getHeatmapLevel(bin.totalTokens, sortedNonZeroTokens, maxTokens)}
      <div
        class="cell"
        class:cell--empty={bin.totalTokens === 0}
        style="background-color: var(--hm-{level}); border-color: {level === 0 ? 'var(--hm-border-0)' : 'transparent'}"
        title="{formatDateLabel(bin.date)}: {formatCompact(bin.totalTokens)} tokens"
        aria-label="{formatDateLabel(bin.date)}: {formatCompact(bin.totalTokens)} tokens"
        on:mouseenter={() => hoveredBin = bin}
        on:mouseleave={() => hoveredBin = null}
        on:focus={() => hoveredBin = bin}
        on:blur={() => hoveredBin = null}
        role="button"
        tabindex="0"
      ></div>
    {/each}
  </div>

  <div class="heatmap-detail-slot">
    {#if hoveredBin && hoveredBin.totalTokens > 0}
      <div class="heatmap-detail">
        <span class="detail-date">{formatDateLabel(hoveredBin.date)}</span>
        <span class="detail-tokens">{formatCompact(hoveredBin.totalTokens)}</span>
        {#if hoveredBin.costUsd > 0}
          <span class="detail-cost">{formatUsd(hoveredBin.costUsd)}</span>
        {/if}
        <span class="detail-sessions">{$i18n.sessionsUnit(hoveredBin.sessionCount)}</span>
      </div>
    {:else if rangeStart && rangeEnd}
      <div class="range-caption">
        <span>{rangeStart}</span>
        <span>{rangeEnd}</span>
      </div>
    {/if}
  </div>
</section>

<style>
  .mini-heatmap {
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
  .heatmap-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }
  .mini-legend {
    display: inline-flex;
    align-items: center;
    gap: 2px;
  }
  .mini-swatch {
    width: 7px;
    height: 7px;
    border-radius: 2px;
    border: 1px solid transparent;
  }
  .section-label {
    margin: 0;
    font-size: 11px;
    font-weight: 600;
    color: var(--text-strong);
  }
  .heatmap-grid {
    display: grid;
    grid-template-columns: repeat(10, 1fr);
    gap: 3px;
  }
  .cell {
    aspect-ratio: 1;
    border-radius: 3px;
    border: 1px solid transparent;
    transition: transform 0.15s var(--ease-spring), border-color 0.15s;
    cursor: default;
    min-width: 0;
  }
  .cell:not(.cell--empty):hover {
    transform: scale(1.3);
    border-color: var(--accent-strong);
    z-index: 5;
    position: relative;
    cursor: pointer;
  }
  .cell--empty {
    border-color: var(--surface-line);
  }
  .heatmap-detail-slot {
    min-height: 18px;
    display: flex;
    align-items: center;
  }
  .range-caption {
    width: 100%;
    display: flex;
    justify-content: space-between;
    font-size: 9px;
    color: var(--muted);
    opacity: 0.85;
  }
  .heatmap-detail {
    display: flex;
    flex-wrap: wrap;
    gap: 5px;
    align-items: baseline;
    font-size: 10px;
    color: var(--muted);
    animation: detail-in 120ms ease;
  }
  .detail-date {
    font-weight: 600;
    color: var(--text);
  }
  .detail-tokens {
    font-family: var(--code-font);
    color: var(--accent-strong);
    font-weight: 500;
  }
  .detail-cost {
    font-family: var(--code-font);
  }
  @keyframes detail-in {
    from { opacity: 0; }
    to { opacity: 1; }
  }
</style>
