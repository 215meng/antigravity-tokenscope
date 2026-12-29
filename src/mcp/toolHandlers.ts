import { buildCompactUsageSummary, formatLocalDateKey, formatUsageSummaryText } from '../core/usageSummary';
import type { DashboardState, SessionQueryParams, SessionQueryResult } from '../types';

export interface McpMonitorController {
  getDashboardState(): DashboardState;
  exportNow(options: { force: boolean; refreshAfter: boolean; forceRefresh?: boolean }): Promise<number>;
  resetCache(): Promise<number>;
  querySessions?(params?: SessionQueryParams): SessionQueryResult;
}

export type McpToolResponse = {
  content: Array<{ type: 'text'; text: string }>;
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
};

type RefreshArgs = {
  refresh?: boolean;
};

type SummaryArgs = {
  period?: 'today' | 'month' | 'all';
  refresh?: boolean;
};

const MAX_TRAJECTORY_SAFE_BYTES = 700 * 1024;
const DEFAULT_MAX_VIEW_SESSIONS = 150;
const MAX_BOUNDED_CACHE_ENTRIES = 8;

const boundedStateCache = new WeakMap<DashboardState['sessions'], Map<string, DashboardState>>();

export function buildBoundedDashboardState(
  state: DashboardState,
  maxSessions = DEFAULT_MAX_VIEW_SESSIONS
): DashboardState {
  const heatmap = state.analytics?.activityHeatmap;
  const heatmapLastDate = heatmap && heatmap.length > 0 ? heatmap[heatmap.length - 1]?.date ?? '' : '';
  const cacheKey = JSON.stringify([
    maxSessions,
    state.rootPath,
    state.config.useRpcExport,
    state.config.exportStepsJsonl,
    state.config.pollIntervalMs,
    state.lastPollAt ?? '',
    state.syncStatus,
    state.syncMessage,
    state.exportStatus.status,
    state.exportStatus.lastExportAt ?? '',
    state.exportStatus.lastExportedCount,
    state.exportStatus.message,
    heatmapLastDate,
    state.summary.sessionCount,
    state.summary.activeSessionCount,
    state.summary.archivedSessionCount,
    state.summary.messageCount,
    state.summary.changedSessionCount,
    state.summary.totalTokens,
    state.summary.estimatedSessionCount,
    state.pricing.status,
    state.pricing.totalCostUsd,
    state.pricing.pricedModelCount,
    state.pricing.unpricedModelCount,
    state.pricing.lastUpdatedAt ?? '',
    state.pricing.message,
    state.diagnostics?.stateFileBytes ?? 0,
    state.diagnostics?.dedupIndexBytes ?? 0,
    state.diagnostics?.titleCoveragePct ?? 0,
    state.analytics.workspaceUsage?.length ?? 0,
    state.sessions.length
  ]);

  let sessionCache = boundedStateCache.get(state.sessions);
  const cached = sessionCache?.get(cacheKey);
  if (cached) {
    return cached;
  }

  let limit = Math.min(state.sessions.length, maxSessions);
  let candidate: DashboardState = {
    ...state,
    sessions: state.sessions.slice(0, limit)
  };

  while (limit > 0 && Buffer.byteLength(JSON.stringify(candidate), 'utf8') > MAX_TRAJECTORY_SAFE_BYTES) {
    limit = limit > 20 ? Math.floor(limit / 2) : 0;
    candidate = {
      ...state,
      sessions: state.sessions.slice(0, limit)
    };
  }

  if (!sessionCache) {
    sessionCache = new Map<string, DashboardState>();
    boundedStateCache.set(state.sessions, sessionCache);
  }
  if (sessionCache.size >= MAX_BOUNDED_CACHE_ENTRIES) {
    const oldestKey = sessionCache.keys().next().value;
    if (oldestKey !== undefined) {
      sessionCache.delete(oldestKey);
    }
  }
  sessionCache.set(cacheKey, candidate);
  return candidate;
}

async function maybeRefresh(
  controller: McpMonitorController,
  refresh?: boolean
): Promise<void> {
  if (refresh) {
    await controller.exportNow({ force: false, refreshAfter: true, forceRefresh: true });
  }
}

