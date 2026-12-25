import type { DashboardState } from '../../types';
import { exportHostSessions } from './hostBridge';

function escapeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildDailyCsv(state: DashboardState): string {
  const header = [
    'date',
    'totalTokens',
    'inputTokens',
    'outputTokens',
    'cacheReadTokens',
    'cacheWriteTokens',
    'reasoningTokens',
    'costUsd',
    'sessionCount',
    'messageCount'
  ];
  const rows = state.analytics.activityHeatmap.map((bin) => [
    bin.date,
    bin.totalTokens,
    bin.inputTokens,
    bin.outputTokens,
    bin.cacheReadTokens,
    bin.cacheWriteTokens,
    bin.reasoningTokens,
    bin.costUsd.toFixed(6),
    bin.sessionCount,
    bin.messageCount
  ].map(escapeCsvCell).join(','));

  return `\uFEFF${[header.join(','), ...rows].join('\r\n')}\r\n`;
}

export function buildSessionsCsv(state: DashboardState): string {
  const header = [
    'sessionId',
    'label',
    'status',
    'mode',
    'source',
    'messageCount',
    'inputTokens',
    'outputTokens',
    'cacheReadTokens',
    'cacheWriteTokens',
    'reasoningTokens',
    'totalTokens',
    'lastModifiedIso'
  ];
  const rows = state.sessions.map((s) => [
    s.sessionId,
    s.label,
    s.status,
    s.mode,
    s.source,
    s.messageCount,
    s.latest.inputTokens,
    s.latest.outputTokens,
    s.latest.cacheReadTokens,
    s.latest.cacheWriteTokens,
    s.latest.reasoningTokens,
    s.latest.totalTokens,
    s.lastModifiedMs > 0 ? new Date(s.lastModifiedMs).toISOString() : ''
  ].map(escapeCsvCell).join(','));

  return `\uFEFF${[header.join(','), ...rows].join('\r\n')}\r\n`;
}

export function buildTelemetryJson(state: DashboardState): string {
  return JSON.stringify({
    exportedAt: new Date().toISOString(),
    summary: state.summary,
    pricing: state.pricing,
    models: state.analytics.modelUsage,
    workspaces: state.analytics.workspaceUsage,
    daily: state.analytics.activityHeatmap,
    sessionsLoadedCount: state.sessions.length,
    sessions: state.sessions
  }, null, 2);
}

export function buildRedactedTelemetryJson(state: DashboardState): string {
  return JSON.stringify({
    exportedAt: new Date().toISOString(),
    redacted: true,
    summary: state.summary,
    pricing: state.pricing,
    models: state.analytics.modelUsage,
    daily: state.analytics.activityHeatmap,
    sessionsLoadedCount: state.sessions.length,
    sessions: state.sessions.map((s) => ({
      sessionId: `${s.sessionId.slice(0, 8)}***`,
      label: s.isSubagent ? '[redacted subagent]' : '[redacted session]',
      status: s.status,
      mode: s.mode,
      source: s.source,
      primaryModel: s.primaryModel,
      messageCount: s.messageCount,
      latest: s.latest,
      cacheHitRate: s.cacheHitRate,
      costUsd: s.costUsd,
      lastModifiedMs: s.lastModifiedMs
    }))
  }, null, 2);
}

export function triggerFileDownload(fileName: string, content: string, mimeType: string): boolean {
  try {
    if (typeof document === 'undefined' || typeof Blob === 'undefined' || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
      return false;
    }
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return true;
  } catch {
    return false;
  }
}

export function exportDashboardCsv(state: DashboardState): boolean {
  const dateStamp = new Date().toISOString().slice(0, 10);
  return triggerFileDownload(
    `tokenscope-daily-${dateStamp}.csv`,
    buildDailyCsv(state),
    'text/csv;charset=utf-8'
  );
}

export async function exportDashboardSessionsCsv(state: DashboardState): Promise<boolean> {
  const remote = await exportHostSessions({ format: 'csv', redacted: false });
  if (remote) {
    return triggerFileDownload(remote.fileName, remote.payload, remote.mimeType);
  }
  const dateStamp = new Date().toISOString().slice(0, 10);
  return triggerFileDownload(
    `tokenscope-sessions-${dateStamp}.csv`,
    buildSessionsCsv(state),
    'text/csv;charset=utf-8'
  );
}

export async function exportDashboardJson(state: DashboardState): Promise<boolean> {
  const remote = await exportHostSessions({ format: 'json', redacted: false });
  if (remote) {
    return triggerFileDownload(remote.fileName, remote.payload, remote.mimeType);
  }
  const dateStamp = new Date().toISOString().slice(0, 10);
  return triggerFileDownload(
    `tokenscope-report-${dateStamp}.json`,
    buildTelemetryJson(state),
    'application/json;charset=utf-8'
  );
}

export async function exportDashboardRedactedJson(state: DashboardState): Promise<boolean> {
  const remote = await exportHostSessions({ format: 'json', redacted: true });
  if (remote) {
    return triggerFileDownload(remote.fileName, remote.payload, remote.mimeType);
  }
  const dateStamp = new Date().toISOString().slice(0, 10);
  return triggerFileDownload(
    `tokenscope-report-${dateStamp}-redacted.json`,
    buildRedactedTelemetryJson(state),
    'application/json;charset=utf-8'
  );
}
