import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, cleanup, fireEvent } from '@testing-library/svelte';
import App from './App.svelte';
import { dashboardState } from './lib/dashboardStore';
import { setLocale } from './lib/i18n';
import { resetPreferences, setCurrency, setDailyBudgetUsd, setMonthlyBudgetUsd } from './lib/preferencesStore';
import { mockDashboardState } from './test/fixtures/dashboardState.fixture';

describe('App', () => {
  beforeEach(() => {
    setLocale('zh');
    resetPreferences();
    dashboardState.set(null);
  });

  afterEach(() => {
    setLocale('zh');
    resetPreferences();
    cleanup();
  });

  it('renders loading state initially', () => {
    const { getByText } = render(App);
    expect(getByText('正在等待监控面板数据...')).toBeTruthy();
  });

  it('renders overview, sessions, and system tabs and switches between Chinese and English', async () => {
    dashboardState.set(mockDashboardState);
    const { getByRole, getAllByText, getByText } = render(App);

    expect(getAllByText('Antigravity TokenScope').length).toBeGreaterThan(0);

    // Overview tab is active by default
    expect(getByRole('region', { name: /overview hero/i })).toBeTruthy();
    expect(getByRole('region', { name: /analysis canvas/i })).toBeTruthy();
    expect(getByRole('complementary', { name: /operations rail/i })).toBeTruthy();
    expect(getByText('$0.0041')).toBeTruthy();
    expect(getByText(/未匹配 LiteLLM 价格表/i)).toBeTruthy();
    expect(getByText('Token 总消耗量')).toBeTruthy();

    // Switch to Sessions tab
    await fireEvent.click(getByRole('tab', { name: '会话' }));
    expect(getByRole('region', { name: /session deck/i })).toBeTruthy();

    // Switch to System tab
    await fireEvent.click(getByRole('tab', { name: '系统' }));
    expect(getByRole('region', { name: /system status & coverage/i })).toBeTruthy();

    // Switch back to Overview and toggle English
    await fireEvent.click(getByRole('tab', { name: '总览' }));
    await fireEvent.click(getByText('EN'));
    expect(getAllByText('Total Tokens').length).toBeGreaterThanOrEqual(1);
    expect(getByText('Daily Activity Heatmap')).toBeTruthy();
    expect(getByText(/Unpriced in LiteLLM/i)).toBeTruthy();
    expect(getByRole('tab', { name: 'Sessions' })).toBeTruthy();
    expect(getByRole('tab', { name: 'System' })).toBeTruthy();
    await fireEvent.click(getByRole('tab', { name: 'Sessions' }));
    expect(getByText('Total Tokens')).toBeTruthy();
    await fireEvent.click(getByRole('tab', { name: 'Overview' }));

    // Switch back to Chinese
    await fireEvent.click(getByText('中文'));
    expect(getByText('Token 总消耗量')).toBeTruthy();
    expect(getByText('每日活跃热力图')).toBeTruthy();
  });

  it('supports CNY currency formatting, budget guard, model matrix toggle, and keyboard tab shortcuts', async () => {
    const today = new Date();
    const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    dashboardState.set({
      ...mockDashboardState,
      analytics: {
        ...mockDashboardState.analytics,
        activityHeatmap: [
          {
            date: todayStr,
            totalTokens: 1200,
            sessionCount: 2,
            inputTokens: 200,
            outputTokens: 100,
            cacheReadTokens: 800,
            cacheWriteTokens: 50,
            reasoningTokens: 50,
            costUsd: 4.5,
            messageCount: 8
          }
        ],
        workspaceUsage: Array.from({ length: 7 }, (_, i) => ({
          workspaceUri: `file:///ws-${i}`,
          workspaceName: `project-${i}`,
          totalTokens: 1000 * (i + 1),
          costUsd: 1.5 * (i + 1),
          sessionCount: 2,
          topLevelSessionCount: 2,
          subagentSessionCount: 0,
          cacheHitRate: 80,
          lastModifiedMs: Date.now()
        }))
      }
    });

    setCurrency('CNY');
    setDailyBudgetUsd(5);
    setMonthlyBudgetUsd(100);

    const { getByText, getAllByText, getByRole } = render(App);

    // Input-side cache hit rate = 800 / (200 + 800) = 80.0%
    expect(getByText(/缓存命中 80\.0%/)).toBeTruthy();
    // Budget guard bar (4.5 / 5 = 90%)
    expect(getByText('预算 90%')).toBeTruthy();
    // Workspace expand button uses workspace label (not models label)
    expect(getByText('展开全部 7 个工作区')).toBeTruthy();
    // Currency formatted in CNY across KPI & workspace cards
    expect(getAllByText('¥32.63').length).toBeGreaterThanOrEqual(2);

    // Switch ModelUsage to efficiency matrix view
    await fireEvent.click(getByText('矩阵'));
    expect(getByText('有效单价')).toBeTruthy();

    // Open preferences popover and close with Escape
    await fireEvent.click(getByRole('button', { name: /¥ ▾/ }));
    expect(getByRole('dialog', { name: '外观、币种与预算警戒' })).toBeTruthy();
    await fireEvent.keyDown(document, { key: 'Escape' });

    // Keyboard shortcut '2' -> Sessions tab, '3' -> System tab, '1' -> Overview tab
    await fireEvent.keyDown(window, { key: '2' });
    expect(getByRole('region', { name: /session deck/i })).toBeTruthy();
    // Expand first session row to inspect 5-way breakdown & Copy ID button
    await fireEvent.click(getByText('Session 1'));
    expect(getByText('复制 ID')).toBeTruthy();
    await fireEvent.keyDown(window, { key: '3' });
    expect(getByRole('region', { name: /system status & coverage/i })).toBeTruthy();
    await fireEvent.keyDown(window, { key: '1' });
    expect(getByRole('region', { name: /overview hero/i })).toBeTruthy();
  });
});