export async function handleOpenViewTool(
  controller: McpMonitorController,
  _view: 'dashboard' | 'sidebar',
  args: RefreshArgs = {}
): Promise<McpToolResponse> {
  await maybeRefresh(controller, args.refresh);
  const state = controller.getDashboardState();
  const boundedState = buildBoundedDashboardState(state);
  const text = formatUsageSummaryText(state, 'month');

  return {
    content: [{ type: 'text', text }],
    structuredContent: boundedState as unknown as Record<string, unknown>
  };
}

export async function handleGetUsageSummaryTool(
  controller: McpMonitorController,
  args: SummaryArgs = {}
): Promise<McpToolResponse> {
  await maybeRefresh(controller, args.refresh);
  const period = args.period ?? 'month';
  const state = controller.getDashboardState();
  const summary = buildCompactUsageSummary(state);
  const text = formatUsageSummaryText(state, period);

  return {
    content: [{ type: 'text', text }],
    structuredContent: {
      period,
      summary
    }
  };
}

export async function handleAppGetDashboardState(
  controller: McpMonitorController
): Promise<McpToolResponse> {
  const state = controller.getDashboardState();
  return {
    content: [
      {
        type: 'text',
        text: `Loaded ${state.summary.sessionCount} sessions (${state.summary.totalTokens} total tokens).`
      }
    ],
    structuredContent: buildBoundedDashboardState(state) as unknown as Record<string, unknown>
  };
}

export async function handleAppRefreshNow(
  controller: McpMonitorController
): Promise<McpToolResponse> {
  const exportedCount = await controller.exportNow({ force: false, refreshAfter: true, forceRefresh: true });
  const state = controller.getDashboardState();
  return {
    content: [
      {
        type: 'text',
        text: `Refreshed dashboard state (${exportedCount} session(s) exported).`
      }
    ],
    structuredContent: buildBoundedDashboardState(state) as unknown as Record<string, unknown>
  };
}

export async function handleAppExportAll(
  controller: McpMonitorController
): Promise<McpToolResponse> {
  const exportedCount = await controller.exportNow({ force: true, refreshAfter: true });
  const state = controller.getDashboardState();
  return {
    content: [
      {
        type: 'text',
        text: `Full export completed (${exportedCount} session(s) exported).`
      }
    ],
    structuredContent: buildBoundedDashboardState(state) as unknown as Record<string, unknown>
  };
}

export async function handleAppResetCache(
  controller: McpMonitorController
): Promise<McpToolResponse> {
  const clearedCount = await controller.resetCache();
  const state = controller.getDashboardState();
  return {
    content: [
      {
        type: 'text',
        text: `Reset cache complete (${clearedCount} session cache(s) cleared).`
      }
    ],
    structuredContent: buildBoundedDashboardState(state) as unknown as Record<string, unknown>
  };
}

