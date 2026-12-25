import { App } from '@modelcontextprotocol/ext-apps';
import { get } from 'svelte/store';
import type { DashboardState, SessionQueryParams, SessionQueryResult } from '../../types';
import { dashboardError, dashboardRefreshing, dashboardState } from '../lib/dashboardStore';
import { setHostMessageHandler, setHostSessionHandlers } from '../lib/hostBridge';
import { locale } from '../lib/i18n';
import { applyMcpHostContext } from '../lib/themeBridge';

export type McpAppViewKind = 'dashboard' | 'sidebar';

type FetchMode = 'read' | 'refresh' | 'exportAll' | 'resetCache';

const POLL_INTERVAL_MS = 2000;
const INITIAL_FALLBACK_DELAY_MS = 300;
const MAX_EMPTY_POLL_ATTEMPTS = 60;

function isDashboardState(value: unknown): value is DashboardState {
  if (!value || typeof value !== 'object') {
    return false;
  }
  const candidate = value as Partial<DashboardState>;
  return Boolean(
    candidate.summary &&
      Array.isArray(candidate.sessions) &&
      candidate.analytics
  );
}

function shouldContinuePolling(state: DashboardState): boolean {
  if (state.syncStatus === 'running' || state.exportStatus.status === 'running') {
    return true;
  }
  return state.sessions.length === 0 && !state.lastPollAt;
}

