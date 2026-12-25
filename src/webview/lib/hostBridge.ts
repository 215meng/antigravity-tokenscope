import type { SessionQueryParams, SessionQueryResult } from '../../types';

export type HostMessageHandler = (message: unknown) => void | Promise<void>;
export type HostSessionQueryHandler = (params: SessionQueryParams) => Promise<SessionQueryResult | null>;
export type HostSessionExportHandler = (options: { format: 'csv' | 'json'; redacted?: boolean }) => Promise<{
  fileName: string;
  mimeType: string;
  payload: string;
} | null>;

let activeHandler: HostMessageHandler | null = null;
let activeQueryHandler: HostSessionQueryHandler | null = null;
let activeExportHandler: HostSessionExportHandler | null = null;

export function setHostMessageHandler(handler: HostMessageHandler | null): void {
  activeHandler = handler;
}

export function setHostSessionHandlers(handlers: {
  querySessions?: HostSessionQueryHandler | null;
  exportSessions?: HostSessionExportHandler | null;
}): void {
  activeQueryHandler = handlers.querySessions ?? null;
  activeExportHandler = handlers.exportSessions ?? null;
}

export function hasHostSessionQuery(): boolean {
  return activeQueryHandler !== null;
}

export async function queryHostSessions(params: SessionQueryParams): Promise<SessionQueryResult | null> {
  if (!activeQueryHandler) {
    return null;
  }
  return activeQueryHandler(params);
}

export async function exportHostSessions(options: { format: 'csv' | 'json'; redacted?: boolean }): Promise<{
  fileName: string;
  mimeType: string;
  payload: string;
} | null> {
  if (!activeExportHandler) {
    return null;
  }
  return activeExportHandler(options);
}

export function dispatchHostMessage(message: unknown): boolean {
  if (!activeHandler) {
    return false;
  }

  void activeHandler(message);
  return true;
}
