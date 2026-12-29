<script lang="ts">
  import type { ActivityHeatmapBin, DashboardState } from '../../types';
  import { createEmptyPeriodUsage, type PeriodUsageSummary } from '../../core/usageSummary';
  import { formatCurrency, formatNumber } from '../lib/formatters';
  import { i18n } from '../lib/i18n';
  import { preferences } from '../lib/preferencesStore';

  export let summary: DashboardState['summary'];
  export let pricing: DashboardState['pricing'];
  export let monthlyUsage: PeriodUsageSummary = createEmptyPeriodUsage();
  export let todayUsage: PeriodUsageSummary = createEmptyPeriodUsage();
  export let heatmap: ActivityHeatmapBin[] = [];

  function parseDateKey(dateStr: string): Date | null {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return null;
    const [y, m, d] = dateStr.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    if (Number.isNaN(dt.getTime()) || dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) {
      return null;
    }
    return dt;
  }

  function formatDateKey(date: Date): string {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  }

  function getBudgetTone(pct: number): 'ok' | 'warn' | 'over' {
    if (pct >= 100) return 'over';
    if (pct >= 75) return 'warn';
    return 'ok';
  }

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

  // 今日 vs 昨日环比（严格按 todayUsage.label 的前一日精准匹配，避免跨零点错位）
  $: todayRefDate = parseDateKey(todayUsage.label) ?? new Date();
  $: yesterdayKey = formatDateKey(new Date(todayRefDate.getFullYear(), todayRefDate.getMonth(), todayRefDate.getDate() - 1));
  $: yesterdayBin = heatmap.find((b) => b.date === yesterdayKey);
  $: yesterdayTokens = yesterdayBin?.totalTokens ?? 0;
  $: todayDeltaPct = yesterdayTokens > 0
    ? ((todayUsage.totalTokens - yesterdayTokens) / yesterdayTokens) * 100
    : null;

  // 连续活跃天数（Streak）
  $: streakDays = (() => {
    let streak = 0;
    for (let i = heatmap.length - 1; i >= 0; i -= 1) {
      if ((heatmap[i]?.totalTokens ?? 0) > 0) {
        streak += 1;
      } else if (i === heatmap.length - 1) {
        // 今日尚未产生调用时允许从昨日继续算连续活跃
        continue;
      } else {
        break;
      }
    }
    return streak;
  })();

  // 月末预估费用（Burn Rate，基于响应式 todayRefDate 避免跨月/午夜错位）
  $: projectedMonthCost = (() => {
    if (monthlyUsage.costUsd <= 0 || monthlyUsage.activeDays < 2) return null;
    const dayOfMonth = Math.max(1, todayRefDate.getDate());
    const daysInMonth = new Date(todayRefDate.getFullYear(), todayRefDate.getMonth() + 1, 0).getDate();
    if (dayOfMonth >= daysInMonth) return null;
    return (monthlyUsage.costUsd / dayOfMonth) * daysInMonth;
  })();

  $: dailyBudgetPct = $preferences.dailyBudgetUsd && $preferences.dailyBudgetUsd > 0
    ? (todayUsage.costUsd / $preferences.dailyBudgetUsd) * 100
    : null;
  $: monthlyBudgetPct = $preferences.monthlyBudgetUsd && $preferences.monthlyBudgetUsd > 0
    ? (monthlyUsage.costUsd / $preferences.monthlyBudgetUsd) * 100
    : null;
  $: projectedOverMonthlyBudget = projectedMonthCost !== null
    && $preferences.monthlyBudgetUsd !== null
    && projectedMonthCost > $preferences.monthlyBudgetUsd;
  $: zeroCurrencyText = formatCurrency(0, $preferences);
</script>

