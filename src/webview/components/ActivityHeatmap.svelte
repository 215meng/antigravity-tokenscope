<script lang="ts">
  import type { ActivityHeatmapBin } from '../../types';
  import { formatCompact, formatCurrency } from '../lib/formatters';
  import { formatModelDisplayName } from '../../modelAliases';
  import { i18n, locale } from '../lib/i18n';
  import { preferences } from '../lib/preferencesStore';
  import { onDestroy, onMount, tick } from 'svelte';

  export let heatmap: ActivityHeatmapBin[];
  export let selectedDate: string | null = null;
  export let onSelectDate: ((date: string | null) => void) | undefined = undefined;

  let containerRef: HTMLElement;
  let lastScrolledRangeKey = '';

  // Popover state
  let hoveredBin: (ActivityHeatmapBin & { isEmpty?: boolean }) | null = null;
  let popoverX = 0;
  let popoverY = 0;
  let popoverBelow = false;
  let popoverVisible = false;
  let hideTimeout: ReturnType<typeof setTimeout> | null = null;

  function parseValidDate(dateStr: string): Date | null {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
      return null;
    }
    const [y, m, d] = dateStr.split('-').map(Number);
    const date = new Date(y, m - 1, d);
    if (
      Number.isNaN(date.getTime())
      || date.getFullYear() !== y
      || date.getMonth() !== m - 1
      || date.getDate() !== d
    ) {
      return null;
    }
    return date;
  }

  function hidePopoverNow() {
    if (hideTimeout) {
      clearTimeout(hideTimeout);
      hideTimeout = null;
    }
    popoverVisible = false;
    hoveredBin = null;
  }

  function showPopoverForElement(target: HTMLElement, bin: ActivityHeatmapBin & { isEmpty?: boolean }) {
    if (bin.isEmpty || bin.totalTokens === 0) {
      return;
    }
    if (hideTimeout) {
      clearTimeout(hideTimeout);
      hideTimeout = null;
    }
    hoveredBin = bin;

    const rect = target.getBoundingClientRect();
    const viewportWidth = typeof window !== 'undefined' ? window.innerWidth : 1200;
    const viewportHeight = typeof window !== 'undefined' ? window.innerHeight : 800;
    const rawCenterX = rect.left + rect.width / 2;
    const estimatedPopoverHeight = 340;

    popoverX = Math.max(130, Math.min(viewportWidth - 130, rawCenterX));
    const hasRoomAbove = rect.top >= estimatedPopoverHeight + 16;
    const hasRoomBelow = viewportHeight - rect.bottom >= estimatedPopoverHeight + 16;

    if (!hasRoomAbove && hasRoomBelow) {
      popoverBelow = true;
      popoverY = Math.min(viewportHeight - estimatedPopoverHeight - 8, rect.bottom + 10);
    } else if (hasRoomAbove) {
      popoverBelow = false;
      popoverY = rect.top - 10;
    } else {
      // Fallback: place below clamped inside viewport
      popoverBelow = true;
      popoverY = Math.max(8, Math.min(viewportHeight - estimatedPopoverHeight - 8, rect.bottom + 10));
    }
    popoverVisible = true;
  }

  function handleCellEnter(e: MouseEvent | FocusEvent, bin: ActivityHeatmapBin & { isEmpty?: boolean }) {
    const target = e.currentTarget as HTMLElement | null;
    if (!target) return;
    showPopoverForElement(target, bin);
  }

  function handleCellLeave() {
    hideTimeout = setTimeout(() => {
      popoverVisible = false;
      hoveredBin = null;
    }, 150);
  }

  onMount(() => {
    window.addEventListener('scroll', hidePopoverNow, true);
    window.addEventListener('resize', hidePopoverNow);
  });

  onDestroy(() => {
    window.removeEventListener('scroll', hidePopoverNow, true);
    window.removeEventListener('resize', hidePopoverNow);
    hidePopoverNow();
  });

  function formatDateLabel(dateStr: string): string {
    const date = parseValidDate(dateStr);
    if (!date) return dateStr;
    return date.toLocaleDateString($locale === 'en' ? 'en-US' : 'zh-CN', { month: 'short', day: 'numeric', year: 'numeric' });
  }

  $: sortedNonZeroTokens = heatmap
    .map((b) => b.totalTokens)
    .filter((v) => v > 0)
    .sort((a, b) => a - b);
  $: maxTokens = sortedNonZeroTokens.length > 0 ? sortedNonZeroTokens[sortedNonZeroTokens.length - 1] : 1;
  $: currentStreak = (() => {
    let s = 0;
    for (let i = heatmap.length - 1; i >= 0; i -= 1) {
      if ((heatmap[i]?.totalTokens ?? 0) > 0) s += 1;
      else if (i === heatmap.length - 1) continue;
      else break;
    }
    return s;
  })();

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

  $: dayLabels = $i18n.dayLabels;
  const legendLevels = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

  $: paddedHeatmap = (() => {
    if (!heatmap.length) return [];

    const firstDate = parseValidDate(heatmap[0].date);
    const firstDayOfWeek = firstDate ? firstDate.getDay() : 0;

    const padding = Array(firstDayOfWeek).fill({
      date: '',
      totalTokens: 0,
      sessionCount: 0,
      inputTokens: 0,
      outputTokens: 0,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      reasoningTokens: 0,
      costUsd: 0,
      messageCount: 0,
      isEmpty: true
    });

    return [...padding, ...heatmap.map(b => ({ ...b, isEmpty: false }))];
  })();

  $: columnsCount = Math.ceil(paddedHeatmap.length / 7);

  function formatMonthLabel(date: Date, isYearBoundary: boolean, loc: 'zh' | 'en'): string {
    if (loc === 'zh') {
      const m = `${date.getMonth() + 1}月`;
      return isYearBoundary ? `${date.getFullYear()}年${m}` : m;
    }
    const m = date.toLocaleString('en-US', { month: 'short' });
    return isYearBoundary ? `${m} ${String(date.getFullYear()).slice(-2)}` : m;
  }

  $: monthLabels = (() => {
    if (paddedHeatmap.length === 0) return [];

    const currentLocale = $locale;
    const labels: { name: string; span: number }[] = [];
    let currentMonth = -1;
    let currentYear = -1;
    let span = 0;

    for (let w = 0; w < columnsCount; w++) {
      let weekStartDate: Date | null = null;
      for (let d = 0; d < 7; d++) {
        const bin = paddedHeatmap[w * 7 + d];
        if (bin && !bin.isEmpty) {
          weekStartDate = parseValidDate(bin.date);
          if (weekStartDate) break;
        }
      }
      if (weekStartDate) {
        const m = weekStartDate.getMonth();
        const yr = weekStartDate.getFullYear();
        if (m !== currentMonth || yr !== currentYear) {
          if (currentMonth !== -1) {
            labels[labels.length - 1].span = span;
          }
          const isYearBoundary = currentYear !== -1 && yr !== currentYear;
          labels.push({
            name: formatMonthLabel(weekStartDate, isYearBoundary, currentLocale),
            span: 1
          });
          currentMonth = m;
          currentYear = yr;
          span = 1;
        } else {
          span++;
        }
      } else {
        span++;
      }
    }
    if (labels.length > 0) {
      labels[labels.length - 1].span = span;
      if (labels.length > 1 && labels[0].span < 2) {
        labels[0].name = '';
      }
    }
    return labels;
  })();

  $: heatmapRangeKey = heatmap.length > 0 ? `${heatmap[0].date}:${heatmap[heatmap.length - 1].date}` : '';
  $: if (containerRef && heatmapRangeKey && heatmapRangeKey !== lastScrolledRangeKey) {
    lastScrolledRangeKey = heatmapRangeKey;
    tick().then(() => {
      setTimeout(() => {
        if (containerRef) {
          containerRef.scrollLeft = containerRef.scrollWidth;
        }
      }, 50);
    });
  }