export async function initMcpAppRuntime(view: McpAppViewKind): Promise<App> {
  const entrypointTool =
    view === 'dashboard' ? 'open_token_dashboard' : 'open_token_sidebar';

  const app = new App(
    { name: 'Antigravity TokenScope', version: '1.5.0' },
    {}
  );

  let inFlightRead = false;
  let activeWritePromise: Promise<void> | null = null;
  let activeRefreshCount = 0;
  let requestSeq = 0;
  let lastAppliedSeq = 0;
  let hasReceivedState = false;
  let pollTimer: ReturnType<typeof setTimeout> | null = null;
  let emptyPollCount = 0;

  const formatActionError = (mode: FetchMode, message: string): string => {
    const isEn = get(locale) === 'en';
    return isEn ? `Failed to load data (${mode}): ${message}` : `加载数据失败 (${mode}): ${message}`;
  };

  const formatConnectError = (message: string): string => {
    const isEn = get(locale) === 'en';
    return isEn ? `Failed to connect MCP App host: ${message}` : `无法连接到 MCP App 宿主: ${message}`;
  };

  const clearPollTimer = () => {
    if (pollTimer !== null) {
      clearTimeout(pollTimer);
      pollTimer = null;
    }
  };

  const schedulePollIfNeeded = (state: DashboardState) => {
    clearPollTimer();
    if (!shouldContinuePolling(state)) {
      emptyPollCount = 0;
      return;
    }

    if (emptyPollCount >= MAX_EMPTY_POLL_ATTEMPTS) {
      return;
    }

    emptyPollCount += 1;
    pollTimer = setTimeout(() => {
      void fetchState('read');
    }, POLL_INTERVAL_MS);
  };

  const applyNewState = (state: DashboardState, seq?: number) => {
    if (seq !== undefined) {
      if (seq < lastAppliedSeq) {
        return;
      }
      lastAppliedSeq = seq;
    }
    hasReceivedState = true;
    dashboardError.set(null);
    dashboardState.set(state);
    schedulePollIfNeeded(state);
  };

  const callToolAndApply = async (
    seq: number,
    name: string,
    args: Record<string, unknown>
  ): Promise<void> => {
    const result = await app.callServerTool({
      name,
      arguments: args
    });
    if (result?.isError) {
      const text =
        (result.content?.[0] as { text?: string } | undefined)?.text ??
        `Tool ${name} returned an error.`;
      throw new Error(text);
    }
    if (!isDashboardState(result?.structuredContent)) {
      throw new Error(`Unexpected response format from ${name}.`);
    }
    applyNewState(result.structuredContent, seq);
  };

  const fetchState = async (mode: FetchMode): Promise<void> => {
    if (mode === 'read') {
      if (inFlightRead || activeWritePromise) {
        return;
      }
      inFlightRead = true;
      const seq = ++requestSeq;
      try {
        await callToolAndApply(seq, entrypointTool, {});
      } catch (error) {
        if (seq >= lastAppliedSeq) {
          const message = error instanceof Error ? error.message : String(error);
          console.error(`[TokenMonitorMcpApp] Action ${mode} failed:`, error);
          dashboardError.set(formatActionError(mode, message));
        }
      } finally {
        inFlightRead = false;
      }
      return;
    }

    if (activeWritePromise) {
      await activeWritePromise;
      return;
    }

    clearPollTimer();
    emptyPollCount = 0;
    activeRefreshCount += 1;
    dashboardRefreshing.set(true);

    const runWrite = (async () => {
      const seq = ++requestSeq;
      try {
        if (mode === 'refresh') {
          await callToolAndApply(seq, entrypointTool, { refresh: true });
        } else if (mode === 'exportAll') {
          try {
            await callToolAndApply(seq, 'app_export_all', {});
          } catch {
            const fallbackSeq = ++requestSeq;
            await callToolAndApply(fallbackSeq, entrypointTool, { refresh: true });
          }
        } else {
          await callToolAndApply(seq, 'app_reset_cache', {});
        }
      } catch (error) {
        if (seq >= lastAppliedSeq) {
          const message = error instanceof Error ? error.message : String(error);
          console.error(`[TokenMonitorMcpApp] Action ${mode} failed:`, error);
          dashboardError.set(formatActionError(mode, message));
        }
      } finally {
        activeRefreshCount = Math.max(0, activeRefreshCount - 1);
        if (activeRefreshCount === 0) {
          dashboardRefreshing.set(false);
        }
      }
    })();

    activeWritePromise = runWrite;
    try {
      await runWrite;
    } finally {
      if (activeWritePromise === runWrite) {
        activeWritePromise = null;
      }
    }
  };

  // Register handlers BEFORE connect() so initial tool input/result/context are not missed.
  app.ontoolinput = () => {
    // Keep existing store if already hydrated; initial loading state renders automatically otherwise.
  };

  app.ontoolresult = (result) => {
    if (isDashboardState(result?.structuredContent)) {
      const seq = ++requestSeq;
      applyNewState(result.structuredContent, seq);
      return;
    }
    void fetchState('read');
  };

  app.onhostcontextchanged = (ctx) => {
    applyMcpHostContext(ctx);
  };

  setHostSessionHandlers({
    querySessions: async (params: SessionQueryParams): Promise<SessionQueryResult | null> => {
      try {
        const result = await app.callServerTool({
          name: 'app_list_sessions',
          arguments: params as Record<string, unknown>
        });
        if (result?.isError || !result?.structuredContent) {
          return null;
        }
        return result.structuredContent as unknown as SessionQueryResult;
      } catch {
        return null;
      }
    },
    exportSessions: async (options: { format: 'csv' | 'json'; redacted?: boolean }) => {
      try {
        const result = await app.callServerTool({
          name: 'app_export_sessions',
          arguments: options as Record<string, unknown>
        });
        if (result?.isError || !result?.structuredContent) {
          return null;
        }
        const sc = result.structuredContent as { fileName?: string; mimeType?: string; payload?: string };
        if (typeof sc.fileName === 'string' && typeof sc.mimeType === 'string' && typeof sc.payload === 'string') {
          return { fileName: sc.fileName, mimeType: sc.mimeType, payload: sc.payload };
        }
        return null;
      } catch {
        return null;
      }
    }
  });

  setHostMessageHandler((rawMessage) => {
    if (!rawMessage || typeof rawMessage !== 'object') {
      return;
    }
    const msg = rawMessage as { type?: string };
    switch (msg.type) {
      case 'dashboard/ready':
      case 'sidebar/ready':
        void fetchState('read');
        break;
      case 'dashboard/autoRefresh':
      case 'dashboard/refresh':
      case 'sidebar/refresh':
        void fetchState('refresh');
        break;
      case 'dashboard/exportAll':
        void fetchState('exportAll');
        break;
      case 'dashboard/resetCache':
        void fetchState('resetCache');
        break;
      case 'sidebar/openDashboard':
      case 'sidebar/openSession':
        void app.callServerTool({ name: 'open_token_dashboard', arguments: {} }).catch(() => {});
        break;
    }
  });

  try {
    await app.connect();
    applyMcpHostContext(app.getHostContext());

    // Wait briefly for host-pushed ontoolresult; if host opens a view without pushing result, fetch via entrypointTool.
    await new Promise((resolve) => setTimeout(resolve, INITIAL_FALLBACK_DELAY_MS));
    if (!hasReceivedState) {
      await fetchState('read');
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error('[TokenMonitorMcpApp] Failed to connect MCP App host:', error);
    dashboardError.set(formatConnectError(message));
  }

  return app;
}