function fallbackQuerySessions(state: DashboardState, params: SessionQueryParams = {}): SessionQueryResult {
  const all = state.sessions;
  const query = (params.query ?? '').trim().toLowerCase();
  const filter = params.filter ?? 'all';
  const viewMode = params.viewMode ?? 'flat';
  const workspace = (params.workspace ?? '').trim().toLowerCase();
  const model = (params.model ?? '').trim().toLowerCase();
  const dateFilter = (params.date ?? '').trim();
  const hideSubagents = params.hideSubagents === true || viewMode === 'grouped';
  const sortKey = params.sortKey ?? 'recent';
  const sortDesc = params.sortDesc !== false;
  const pageSize = Math.max(1, Math.min(100, Math.trunc(params.pageSize ?? 20)));

  const wsCounts = new Map<string, { name: string; count: number }>();
  const modelCounts = new Map<string, number>();
  for (const s of all) {
    if (s.workspaceUri && s.workspaceName) {
      const prev = wsCounts.get(s.workspaceUri) ?? { name: s.workspaceName, count: 0 };
      prev.count += 1;
      wsCounts.set(s.workspaceUri, prev);
    }
    for (const m of (s.models ?? (s.primaryModel ? [s.primaryModel] : []))) {
      modelCounts.set(m, (modelCounts.get(m) ?? 0) + 1);
    }
  }

  const filtered = all.filter((s) => {
    if (filter === 'active' && s.status !== 'active') return false;
    if (filter === 'archived' && s.status !== 'archived') return false;
    if (filter === 'reported' && s.mode !== 'reported') return false;
    if (filter === 'estimated' && s.mode !== 'estimated') return false;
    if (hideSubagents && s.isSubagent) return false;
    if (dateFilter) {
      if (s.activeDates && s.activeDates.length > 0) {
        if (!s.activeDates.includes(dateFilter)) return false;
      } else if (s.lastModifiedMs > 0) {
        if (formatLocalDateKey(new Date(s.lastModifiedMs)) !== dateFilter) return false;
      } else {
        return false;
      }
    }
    if (workspace) {
      if (workspace === '__none__') {
        if (s.workspaceUri) return false;
      } else if ((s.workspaceUri ?? '').toLowerCase() !== workspace) {
        return false;
      }
    }
    if (model) {
      const list = s.models ?? (s.primaryModel ? [s.primaryModel] : []);
      if (!list.some((m) => m.toLowerCase() === model)) return false;
    }
    if (query) {
      const text = [
        s.label,
        s.sessionId,
        s.workspaceName ?? '',
        s.primaryModel ?? '',
        ...(s.models ?? [])
      ].join(' ').toLowerCase();
      if (!text.includes(query)) return false;
    }
    return true;
  });

  const useRollup = viewMode === 'grouped';
  const sorted = [...filtered].sort((a, b) => {
    let diff = 0;
    if (sortKey === 'total') {
      const va = useRollup ? (a.rollupTokens ?? a.latest.totalTokens) : a.latest.totalTokens;
      const vb = useRollup ? (b.rollupTokens ?? b.latest.totalTokens) : b.latest.totalTokens;
      diff = va - vb;
    } else if (sortKey === 'cost') {
      const va = useRollup ? (a.rollupCostUsd ?? a.costUsd ?? 0) : (a.costUsd ?? 0);
      const vb = useRollup ? (b.rollupCostUsd ?? b.costUsd ?? 0) : (b.costUsd ?? 0);
      diff = va - vb;
    } else if (sortKey === 'messages') {
      diff = a.messageCount - b.messageCount;
    } else if (sortKey === 'delta') {
      diff = a.latestDelta.totalTokens - b.latestDelta.totalTokens;
    } else if (sortKey === 'cacheHit') {
      diff = (a.cacheHitRate ?? -1) - (b.cacheHitRate ?? -1);
    } else {
      diff = a.lastModifiedMs - b.lastModifiedMs;
    }
    return sortDesc ? -diff : diff;
  });

  const totalFiltered = sorted.length;
  const totalPages = Math.max(1, Math.ceil(totalFiltered / pageSize));
  const page = Math.max(1, Math.min(totalPages, Math.trunc(params.page ?? 1)));
  const start = (page - 1) * pageSize;

  return {
    items: sorted.slice(start, start + pageSize),
    totalFiltered,
    totalSessions: all.length,
    page,
    pageSize,
    workspaceOptions: Array.from(wsCounts.entries())
      .map(([uri, meta]) => ({ uri, name: meta.name, count: meta.count }))
      .sort((a, b) => b.count - a.count),
    modelOptions: Array.from(modelCounts.entries())
      .map(([m, count]) => ({ model: m, count }))
      .sort((a, b) => b.count - a.count)
  };
}

