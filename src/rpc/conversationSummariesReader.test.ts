import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  clearConversationSummariesCache,
  isUuidLabel,
  loadConversationSummariesIndex,
  parseWorkspaceUri,
  resolveConversationLabel
} from './conversationSummariesReader';

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'atm-summaries-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  clearConversationSummariesCache();
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('conversationSummariesReader', () => {
  it('detects bare UUID labels accurately', () => {
    expect(isUuidLabel('8e8a2101-f2b1-40d2-9b44-6a87104f1f46')).toBe(true);
    expect(isUuidLabel('')).toBe(true);
    expect(isUuidLabel(undefined)).toBe(true);
    expect(isUuidLabel('Antigravity TokenScope')).toBe(false);
    expect(isUuidLabel('↳ Parent · research')).toBe(false);
  });

  it('decodes workspace URIs into readable short names', () => {
    expect(parseWorkspaceUri('["file:///e%3A/py/antigravity/plugin"]')).toEqual({
      workspaceUri: 'file:///e:/py/antigravity/plugin',
      workspaceName: 'antigravity/plugin'
    });
    expect(parseWorkspaceUri('["file:///e%3A/%E9%85%92%E6%B3%89/mat3300"]')).toEqual({
      workspaceUri: 'file:///e:/酒泉/mat3300',
      workspaceName: 'mat3300'
    });
    expect(parseWorkspaceUri('')).toEqual({});
    expect(parseWorkspaceUri('not-json')).toEqual({});
  });

  it('returns empty index cleanly when DB does not exist', () => {
    const dir = makeTempDir();
    const index = loadConversationSummariesIndex(dir);
    expect(index.dbAvailable).toBe(false);
    expect(index.byId.size).toBe(0);
  });

  it('reads titles, workspaces, and parent mappings and inherits workspace for subagents', () => {
    let DatabaseSyncCtor: any;
    try {
      DatabaseSyncCtor = require('node:sqlite')?.DatabaseSync;
    } catch {
      return;
    }
    if (typeof DatabaseSyncCtor !== 'function') {
      return;
    }

    const dir = makeTempDir();
    const dbPath = path.join(dir, 'conversation_summaries.db');
    const db = new DatabaseSyncCtor(dbPath);
    db.exec(`
      CREATE TABLE conversation_summaries (
        conversation_id TEXT PRIMARY KEY,
        title TEXT NOT NULL DEFAULT '',
        workspace_uris TEXT NOT NULL DEFAULT '',
        project_id TEXT NOT NULL DEFAULT '',
        agent_name TEXT NOT NULL DEFAULT '',
        parent_conversation_id TEXT NOT NULL DEFAULT '',
        nesting_depth INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT ''
      );
      CREATE TABLE conversation_parents (
        conversation_id TEXT PRIMARY KEY,
        parent_id TEXT NOT NULL
      );
    `);

    const insertSummary = db.prepare(`
      INSERT INTO conversation_summaries (
        conversation_id, title, workspace_uris, project_id, agent_name, parent_conversation_id, nesting_depth, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insertSummary.run(
      '11111111-1111-1111-1111-111111111111',
      'TokenScope v1.5 Plan',
      '["file:///e%3A/py/antigravity/plugin"]',
      'proj-1',
      '',
      '',
      0,
      'CASCADE_RUN_STATUS_IDLE'
    );
    insertSummary.run(
      '22222222-2222-2222-2222-222222222222',
      '',
      '',
      '',
      'research',
      '11111111-1111-1111-1111-111111111111',
      1,
      'CASCADE_RUN_STATUS_IDLE'
    );
    db.prepare('INSERT INTO conversation_parents (conversation_id, parent_id) VALUES (?, ?)').run(
      '33333333-3333-3333-3333-333333333333',
      '22222222-2222-2222-2222-222222222222'
    );
    db.close();

    const index = loadConversationSummariesIndex(dir);
    expect(index.dbAvailable).toBe(true);
    expect(index.byId.size).toBe(3);

    const parentResolved = resolveConversationLabel(
      '11111111-1111-1111-1111-111111111111',
      '11111111-1111-1111-1111-111111111111',
      index
    );
    expect(parentResolved.label).toBe('TokenScope v1.5 Plan');
    expect(parentResolved.meta?.workspaceName).toBe('antigravity/plugin');

    const childResolved = resolveConversationLabel(
      '22222222-2222-2222-2222-222222222222',
      '22222222-2222-2222-2222-222222222222',
      index
    );
    expect(childResolved.label).toBe('↳ TokenScope v1.5 Plan · research');
    expect(childResolved.meta?.isSubagent).toBe(true);
    expect(childResolved.meta?.workspaceName).toBe('antigravity/plugin');

    const grandChildResolved = resolveConversationLabel(
      '33333333-3333-3333-3333-333333333333',
      '33333333-3333-3333-3333-333333333333',
      index
    );
    expect(grandChildResolved.label).toBe('↳ TokenScope v1.5 Plan · subagent');
    expect(grandChildResolved.meta?.workspaceName).toBe('antigravity/plugin');
    expect(grandChildResolved.meta?.projectId).toBe('proj-1');
  });
});