<section class="hero-overview">
  <div class="hero-dual-grid">
    <article class="focal-card frosted-card tech-corners focal-today">
      <div class="focal-top">
        <span class="focal-badge">{$i18n.todayFocus} <span class="badge-date">· {todayUsage.label || $i18n.todayLabel}</span></span>
        <div class="badge-right">
          {#if todayDeltaPct !== null}
            <span class="delta-chip" class:up={todayDeltaPct > 0} class:down={todayDeltaPct < 0}>
              {todayDeltaPct >= 0 ? '↑' : '↓'}{Math.abs(todayDeltaPct).toFixed(0)}%
            </span>
          {/if}
          <span class="cost-chip chip-today">{todayUsage.costUsd > 0 ? formatCurrency(todayUsage.costUsd, $preferences) : zeroCurrencyText}</span>
        </div>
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
      {#if dailyBudgetPct !== null && $preferences.dailyBudgetUsd !== null}
        {@const dailyTone = getBudgetTone(dailyBudgetPct)}
        <div class="budget-guard">
          <div class="budget-meta">
            <span class="budget-status tone-{dailyTone}">
              {dailyBudgetPct >= 100 ? $i18n.budgetExceededLabel : $i18n.budgetUsedLabel(dailyBudgetPct)}
            </span>
            <span class="budget-cap">{formatCurrency(todayUsage.costUsd, $preferences)} / {formatCurrency($preferences.dailyBudgetUsd, $preferences)}</span>
          </div>
          <div class="budget-track">
            <div class="budget-fill tone-{dailyTone}" style="width: {Math.min(100, Math.max(0, dailyBudgetPct))}%"></div>
          </div>
        </div>
      {/if}
      <div class="micro-ruler" aria-hidden="true"></div>
    </article>

    <article class="focal-card frosted-card tech-corners focal-month">
      <div class="focal-top">
        <span class="focal-badge">{$i18n.monthlyCumulative} <span class="badge-date">· {monthlyUsage.label || ''}</span></span>
        <div class="badge-right">
          {#if streakDays >= 2}
            <span class="streak-chip">{$i18n.streakLabel(streakDays)}</span>
          {/if}
          <span class="cost-chip chip-month">{monthlyUsage.costUsd > 0 ? formatCurrency(monthlyUsage.costUsd, $preferences) : zeroCurrencyText}</span>
        </div>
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
            {#if projectedMonthCost !== null}
              <span class="dot">·</span>
              <span class:projected-warn={projectedOverMonthlyBudget}>
                {$i18n.monthProjectionPrefix} {formatCurrency(projectedMonthCost, $preferences)}{#if projectedOverMonthlyBudget} ({$i18n.budgetProjectedOverLabel}){/if}
              </span>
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
      {#if monthlyBudgetPct !== null && $preferences.monthlyBudgetUsd !== null}
        {@const monthTone = getBudgetTone(monthlyBudgetPct)}
        <div class="budget-guard">
          <div class="budget-meta">
            <span class="budget-status tone-{monthTone}">
              {monthlyBudgetPct >= 100 ? $i18n.budgetExceededLabel : $i18n.budgetUsedLabel(monthlyBudgetPct)}
            </span>
            <span class="budget-cap">{formatCurrency(monthlyUsage.costUsd, $preferences)} / {formatCurrency($preferences.monthlyBudgetUsd, $preferences)}</span>
          </div>
          <div class="budget-track">
            <div class="budget-fill tone-{monthTone}" style="width: {Math.min(100, Math.max(0, monthlyBudgetPct))}%"></div>
          </div>
        </div>
      {/if}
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
      <div class="metric-value">{pricing.pricedModelCount > 0 ? formatCurrency(pricing.totalCostUsd, $preferences) : $i18n.costUnavailable}</div>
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
  .badge-right {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    flex-shrink: 0;
  }
  .delta-chip,
  .streak-chip {
    padding: 2px 7px;
    border-radius: 999px;
    font-size: 10px;
    font-family: var(--code-font);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    border: 1px solid var(--surface-line);
    background: var(--surface-subtle);
    color: var(--muted);
  }
  .delta-chip.up {
    color: var(--warm);
    border-color: color-mix(in srgb, var(--warm) 30%, transparent);
    background: color-mix(in srgb, var(--warm) 10%, transparent);
  }
  .delta-chip.down {
    color: var(--emerald-text);
    border-color: color-mix(in srgb, var(--accent-emerald) 30%, transparent);
    background: color-mix(in srgb, var(--accent-emerald) 10%, transparent);
  }
  .projected-warn {
    color: var(--warm);
    font-weight: 500;
  }
  .budget-guard {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding-top: 2px;
  }
  .budget-meta {
    display: flex;
    justify-content: space-between;
    align-items: center;
    font-size: 10.5px;
    font-family: var(--code-font);
    font-variant-numeric: tabular-nums;
  }
  .budget-status.tone-ok { color: var(--accent-text); }
  .budget-status.tone-warn { color: var(--warm); font-weight: 600; }
  .budget-status.tone-over { color: var(--danger); font-weight: 600; }
  .budget-cap { color: var(--muted); }
  .budget-track {
    height: 2.5px;
    border-radius: 999px;
    background: var(--track-bg);
    overflow: hidden;
  }
  .budget-fill {
    height: 100%;
    border-radius: 999px;
    transition: width 0.45s var(--ease-spring);
  }
  .budget-fill.tone-ok { background: var(--accent); }
  .budget-fill.tone-warn { background: var(--warm); }
  .budget-fill.tone-over { background: var(--danger); }
  .streak-chip {
    color: var(--accent-text);
    border-color: color-mix(in srgb, var(--accent) 26%, transparent);
    background: color-mix(in srgb, var(--accent) 10%, transparent);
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
