import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_ROOT = path.resolve(__dirname, '..');

const SEMVER_RE = /^(\d+)\.(\d+)\.(\d+)(-[0-9A-Za-z.-]+)?$/;

export function computeNextVersion(currentVersion, target) {
  const match = SEMVER_RE.exec(currentVersion.trim());
  if (!match) {
    throw new Error(`Invalid current version "${currentVersion}". Expected X.Y.Z`);
  }
  const major = Number(match[1]);
  const minor = Number(match[2]);
  const patch = Number(match[3]);

  if (target === 'major') return `${major + 1}.0.0`;
  if (target === 'minor') return `${major}.${minor + 1}.0`;
  if (target === 'patch') return `${major}.${minor}.${patch + 1}`;
  if (SEMVER_RE.test(target)) return target;

  throw new Error(`Invalid target "${target}". Use major, minor, patch, or X.Y.Z`);
}

function readJsonVersion(filePath, extractor) {
  const raw = fs.readFileSync(filePath, 'utf8');
  const data = JSON.parse(raw);
  return extractor(data);
}

function extractRegexVersion(filePath, regex, label) {
  const raw = fs.readFileSync(filePath, 'utf8');
  const match = regex.exec(raw);
  if (!match || !match[2]) {
    throw new Error(`Could not locate version declaration in ${label} (${filePath})`);
  }
  return match[2];
}

