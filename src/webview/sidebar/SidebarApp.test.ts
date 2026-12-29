import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, fireEvent, within } from '@testing-library/svelte';
import { get } from 'svelte/store';
import SidebarApp from './SidebarApp.svelte';
import { formatModelDisplayName } from '../../modelAliases';
import { dashboardState } from '../lib/dashboardStore';
import { setLocale } from '../lib/i18n';
import { resetPreferences, setDailyBudgetUsd, setMonthlyBudgetUsd } from '../lib/preferencesStore';
import { setThemePreference, themePreference } from '../lib/themeBridge';
import { sidebarApi } from './sidebarApi';
import { mockDashboardState } from '../test/fixtures/dashboardState.fixture';
import type { DashboardState } from '../../types';

function formatLocalDate(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function buildRichSidebarState(now: Date): DashboardState {
  const todayStr = formatLocalDate(now);
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  const yesterdayStr = formatLocalDate(yesterday);
  const earlierInMonth = new Date(now.getFullYear(), now.getMonth(), Math.max(1, now.getDate() - 2));
  const earlierStr = formatLocalDate(earlierInMonth);

  const heatmap = [
    ...(earlierStr !== yesterdayStr && earlierStr !== todayStr
      ? [{
          date: earlierStr,
          totalTokens: 5000,
          sessionCount: 1,
          inputTokens: 1000,
          outputTokens: 500,
          cacheReadTokens: 3000,
          cacheWriteTokens: 200,
          reasoningTokens: 300,
          costUsd: 1.5,
          messageCount: 10
        }]
      : []),
    {
      date: yesterdayStr,
      totalTokens: 1000,
      sessionCount: 1,
      inputTokens: 400,
      outputTokens: 200,
      cacheReadTokens: 400,
      cacheWriteTokens: 0,
      reasoningTokens: 0,
      costUsd: 1.0,
      messageCount: 5
    },
    {
      date: todayStr,
      totalTokens: 2000,
      sessionCount: 2,
      inputTokens: 200,
      outputTokens: 300,
      cacheReadTokens: 800,
      cacheWriteTokens: 500,
      reasoningTokens: 200,
      costUsd: 2.0,
      messageCount: 8
    }
  ];

  return {
    ...mockDashboardState,
    sessions: [
      {
        ...mockDashboardState.sessions[0],
        lastModifiedMs: now.getTime() - 60_000,
        costUsd: 1.25,
        primaryModel: 'claude-sonnet-4-5',
        models: ['claude-sonnet-4-5'],
        workspaceUri: 'file:///e:/py/antigravity/plugin',
        workspaceName: 'plugin',
        latest: {
          inputTokens: 200,
          outputTokens: 150,
          cacheReadTokens: 800,
          cacheWriteTokens: 100,
          reasoningTokens: 50,
          totalTokens: 1300
        }
      },
      mockDashboardState.sessions[1]
    ],
    pricing: {
      ...mockDashboardState.pricing,
      totalCostUsd: 4.5,
      pricedModelCount: 1
    },
    analytics: {
      ...mockDashboardState.analytics,
      activityHeatmap: heatmap,
      modelUsage: [
        {
          model: 'claude-sonnet-4-5',
          totalTokens: 3000,
          sessionCount: 2,
          costUsd: 4.5,
          pricingStatus: 'priced',
          estimatedCacheSavingsUsd: 1.8
        }
      ],
      workspaceUsage: [
        {
          workspaceUri: 'file:///e:/py/ws-alpha',
          workspaceName: 'ws-alpha',
          totalTokens: 20000,
          costUsd: 3.2,
          sessionCount: 4,
          topLevelSessionCount: 3,
          subagentSessionCount: 1,
          cacheHitRate: 82.4,
          lastModifiedMs: now.getTime()
        },
        {
          workspaceUri: 'file:///e:/py/ws-beta',
          workspaceName: 'ws-beta',
          totalTokens: 12000,
          costUsd: 1.5,
          sessionCount: 2,
          topLevelSessionCount: 2,
          subagentSessionCount: 0,
          cacheHitRate: 64.1,
          lastModifiedMs: now.getTime() - 1000
        },
        {
          workspaceUri: 'file:///e:/py/ws-gamma',
          workspaceName: 'ws-gamma',
          totalTokens: 8000,
          costUsd: 0.9,
          sessionCount: 1,
          topLevelSessionCount: 1,
          subagentSessionCount: 0,
          cacheHitRate: 51.0,
          lastModifiedMs: now.getTime() - 2000
        },
        {
          workspaceUri: 'file:///e:/py/ws-delta',
          workspaceName: 'ws-delta',
          totalTokens: 1000,
          costUsd: 0.1,
          sessionCount: 1,
          topLevelSessionCount: 1,
          subagentSessionCount: 0,
          cacheHitRate: 10.0,
          lastModifiedMs: now.getTime() - 3000
        }
      ]
    }
  };
}

describe('SidebarApp', () => {
  beforeEach(() => {
    setLocale('zh');
    resetPreferences();
    setThemePreference('auto');
    dashboardState.set(null);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    cleanup();
  });

  it('renders loading state initially', () => {
    const { getByText } = render(SidebarApp);
    expect(getByText('正在加载 Token 数据...')).toBeTruthy();
  });

  it('renders sidebar shell with all sections when state is provided', () => {
    dashboardState.set(mockDashboardState);
    const { getByText, getAllByText, container } = render(SidebarApp);

    // Header
    expect(getByText('Token 用量简报')).toBeTruthy();

    // KPI section
    expect(getByText(/本月累计/)).toBeTruthy();
    expect(getAllByText(/今日/).length).toBe(2);
    expect(getByText('Token 总消耗量')).toBeTruthy();
    expect(getByText('活跃会话')).toBeTruthy();
    expect(getByText('消息数')).toBeTruthy();
    expect(getByText('预估成本')).toBeTruthy();

    // Token Breakdown section
    expect(getByText('Token 构成细分')).toBeTruthy();
    expect(getByText('输入')).toBeTruthy();
    expect(getByText('输出')).toBeTruthy();

    // Model Usage section
    expect(getByText('模型使用分布')).toBeTruthy();
    expect(getByText('mock-model')).toBeTruthy();

    // Heatmap section
    expect(getByText('最近 30 天')).toBeTruthy();

    // Session List section
    expect(getByText('最近活跃会话')).toBeTruthy();
    expect(getByText('Session 1')).toBeTruthy();

    // Sync Status section
    expect(getByText('运行状态')).toBeTruthy();

    // Verify sidebar-specific structure
    const shell = container.querySelector('.sidebar-shell');
    expect(shell).toBeTruthy();
    const header = container.querySelector('.sidebar-header');
    expect(header).toBeTruthy();
    // Workspace section stays hidden when workspaceUsage is absent
    expect(container.querySelector('.workspace-usage')).toBeNull();
  });

  it('shows active session count in session header', () => {
    dashboardState.set(mockDashboardState);
    const { getByText } = render(SidebarApp);
    expect(getByText('1 活跃')).toBeTruthy();
  });

  it('displays cost when pricing is available', () => {
    dashboardState.set(mockDashboardState);
    const { getByText } = render(SidebarApp);
    // mockDashboardState has pricing.totalCostUsd = 0.0041
    expect(getByText('$0.0041')).toBeTruthy();
  });

  it('shows estimated session indicator', () => {
    dashboardState.set(mockDashboardState);
    const { getByText } = render(SidebarApp);
    // mockDashboardState has 1 estimated session
    expect(getByText(/1 个估算/)).toBeTruthy();
  });

  it('shows archived sessions info', () => {
    dashboardState.set(mockDashboardState);
    const { getByText } = render(SidebarApp);
    expect(getByText(/1 个归档/)).toBeTruthy();
  });

  it('cycles theme preference and toggles currency from header controls', async () => {
    dashboardState.set(buildRichSidebarState(new Date()));
    const { getByRole, getAllByText } = render(SidebarApp);

    const themeBtn = getByRole('button', { name: /切换主题/ });
    expect(get(themePreference)).toBe('auto');
    await fireEvent.click(themeBtn);
    expect(get(themePreference)).toBe('light');
    await fireEvent.click(themeBtn);
    expect(get(themePreference)).toBe('dark');
    await fireEvent.click(themeBtn);
    expect(get(themePreference)).toBe('auto');

    // Default USD -> toggle to CNY ($4.50 * 7.25 = ¥32.63)
    expect(getAllByText('$4.50').length).toBeGreaterThanOrEqual(2);
    const currencyBtn = getByRole('button', { name: /计价币种/ });
    await fireEvent.click(currencyBtn);
    expect(getAllByText('¥32.63').length).toBeGreaterThanOrEqual(2);
  });

  it('renders today delta, cache savings, optional budget bars, and updates TTL on 15s timer', async () => {
    vi.useFakeTimers();
    const baseNow = new Date(2026, 11, 15, 12, 0, 0);
    vi.setSystemTime(baseNow);

    dashboardState.set(buildRichSidebarState(baseNow));
    const { getByText, queryByText, container } = render(SidebarApp);

    // Today vs yesterday: 2000 vs 1000 => +100%
    expect(getByText('↑100%')).toBeTruthy();
    // Cache savings row
    expect(getByText('缓存省下')).toBeTruthy();
    expect(getByText('$1.80')).toBeTruthy();
    // Budgets hidden by default
    expect(container.querySelector('.budget-block')).toBeNull();

    // Enable daily & monthly budgets
    setDailyBudgetUsd(1.5); // today $2.00 -> exceeded
    setMonthlyBudgetUsd(10); // month $4.50 -> 45%
    await vi.advanceTimersByTimeAsync(0);
    expect(getByText('已超预算')).toBeTruthy();
    expect(getByText('预算 45%')).toBeTruthy();

    // TTL starts warm (<3m, lastModifiedMs is 1m ago)
    expect(getByText(/缓存热 <3m/)).toBeTruthy();

    // Advance 2m15s -> 3m15s elapsed => cooling 3-5m
    await vi.advanceTimersByTimeAsync(135_000);
    expect(queryByText(/缓存热 <3m/)).toBeNull();
    expect(getByText(/将过期 3-5m/)).toBeTruthy();

    // Advance another 2m -> 5m15s elapsed => cold >5m
    await vi.advanceTimersByTimeAsync(120_000);
    expect(getByText(/已冷 >5m/)).toBeTruthy();
  });

  it('shows input-side cache hit badge and toggles today/month in SidebarTokenMix', async () => {
    vi.useFakeTimers();
    const now = new Date(2026, 11, 15, 12, 0, 0);
    vi.setSystemTime(now);
    dashboardState.set(buildRichSidebarState(now));
    const { getByText, getByRole } = render(SidebarApp);

    // Today input=200, cacheRead=800 => 800 / (200 + 800) = 80.0%
    const hitBadge = getByText('缓存命中 80.0%');
    expect(hitBadge.getAttribute('title')).toContain('Cache Read');

    // Switch to month: input=1000+400+200=1600, cacheRead=3000+400+800=4200 => 4200 / 5800 = 72.4%
    const monthBtn = getByRole('button', { name: '本月' });
    await fireEvent.click(monthBtn);
    expect(getByText('缓存命中 72.4%')).toBeTruthy();
  });

  it('renders Top 3 workspaces only when workspaceUsage is present', () => {
    const now = new Date(2026, 11, 15, 12, 0, 0);
    dashboardState.set(buildRichSidebarState(now));
    const { getByText, queryByText } = render(SidebarApp);

    expect(getByText('项目工作区 Top')).toBeTruthy();
    expect(getByText('ws-alpha')).toBeTruthy();
    expect(getByText('ws-beta')).toBeTruthy();
    expect(getByText('ws-gamma')).toBeTruthy();
    expect(queryByText('ws-delta')).toBeNull();
    expect(getByText('82%')).toBeTruthy();
    expect(getByText('$3.20')).toBeTruthy();
  });

  it('expands session accordion detail card inline and opens dashboard via explicit button', async () => {
    const postSpy = vi.spyOn(sidebarApi, 'postMessage');
    const now = new Date();
    dashboardState.set(buildRichSidebarState(now));
    const { getByText, queryByText, container } = render(SidebarApp);

    // Cost shown on session row
    expect(getByText('$1.25')).toBeTruthy();

    // Clicking session row expands inline card without immediately firing openSession
    const sessionBtn = getByText('Session 1').closest('button')!;
    await fireEvent.click(sessionBtn);
    expect(postSpy).not.toHaveBeenCalledWith({ type: 'sidebar/openSession', sessionId: 'session-1' });

    // Inline detail card shows 5-dim tokens, model, hit rate (800/(200+800)=80.0%), workspace, and open button
    const detailCard = container.querySelector('.session-detail-card') as HTMLElement;
    expect(detailCard).toBeTruthy();
    const detail = within(detailCard);
    expect(detail.getByText('缓存命中 (Cache Read)')).toBeTruthy();
    expect(detail.getByText('缓存写入 (Cache Write)')).toBeTruthy();
    expect(detail.getByText(formatModelDisplayName('claude-sonnet-4-5'))).toBeTruthy();
    expect(detail.getByText('80.0%')).toBeTruthy();
    expect(detail.getByText('plugin')).toBeTruthy();

    const openBtn = detail.getByText('在大屏打开');
    await fireEvent.click(openBtn);
    expect(postSpy).toHaveBeenCalledWith({ type: 'sidebar/openSession', sessionId: 'session-1' });

    // Clicking session row again collapses detail card
    await fireEvent.click(sessionBtn);
    expect(queryByText('在大屏打开')).toBeNull();
  });
});
