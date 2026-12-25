import * as fs from 'fs';
import * as path from 'path';

export type ConversationSummaryMetadata = {
  conversationId: string;
  title?: string;
  workspaceUri?: string;
  workspaceName?: string;
  projectId?: string;
  agentName?: string;
  parentConversationId?: string;
  nestingDepth: number;
  hostStatus?: string;
  isSubagent: boolean;
};

export type ConversationSummariesIndex = {
  byId: Map<string, ConversationSummaryMetadata>;
  dbAvailable: boolean;
};

type CachedIndex = {
  dbPath: string;
  signature: string;
  index: ConversationSummariesIndex;
};

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

let cachedIndex: CachedIndex | null = null;

export function isUuidLabel(value: string | undefined): boolean {
  if (!value) {
    return true;
  }
  return UUID_REGEX.test(value.trim());
}

export function clearConversationSummariesCache(): void {
  cachedIndex = null;
}

/**
 * 安全解码 file:/// URI 为适合展示的短项目名，保留规范化 URI 用于聚合。
 */
export function parseWorkspaceUri(rawUris: string | undefined | null): {
  workspaceUri?: string;
  workspaceName?: string;
} {
  if (!rawUris || typeof rawUris !== 'string') {
    return {};
  }

  let firstUri: string | undefined;
  const trimmed = rawUris.trim();
  if (!trimmed) {
    return {};
  }

  try {
    const parsed = JSON.parse(trimmed) as unknown;
    if (Array.isArray(parsed)) {
      firstUri = parsed.find((item): item is string => typeof item === 'string' && item.trim().length > 0)?.trim();
    } else if (typeof parsed === 'string' && parsed.trim().length > 0) {
      firstUri = parsed.trim();
    }
  } catch {
    if (trimmed.startsWith('file://')) {
      firstUri = trimmed;
    }
  }

  if (!firstUri) {
    return {};
  }

  let decoded = firstUri;
  try {
    decoded = decodeURIComponent(firstUri);
  } catch {
    decoded = firstUri;
  }

  const normalizedUri = decoded.replace(/\\/g, '/').replace(/\/+$/, '');
  const withoutScheme = normalizedUri.replace(/^file:\/\/\//i, '').replace(/^file:\/\//i, '');
  const segments = withoutScheme.split('/').filter(Boolean);
  if (segments.length === 0) {
    return { workspaceUri: normalizedUri, workspaceName: normalizedUri };
  }

  // 对常见代码容器路径保留最后两级（如 antigravity/plugin），其余取末级目录名
  const last = segments[segments.length - 1];
  const prev = segments.length >= 2 ? segments[segments.length - 2] : undefined;
  const workspaceName = prev && /^(antigravity|projects|repos|work|workspaces)$/i.test(prev)
    ? `${prev}/${last}`
    : last;

  return {
    workspaceUri: normalizedUri.toLowerCase(),
    workspaceName
  };
}

function getDbStatSignature(dbPath: string): string | null {
  try {
    const dbStat = fs.statSync(dbPath);
    if (!dbStat.isFile()) {
      return null;
    }
    let walSig = '0:0';
    try {
      const walStat = fs.statSync(`${dbPath}-wal`);
      if (walStat.isFile()) {
        walSig = `${walStat.size}:${Math.trunc(walStat.mtimeMs)}`;
      }
    } catch {
      // WAL file optional
    }
    return `${dbStat.size}:${Math.trunc(dbStat.mtimeMs)}|${walSig}`;
  } catch {
    return null;
  }
}

/**
 * 只读加载 Antigravity 原生 `conversation_summaries.db` 的会话标题、工作区与子代理父子映射。
 * 按 db + wal 的 (size, mtimeMs) 做内存缓存；若 Node 环境无 node:sqlite 或 DB 不存在则安全降级为空索引。
 */
export function loadConversationSummariesIndex(sessionRoot: string): ConversationSummariesIndex {
  const dbPath = path.join(sessionRoot, 'conversation_summaries.db');
  const signature = getDbStatSignature(dbPath);
  if (!signature) {
    return { byId: new Map(), dbAvailable: false };
  }

  if (cachedIndex && cachedIndex.dbPath === dbPath && cachedIndex.signature === signature) {
    return cachedIndex.index;
  }

  let DatabaseSyncCtor: any;
  try {
    DatabaseSyncCtor = require('node:sqlite')?.DatabaseSync;
  } catch {
    return { byId: new Map(), dbAvailable: false };
  }

  if (typeof DatabaseSyncCtor !== 'function') {
    return { byId: new Map(), dbAvailable: false };
  }

  let db: any;
  const byId = new Map<string, ConversationSummaryMetadata>();

  try {
    db = new DatabaseSyncCtor(dbPath, { open: true, readOnly: true });
    if (typeof db.exec === 'function') {
      db.exec('PRAGMA busy_timeout = 1000');
    }

    try {
      const rows = db.prepare(`
        SELECT
          conversation_id,
          title,
          workspace_uris,
          project_id,
          agent_name,
          parent_conversation_id,
          nesting_depth,
          status
        FROM conversation_summaries
      `).all() as Array<{
        conversation_id?: string;
        title?: string;
        workspace_uris?: string;
        project_id?: string;
        agent_name?: string;
        parent_conversation_id?: string;
        nesting_depth?: number;
        status?: string;
      }>;

      for (const row of rows) {
        const id = typeof row.conversation_id === 'string' ? row.conversation_id.trim() : '';
        if (!id) {
          continue;
        }
        const rawTitle = typeof row.title === 'string' ? row.title.trim() : '';
        const { workspaceUri, workspaceName } = parseWorkspaceUri(row.workspace_uris);
        const parentId = typeof row.parent_conversation_id === 'string' ? row.parent_conversation_id.trim() : '';
        const agentName = typeof row.agent_name === 'string' ? row.agent_name.trim() : '';
        const projectId = typeof row.project_id === 'string' ? row.project_id.trim() : '';
        const hostStatus = typeof row.status === 'string' ? row.status.trim() : '';
        const nestingDepth = typeof row.nesting_depth === 'number' && Number.isFinite(row.nesting_depth)
          ? Math.max(0, Math.trunc(row.nesting_depth))
          : (parentId ? 1 : 0);

        byId.set(id, {
          conversationId: id,
          ...(rawTitle ? { title: rawTitle } : {}),
          ...(workspaceUri ? { workspaceUri } : {}),
          ...(workspaceName ? { workspaceName } : {}),
          ...(projectId ? { projectId } : {}),
          ...(agentName ? { agentName } : {}),
          ...(parentId ? { parentConversationId: parentId } : {}),
          nestingDepth,
          ...(hostStatus ? { hostStatus } : {}),
          isSubagent: Boolean(parentId) || nestingDepth > 0
        });
      }
    } catch {
      // conversation_summaries table may be missing in older host schemas
    }

    try {
      const parentRows = db.prepare(`
        SELECT conversation_id, parent_id FROM conversation_parents
      `).all() as Array<{ conversation_id?: string; parent_id?: string }>;

      for (const row of parentRows) {
        const childId = typeof row.conversation_id === 'string' ? row.conversation_id.trim() : '';
        const parentId = typeof row.parent_id === 'string' ? row.parent_id.trim() : '';
        if (!childId || !parentId) {
          continue;
        }
        const existing = byId.get(childId);
        if (existing) {
          if (!existing.parentConversationId) {
            existing.parentConversationId = parentId;
          }
          existing.isSubagent = true;
          if (existing.nestingDepth === 0) {
            existing.nestingDepth = 1;
          }
        } else {
          byId.set(childId, {
            conversationId: childId,
            parentConversationId: parentId,
            nestingDepth: 1,
            isSubagent: true
          });
        }
      }
    } catch {
      // conversation_parents table is optional
    }

    // 继承父会话的工作区信息，便于将子代理消耗正确归因到所属项目
    for (const meta of byId.values()) {
      if (!meta.parentConversationId || (meta.workspaceUri && meta.workspaceName)) {
        continue;
      }
      const visited = new Set<string>([meta.conversationId]);
      let cursorId: string | undefined = meta.parentConversationId;
      while (cursorId && !visited.has(cursorId)) {
        visited.add(cursorId);
        const parent = byId.get(cursorId);
        if (!parent) {
          break;
        }
        if (parent.workspaceUri && parent.workspaceName) {
          meta.workspaceUri = parent.workspaceUri;
          meta.workspaceName = parent.workspaceName;
          if (!meta.projectId && parent.projectId) {
            meta.projectId = parent.projectId;
          }
          break;
        }
        cursorId = parent.parentConversationId;
      }
    }

    const index: ConversationSummariesIndex = { byId, dbAvailable: true };
    cachedIndex = { dbPath, signature, index };
    return index;
  } catch {
    return { byId: new Map(), dbAvailable: false };
  } finally {
    try {
      db?.close();
    } catch {
    }
  }
}

/**
 * 解析单会话的展示标题与原生元数据：
 * - 若原有 label 已是可读标题（非空且非 UUID），优先保留；
 * - 若原有 label 为裸 UUID，则优先使用原生 title；
 * - 若是子代理且仍无标题，生成可读的 `↳ 父会话 · 子代理` 标签。
 */
export function resolveConversationLabel(
  existingLabel: string | undefined,
  sessionId: string,
  index: ConversationSummariesIndex
): { label: string; meta?: ConversationSummaryMetadata } {
  const meta = index.byId.get(sessionId);
  const existingIsUuid = isUuidLabel(existingLabel);

  if (!existingIsUuid && existingLabel?.trim()) {
    return { label: existingLabel.trim(), meta };
  }

  if (meta?.title) {
    return { label: meta.title, meta };
  }

  if (meta?.parentConversationId) {
    let parentTitle: string | undefined;
    const visited = new Set<string>([sessionId]);
    let cursor: string | undefined = meta.parentConversationId;
    while (cursor && !visited.has(cursor)) {
      visited.add(cursor);
      const parentMeta = index.byId.get(cursor);
      if (parentMeta?.title) {
        parentTitle = parentMeta.title;
        break;
      }
      cursor = parentMeta?.parentConversationId;
    }
    const parentLabel = parentTitle
      ? (parentTitle.length > 28 ? `${parentTitle.slice(0, 28)}…` : parentTitle)
      : meta.parentConversationId.slice(0, 8);
    const suffix = meta.agentName ? ` · ${meta.agentName}` : ' · subagent';
    return { label: `↳ ${parentLabel}${suffix}`, meta };
  }

  return { label: existingLabel?.trim() || sessionId, meta };
}