const SERVER_VERSION_RE = /(name:\s*['"]antigravity-token-monitor['"]\s*,\s*version:\s*['"])([^'"]+)(['"])/;
const RUNTIME_VERSION_RE = /(new\s+App\(\s*\{\s*name:\s*['"]Antigravity TokenScope['"]\s*,\s*version:\s*['"])([^'"]+)(['"])/;

const REQUIRED_ANCHOR_FILES = [
  'package.json',
  'plugin-template/plugin.json',
  'src/mcp/server.ts',
  'src/webview/mcp/createMcpAppRuntime.ts'
];

export function readVersionSnapshot(rootDir = DEFAULT_ROOT) {
  const entries = [];
  const missingRequiredFiles = [];

  const pkgPath = path.join(rootDir, 'package.json');
  if (fs.existsSync(pkgPath)) {
    entries.push({
      file: 'package.json',
      version: readJsonVersion(pkgPath, (d) => String(d.version ?? ''))
    });
  } else {
    missingRequiredFiles.push('package.json');
  }

  const lockPath = path.join(rootDir, 'package-lock.json');
  if (fs.existsSync(lockPath)) {
    entries.push({
      file: 'package-lock.json (root)',
      version: readJsonVersion(lockPath, (d) => String(d.version ?? ''))
    });
    entries.push({
      file: 'package-lock.json (packages[""])',
      version: readJsonVersion(lockPath, (d) => String(d.packages?.['']?.version ?? ''))
    });
  }

  const pluginPath = path.join(rootDir, 'plugin-template', 'plugin.json');
  if (fs.existsSync(pluginPath)) {
    entries.push({
      file: 'plugin-template/plugin.json',
      version: readJsonVersion(pluginPath, (d) => String(d.version ?? ''))
    });
  } else {
    missingRequiredFiles.push('plugin-template/plugin.json');
  }

  const serverPath = path.join(rootDir, 'src', 'mcp', 'server.ts');
  if (fs.existsSync(serverPath)) {
    entries.push({
      file: 'src/mcp/server.ts',
      version: extractRegexVersion(serverPath, SERVER_VERSION_RE, 'src/mcp/server.ts')
    });
  } else {
    missingRequiredFiles.push('src/mcp/server.ts');
  }

  const runtimePath = path.join(rootDir, 'src', 'webview', 'mcp', 'createMcpAppRuntime.ts');
  if (fs.existsSync(runtimePath)) {
    entries.push({
      file: 'src/webview/mcp/createMcpAppRuntime.ts',
      version: extractRegexVersion(runtimePath, RUNTIME_VERSION_RE, 'src/webview/mcp/createMcpAppRuntime.ts')
    });
  } else {
    missingRequiredFiles.push('src/webview/mcp/createMcpAppRuntime.ts');
  }

  if (rootDir === DEFAULT_ROOT && missingRequiredFiles.length > 0) {
    throw new Error(`Missing required version anchor file(s): ${missingRequiredFiles.join(', ')}`);
  }

  return entries;
}

export function checkVersionConsistency(rootDir = DEFAULT_ROOT) {
  let entries;
  try {
    entries = readVersionSnapshot(rootDir);
  } catch (error) {
    return {
      ok: false,
      expectedVersion: null,
      entries: [],
      mismatches: [],
      error: error instanceof Error ? error.message : String(error)
    };
  }
  if (entries.length === 0) {
    return { ok: false, expectedVersion: null, entries, mismatches: [], error: 'No versioned files found.' };
  }

  const expectedVersion = entries[0].version;
  const validFormat = SEMVER_RE.test(expectedVersion);
  const mismatches = entries.filter((e) => e.version !== expectedVersion || !SEMVER_RE.test(e.version));

  return {
    ok: validFormat && mismatches.length === 0,
    expectedVersion,
    entries,
    mismatches
  };
}

function detectIndent(raw) {
  const match = /\r?\n([ \t]+)"/.exec(raw);
  return match ? match[1] : 2;
}

function updateJsonPreserveStyle(filePath, mutator) {
  const raw = fs.readFileSync(filePath, 'utf8');
  const eol = raw.includes('\r\n') ? '\r\n' : '\n';
  const hadTrailingNewline = raw.endsWith('\n');
  const indent = detectIndent(raw);
  const parsed = JSON.parse(raw);
  mutator(parsed);
  let serialized = JSON.stringify(parsed, null, indent).replace(/\n/g, eol);
  if (hadTrailingNewline && !serialized.endsWith(eol)) {
    serialized += eol;
  }
  fs.writeFileSync(filePath, serialized, 'utf8');
}

function replaceRegexGroup2(filePath, regex, nextVersion) {
  const raw = fs.readFileSync(filePath, 'utf8');
  if (!regex.test(raw)) {
    throw new Error(`Pattern not matched in ${filePath}`);
  }
  const updated = raw.replace(regex, `$1${nextVersion}$3`);
  fs.writeFileSync(filePath, updated, 'utf8');
}

export function bumpVersion(rootDir = DEFAULT_ROOT, target = 'patch', options = {}) {
  const dryRun = options.dryRun === true;
  const snapshot = readVersionSnapshot(rootDir);
  const pkgEntry = snapshot.find((e) => e.file === 'package.json');
  if (!pkgEntry) {
    throw new Error(`package.json not found in ${rootDir}`);
  }

  const nextVersion = computeNextVersion(pkgEntry.version, target);
  const updatedFiles = [];

  if (!dryRun) {
    const pkgPath = path.join(rootDir, 'package.json');
    updateJsonPreserveStyle(pkgPath, (d) => { d.version = nextVersion; });
    updatedFiles.push('package.json');

    const lockPath = path.join(rootDir, 'package-lock.json');
    if (fs.existsSync(lockPath)) {
      updateJsonPreserveStyle(lockPath, (d) => {
        d.version = nextVersion;
        if (d.packages && d.packages['']) {
          d.packages[''].version = nextVersion;
        }
      });
      updatedFiles.push('package-lock.json');
    }

    const pluginPath = path.join(rootDir, 'plugin-template', 'plugin.json');
    if (fs.existsSync(pluginPath)) {
      updateJsonPreserveStyle(pluginPath, (d) => { d.version = nextVersion; });
      updatedFiles.push('plugin-template/plugin.json');
    }

    const serverPath = path.join(rootDir, 'src', 'mcp', 'server.ts');
    if (fs.existsSync(serverPath)) {
      replaceRegexGroup2(serverPath, SERVER_VERSION_RE, nextVersion);
      updatedFiles.push('src/mcp/server.ts');
    }

    const runtimePath = path.join(rootDir, 'src', 'webview', 'mcp', 'createMcpAppRuntime.ts');
    if (fs.existsSync(runtimePath)) {
      replaceRegexGroup2(runtimePath, RUNTIME_VERSION_RE, nextVersion);
      updatedFiles.push('src/webview/mcp/createMcpAppRuntime.ts');
    }
  }

  return {
    previousVersion: pkgEntry.version,
    nextVersion,
    dryRun,
    updatedFiles
  };
}

function parseArgs(argv) {
  const args = { check: false, dryRun: false, root: DEFAULT_ROOT, target: null };
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === '--check') args.check = true;
    else if (token === '--dry-run') args.dryRun = true;
    else if (token === '--root' && argv[i + 1]) {
      args.root = path.resolve(argv[i + 1]);
      i += 1;
    } else if (!token.startsWith('-')) {
      args.target = token;
    }
  }
  return args;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.check) {
    const result = checkVersionConsistency(args.root);
    if (!result.ok) {
      console.error('[version:check] FAILED: version mismatch or invalid SemVer detected:');
      for (const entry of result.entries) {
        console.error(`  - ${entry.file}: ${entry.version}`);
      }
      process.exit(1);
    }
    console.log(`[version:check] OK: all ${result.entries.length} declarations match v${result.expectedVersion}`);
    return;
  }

  if (!args.target) {
    console.error('Usage: node scripts/bump-version.mjs [--check | <major|minor|patch|X.Y.Z> [--dry-run] [--root <dir>]]');
    process.exit(1);
  }

  const res = bumpVersion(args.root, args.target, { dryRun: args.dryRun });
  if (res.dryRun) {
    console.log(`[version:bump] Dry run: ${res.previousVersion} -> ${res.nextVersion}`);
  } else {
    console.log(`[version:bump] Updated ${res.previousVersion} -> ${res.nextVersion} (${res.updatedFiles.length} files):`);
    for (const f of res.updatedFiles) {
      console.log(`  - ${f}`);
    }
  }
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  main();
}