</script>

<article class="analytical-card">
  <div class="card-header">
    <div class="header-left">
      <h2 class="section-title">{$i18n.heatmapTitle}</h2>
      <div class="card-meta">
        {$i18n.heatmapSubtitle}
        {#if currentStreak >= 2}
          · <span class="streak-inline">{$i18n.streakLabel(currentStreak)}</span>
        {/if}
        {#if sortedNonZeroTokens.length > 0 && maxTokens > 0}
          · {$i18n.trendPeakLabel} {formatCompact(maxTokens)}
        {/if}
      </div>
    </div>
    <div class="heatmap-legend" aria-hidden="true">
      <span class="legend-text">{$i18n.heatmapLess}</span>
      <span class="legend-swatch" style="background: var(--hm-0); border-color: var(--hm-border-0);"></span>
      {#each legendLevels as lvl}
        <span class="legend-swatch" style="background: var(--hm-{lvl});"></span>
      {/each}
      <span class="legend-text">{$i18n.heatmapMore}</span>
    </div>
  </div>

  <div class="heatmap-container" bind:this={containerRef} on:scroll={hidePopoverNow}>
    <div class="calendar-container">
      <div class="months-header" style="grid-template-columns: repeat({columnsCount}, 12px);">
        {#each monthLabels as label}
           <div class="month-label" style="grid-column: span {label.span};">{label.name}</div>
        {/each}
      </div>

      <div class="calendar-body">
        <div class="days-column">
          {#each dayLabels as day, i}
             <div class="day-label">{i % 2 !== 0 ? day : ''}</div>
          {/each}
        </div>

        <div class="heatmap-grid" style="grid-template-rows: repeat(7, 12px);">
           {#each paddedHeatmap as bin}
              {#if bin.isEmpty}
                <div class="cell-empty"></div>
              {:else}
                {@const tokens = bin.totalTokens || 0}
                {@const level = getHeatmapLevel(tokens, sortedNonZeroTokens, maxTokens)}
                {#if tokens > 0}
                  <div
                    role="button"
                    tabindex="0"
                    class="heatmap-cell"
                    class:selected={selectedDate === bin.date}
                    aria-label="{formatDateLabel(bin.date)}: {formatCompact(tokens)} tokens"
                    style="background-color: var(--hm-{level}); border-color: transparent"
                    on:mouseenter={(e) => handleCellEnter(e, bin)}
                    on:mouseleave={handleCellLeave}
                    on:focus={(e) => handleCellEnter(e, bin)}
                    on:blur={handleCellLeave}
                    on:click={() => onSelectDate?.(selectedDate === bin.date ? null : bin.date)}
                    on:keydown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelectDate?.(selectedDate === bin.date ? null : bin.date); } }}
                  ></div>
                {:else}
                  <div
                    class="heatmap-cell heatmap-cell--zero"
                    style="background-color: var(--hm-0); border-color: var(--hm-border-0)"
                    title={formatDateLabel(bin.date)}
                  ></div>
                {/if}
              {/if}
           {/each}
        </div>
      </div>
    </div>
  </div>
</article>

{#if popoverVisible && hoveredBin}
  <div
    role="tooltip"
    class="heatmap-popover"
    class:below={popoverBelow}
    style="left: {popoverX}px; top: {popoverY}px;"
    on:mouseenter={() => { if (hideTimeout) { clearTimeout(hideTimeout); hideTimeout = null; } }}
    on:mouseleave={handleCellLeave}
  >
    <div class="popover-date">{formatDateLabel(hoveredBin.date)}</div>
    <div class="popover-divider"></div>

    <div class="popover-row popover-row--highlight">
      <span class="popover-label">{$i18n.tokenThroughput}</span>
      <span class="popover-value popover-value--accent">{formatCompact(hoveredBin.totalTokens)}</span>
    </div>

    <div class="popover-divider"></div>

    <div class="popover-row">
      <span class="popover-label">{$i18n.inputDesc}</span>
      <span class="popover-value">{formatCompact(hoveredBin.inputTokens)}</span>
    </div>
    <div class="popover-row">
      <span class="popover-label">{$i18n.outputDesc}</span>
      <span class="popover-value">{formatCompact(hoveredBin.outputTokens)}</span>
    </div>
    <div class="popover-row">
      <span class="popover-label">{$i18n.cacheReadDesc}</span>
      <span class="popover-value">{formatCompact(hoveredBin.cacheReadTokens)}</span>
    </div>
    <div class="popover-row">
      <span class="popover-label">{$i18n.cacheWriteDesc}</span>
      <span class="popover-value">{formatCompact(hoveredBin.cacheWriteTokens)}</span>
    </div>
    <div class="popover-row">
      <span class="popover-label">{$i18n.reasoningDesc}</span>
      <span class="popover-value">{formatCompact(hoveredBin.reasoningTokens)}</span>
    </div>

    <div class="popover-divider"></div>

    <div class="popover-row">
      <span class="popover-label">{$i18n.estimatedCostLabel}</span>
      <span class="popover-value">{hoveredBin.costUsd > 0 ? formatCurrency(hoveredBin.costUsd, $preferences) : '—'}</span>
    </div>
    <div class="popover-row">
      <span class="popover-label">{$i18n.messagesCountLabel}</span>
      <span class="popover-value">{hoveredBin.messageCount}</span>
    </div>
    {#if hoveredBin.modelTokens && Object.keys(hoveredBin.modelTokens).length > 0}
      <div class="popover-divider"></div>
      {#each Object.entries(hoveredBin.modelTokens).slice(0, 3) as [m, tok]}
        <div class="popover-row">
          <span class="popover-label mono-model">{formatModelDisplayName(m)}</span>
          <span class="popover-value">{formatCompact(tok)}</span>
        </div>
      {/each}
    {/if}
  </div>
{/if}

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
    gap: 8px;
  }
  .header-left {
    display: flex;
    align-items: baseline;
    gap: 10px;
  }
  .heatmap-legend {
    display: inline-flex;
    align-items: center;
    gap: 3px;
  }
  .legend-text {
    font-size: 10.5px;
    color: var(--muted);
    margin: 0 3px;
  }
  .legend-swatch {
    width: 10px;
    height: 10px;
    border-radius: 3px;
    border: 1px solid transparent;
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
  .heatmap-container {
    padding: var(--spacing-md);
    overflow-x: auto;
    scrollbar-width: thin;
    scrollbar-color: var(--line-strong) transparent;
    text-align: center;
    position: relative;
  }
  .heatmap-container::-webkit-scrollbar {
    height: 7px;
  }
  .heatmap-container::-webkit-scrollbar-thumb {
    background-color: var(--line-strong);
    border-radius: 4px;
  }
  .calendar-container {
    display: inline-flex;
    flex-direction: column;
    gap: 4px;
    min-width: max-content;
    text-align: left;
  }
  .months-header {
    padding-left: 28px;
    display: grid;
    gap: 3px;
    height: 14px;
  }
  .month-label {
    font-size: 10px;
    color: var(--muted);
    line-height: 14px;
    font-family: var(--code-font);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .calendar-body {
    display: flex;
    gap: 4px;
  }
  .days-column {
    display: grid;
    grid-template-rows: repeat(7, 12px);
    gap: 3px;
    width: 24px;
    text-align: right;
  }
  .day-label {
    font-size: 9.5px;
    line-height: 12px;
    color: var(--muted);
  }
  .heatmap-grid {
    display: grid;
    grid-auto-flow: column;
    grid-auto-columns: 12px;
    gap: 3px;
  }
  .cell-empty {
    width: 12px;
    height: 12px;
  }
  .heatmap-cell {
    width: 12px;
    height: 12px;
    border-radius: 3px;
    border: 1px solid transparent;
    transition: transform 0.18s var(--ease-spring), box-shadow 0.18s;
    cursor: pointer;
  }
  .heatmap-cell.selected {
    box-shadow: 0 0 0 1.5px var(--accent-strong);
    z-index: 5;
    position: relative;
  }
  .streak-inline {
    color: var(--accent-text);
    font-weight: 600;
  }
  .mono-model {
    font-family: var(--code-font);
    font-size: 10.5px;
    max-width: 145px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .heatmap-cell:not(.heatmap-cell--zero):hover {
    transform: scale(1.3);
    z-index: 10;
    position: relative;
    box-shadow: 0 4px 12px rgba(15, 23, 42, 0.18);
    border-color: var(--accent-strong) !important;
  }
  .heatmap-cell--zero {
    cursor: default;
  }

  .heatmap-popover {
    position: fixed;
    z-index: 2147483647;
    isolation: isolate;
    transform: translate(-50%, -100%);
    min-width: 240px;
    background: var(--popover-bg);
    backdrop-filter: blur(18px) saturate(140%);
    -webkit-backdrop-filter: blur(18px) saturate(140%);
    color: var(--text);
    border: 1px solid var(--line-strong);
    border-radius: 12px;
    box-shadow: 0 12px 32px rgba(15, 23, 42, 0.18);
    padding: 13px 15px;
    pointer-events: auto;
    animation: popover-in 0.14s var(--ease-spring);
  }
  .heatmap-popover.below {
    transform: translate(-50%, 0);
  }

  @keyframes popover-in {
    from { opacity: 0; }
    to { opacity: 1; }
  }

  .popover-date {
    font-size: 13px;
    font-weight: 600;
    color: var(--text-strong);
    font-family: var(--code-font);
    margin-bottom: 2px;
  }

  .popover-divider {
    height: 1px;
    background: var(--surface-line);
    margin: 9px 0;
  }

  .popover-row {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 2.5px 0;
  }

  .popover-row--highlight {
    padding: 4px 0;
  }

  .popover-label {
    font-size: 11.5px;
    color: var(--muted);
  }

  .popover-value {
    font-size: 11.5px;
    font-weight: 600;
    color: var(--text-strong);
    font-variant-numeric: tabular-nums;
    font-family: var(--font-display);
  }

  .popover-value--accent {
    font-size: 17px;
    font-weight: 600;
    color: var(--accent-text);
  }
</style>