function escapeCsvCell(value: unknown): string {
  let str = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export async function handleAppListSessions(
  controller: McpMonitorController,
  args: SessionQueryParams = {}
): Promise<McpToolResponse> {
  const result = controller.querySessions
    ? controller.querySessions(args)
    : fallbackQuerySessions(controller.getDashboardState(), args);

  return {
    content: [
      {
        type: 'text',
        text: `Returned ${result.items.length} of ${result.totalFiltered} matching session(s) (page ${result.page}).`
      }
    ],
    structuredContent: result as unknown as Record<string, unknown>
  };
}

export async function handleAppExportSessions(
  controller: McpMonitorController,
  args: { format?: 'csv' | 'json'; redacted?: boolean } = {}
): Promise<McpToolResponse> {
  const format = args.format === 'json' ? 'json' : 'csv';
  const redacted = args.redacted === true;
  const state = controller.getDashboardState();
  const rows = state.sessions.map((s) => ({
    sessionId: redacted ? `${s.sessionId.slice(0, 8)}***` : s.sessionId,
    label: redacted ? (s.isSubagent ? '[redacted subagent]' : '[redacted session]') : s.label,
    workspace: redacted ? (s.workspaceName ? '[workspace]' : '') : (s.workspaceName ?? ''),
    isSubagent: s.isSubagent ? 'true' : 'false',
    primaryModel: s.primaryModel ?? '',
    status: s.status,
    mode: s.mode,
    source: s.source,
    messageCount: s.messageCount,
    inputTokens: s.latest.inputTokens,
    outputTokens: s.latest.outputTokens,
    cacheReadTokens: s.latest.cacheReadTokens,
    cacheWriteTokens: s.latest.cacheWriteTokens,
    reasoningTokens: s.latest.reasoningTokens,
    totalTokens: s.latest.totalTokens,
    cacheHitRatePct: s.cacheHitRate ?? 0,
    costUsd: (s.costUsd ?? 0).toFixed(6),
    lastModifiedIso: s.lastModifiedMs > 0 ? new Date(s.lastModifiedMs).toISOString() : ''
  }));

  const localDateTag = formatLocalDateKey(new Date());

  if (format === 'json') {
    const payload = JSON.stringify({
      exportedAt: new Date().toISOString(),
      redacted,
      summary: state.summary,
      pricing: state.pricing,
      models: state.analytics.modelUsage,
      workspaces: redacted ? undefined : state.analytics.workspaceUsage,
      daily: state.analytics.activityHeatmap,
      sessionsTotal: rows.length,
      sessions: rows
    }, null, 2);
    return {
      content: [{ type: 'text', text: `Exported ${rows.length} sessions as JSON${redacted ? ' (redacted)' : ''}.` }],
      structuredContent: {
        format: 'json',
        redacted,
        fileName: `tokenscope-report-${localDateTag}${redacted ? '-redacted' : ''}.json`,
        mimeType: 'application/json;charset=utf-8',
        payload
      }
    };
  }

  const header = [
    'sessionId', 'label', 'workspace', 'isSubagent', 'primaryModel', 'status', 'mode', 'source',
    'messageCount', 'inputTokens', 'outputTokens', 'cacheReadTokens', 'cacheWriteTokens',
    'reasoningTokens', 'totalTokens', 'cacheHitRatePct', 'costUsd', 'lastModifiedIso'
  ];
  const csvLines = rows.map((row) => header.map((col) => escapeCsvCell((row as Record<string, unknown>)[col])).join(','));
  const payload = `\uFEFF${[header.join(','), ...csvLines].join('\r\n')}\r\n`;
  return {
    content: [{ type: 'text', text: `Exported ${rows.length} sessions as CSV${redacted ? ' (redacted)' : ''}.` }],
    structuredContent: {
      format: 'csv',
      redacted,
      fileName: `tokenscope-sessions-${localDateTag}${redacted ? '-redacted' : ''}.csv`,
      mimeType: 'text/csv;charset=utf-8',
      payload
    }
  };
}

export async function dispatchMcpToolCall(
  controller: McpMonitorController,
  name: string,
  rawArgs: Record<string, unknown> | undefined
): Promise<McpToolResponse> {
  const args = rawArgs ?? {};

  switch (name) {
    case 'open_token_dashboard':
      return handleOpenViewTool(controller, 'dashboard', args as RefreshArgs);
    case 'open_token_sidebar':
      return handleOpenViewTool(controller, 'sidebar', args as RefreshArgs);
    case 'get_token_usage_summary':
      return handleGetUsageSummaryTool(controller, args as SummaryArgs);
    case 'app_get_dashboard_state':
      return handleAppGetDashboardState(controller);
    case 'app_list_sessions':
      return handleAppListSessions(controller, args as SessionQueryParams);
    case 'app_export_sessions':
      return handleAppExportSessions(controller, args as { format?: 'csv' | 'json'; redacted?: boolean });
    case 'app_refresh_now':
      return handleAppRefreshNow(controller);
    case 'app_export_all':
      return handleAppExportAll(controller);
    case 'app_reset_cache':
      return handleAppResetCache(controller);
    default:
      return {
        isError: true,
        content: [{ type: 'text', text: `Unknown tool: ${name}` }]
      };
  }
}
