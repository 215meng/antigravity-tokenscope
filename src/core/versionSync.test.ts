import * as fs from 'fs';
import { mkdtemp } from 'fs/promises';
import { tmpdir } from 'os';
import * as path from 'path';
import { describe, expect, it } from 'vitest';
import {
  bumpVersion,
  checkVersionConsistency,
  computeNextVersion
} from '../../scripts/bump-version.mjs';

async function createMockRepo(version: string): Promise<string> {
  const root = await mkdtemp(path.join(tmpdir(), 'tokenscope-ver-'));
  await fs.promises.mkdir(path.join(root, 'plugin-template'), { recursive: true });
  await fs.promises.mkdir(path.join(root, 'src', 'mcp'), { recursive: true });
  await fs.promises.mkdir(path.join(root, 'src', 'webview', 'mcp'), { recursive: true });

  await fs.promises.writeFile(
    path.join(root, 'package.json'),
    JSON.stringify({ name: 'test', version }, null, 2) + '\n',
    'utf8'
  );
  await fs.promises.writeFile(
    path.join(root, 'package-lock.json'),
    JSON.stringify({ name: 'test', version, packages: { '': { name: 'test', version } } }, null, 2) + '\n',
    'utf8'
  );
  await fs.promises.writeFile(
    path.join(root, 'plugin-template', 'plugin.json'),
    JSON.stringify({ name: 'test', version }, null, 2) + '\n',
    'utf8'
  );
  await fs.promises.writeFile(
    path.join(root, 'src', 'mcp', 'server.ts'),
    `const server = new Server(\n  {\n    name: 'antigravity-token-monitor',\n    version: '${version}'\n  }\n);\n`,
    'utf8'
  );
  await fs.promises.writeFile(
    path.join(root, 'src', 'webview', 'mcp', 'createMcpAppRuntime.ts'),
    `const app = new App(\n  { name: 'Antigravity TokenScope', version: '${version}' },\n  {}\n);\n`,
    'utf8'
  );
  return root;
}

describe('scripts/bump-version', () => {
  it('computes patch, minor, major, and explicit SemVer targets', () => {
    expect(computeNextVersion('1.1.0', 'patch')).toBe('1.1.1');
    expect(computeNextVersion('1.1.0', 'minor')).toBe('1.2.0');
    expect(computeNextVersion('1.1.0', 'major')).toBe('2.0.0');
    expect(computeNextVersion('1.1.0', '2.5.3')).toBe('2.5.3');
  });

  it('detects version mismatches and synchronizes all 5 declarations cleanly', async () => {
    const root = await createMockRepo('1.1.0');
    expect(checkVersionConsistency(root).ok).toBe(true);

    // Introduce drift in plugin.json
    await fs.promises.writeFile(
      path.join(root, 'plugin-template', 'plugin.json'),
      JSON.stringify({ name: 'test', version: '1.0.0' }, null, 2) + '\n',
      'utf8'
    );
    const mismatch = checkVersionConsistency(root);
    expect(mismatch.ok).toBe(false);
    expect(mismatch.mismatches?.length).toBe(1);

    // Dry-run does not mutate files
    const dry = bumpVersion(root, 'minor', { dryRun: true });
    expect(dry.nextVersion).toBe('1.2.0');
    expect(checkVersionConsistency(root).ok).toBe(false);

    // Real bump synchronizes all 5 files
    const applied = bumpVersion(root, 'minor');
    expect(applied.nextVersion).toBe('1.2.0');
    expect(applied.updatedFiles.length).toBe(5);
    const verified = checkVersionConsistency(root);
    expect(verified.ok).toBe(true);
    expect(verified.expectedVersion).toBe('1.2.0');
  });
});
