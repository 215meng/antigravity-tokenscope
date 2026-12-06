import esbuild from 'esbuild';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as vm from 'vm';
import { fileURLToPath } from 'url';
import { checkVersionConsistency } from './bump-version.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

function parseCliArgs(argv) {
  const args = {
    sessionRoot: path.join(os.homedir(), '.gemini', 'antigravity'),
    dataDir: null,
    json: false
  };
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === '--json') args.json = true;
    else if (token === '--session-root' && argv[i + 1]) {
      args.sessionRoot = path.resolve(argv[i + 1]);
      i += 1;
    } else if (token === '--data-dir' && argv[i + 1]) {
      args.dataDir = path.resolve(argv[i + 1]);
      i += 1;
    }
  }
  return args;
}

function resolveDataDir(sessionRoot, explicitDataDir) {
  if (explicitDataDir) return explicitDataDir;
  const candidates = [
    path.join(sessionRoot, 'plugin_data', 'antigravity-token-monitor'),
    path.join(os.homedir(), '.gemini', 'config', 'plugin_data', 'antigravity-token-monitor'),
    path.join(sessionRoot, '.token-monitor', 'plugin-data'),
    path.join(sessionRoot, '.token-monitor')
  ];
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'monitor-state.json'))) {
      return dir;
    }
  }
  return candidates[0];
}

function loadCoreHelpersInMemory() {
  const virtualEntry = [
    `import { canonicalizeModelId } from './src/modelAliases';`,
    `import { BASELINE_MODEL_PRICING } from './src/pricing/litellmPricing';`,
    `export { canonicalizeModelId, BASELINE_MODEL_PRICING };`
  ].join('\n');

  const built = esbuild.buildSync({
    stdin: {
      contents: virtualEntry,
      resolveDir: ROOT_DIR,
      loader: 'ts'
    },
    bundle: true,
    write: false,
    platform: 'node',
    format: 'cjs',
    target: ['node20']
  });

  const code = built.outputFiles[0].text;
  const mod = { exports: {} };
  const fn = new vm.Script(code, { filename: 'health-check-helpers.cjs' });
  fn.runInNewContext({
    module: mod,
    exports: mod.exports,
    console,
    process
  });
  return mod.exports;
}

function loadAllPersistedSessions(dataDir) {
  const merged = {};
  if (!fs.existsSync(dataDir)) {
    return merged;
  }

  const files = fs.readdirSync(dataDir)
    .filter((f) => f === 'monitor-state.json' || (f.startsWith('monitor-state.archive-') && f.endsWith('.json')))
    .sort((a, b) => (a === 'monitor-state.json' ? 1 : b === 'monitor-state.json' ? -1 : a.localeCompare(b)));

  for (const file of files) {
    try {
      const parsed = JSON.parse(fs.readFileSync(path.join(dataDir, file), 'utf8'));
      if (parsed && parsed.sessions && typeof parsed.sessions === 'object') {
        Object.assign(merged, parsed.sessions);
      }
    } catch {
    }
  }
  return merged;
}

function hasBaselinePricing(canonicalModel, baselineMap) {
  if (!canonicalModel || canonicalModel === 'unknown') return false;
  if (baselineMap[canonicalModel]) return true;
  const lower = canonicalModel.toLowerCase();
  for (const key of Object.keys(baselineMap)) {
    if (lower === key.toLowerCase() || lower.startsWith(`${key.toLowerCase()}-`)) {
      return true;
    }
  }
  return false;
}

function runHealthCheck(options) {
  const startMs = performance.now();
  const { canonicalizeModelId, BASELINE_MODEL_PRICING } = loadCoreHelpersInMemory();

  // 1. Version consistency & installed plugin version
  const versionCheck = checkVersionConsistency(ROOT_DIR);
  const installedPluginJson = path.join(os.homedir(), '.gemini', 'config', 'plugins', 'antigravity-token-monitor', 'plugin.json');
  let installedVersion = null;
  if (fs.existsSync(installedPluginJson)) {
    try {
      installedVersion = JSON.parse(fs.readFileSync(installedPluginJson, 'utf8')).version ?? null;
    } catch {
    }
  }

  // 2. Load sessions (read-only)
  const dataDir = resolveDataDir(options.sessionRoot, options.dataDir);
  const sessions = loadAllPersistedSessions(dataDir);
  const sessionList = Object.values(sessions);
  const nowMs = Date.now();
  const cutoff30d = nowMs - 30 * 24 * 60 * 60 * 1000;

  let activeCount = 0;
  let archivedCount = 0;
  let recent30dCount = 0;
  let recentReported = 0;
  let recentEstimated = 0;
  let recentRpc = 0;
  let recentFilesystem = 0;

  const modelStats = new Map();

  for (const sess of sessionList) {
    if (sess?.lifecycle?.status === 'archived') archivedCount += 1;
    else activeCount += 1;

    const latest = sess?.latest;
    if (!latest) continue;
    const isRecent = (latest.lastModifiedMs || 0) >= cutoff30d;
    if (isRecent) {
      recent30dCount += 1;
      if (latest.mode === 'reported') recentReported += 1;
      else recentEstimated += 1;
      if (latest.source === 'rpc-artifact') recentRpc += 1;
      else recentFilesystem += 1;
    }

    const modelTotals = latest.modelTotals || {};
    for (const [rawModel, tok] of Object.entries(modelTotals)) {
      const tokens = Number(tok) || 0;
      if (tokens <= 0) continue;
      const canonical = canonicalizeModelId(rawModel);
      const entry = modelStats.get(canonical) ?? {
        canonical,
        rawSamples: new Set(),
        tokens: 0,
        recentTokens: 0,
        sessions: 0
      };
      entry.rawSamples.add(rawModel);
      entry.tokens += tokens;
      if (isRecent) entry.recentTokens += tokens;
      entry.sessions += 1;
      modelStats.set(canonical, entry);
    }
  }

  const unmappedModels = [];
  const unpricedBaselineModels = [];
  for (const stat of modelStats.values()) {
    const isPlaceholder = stat.canonical.startsWith('MODEL_PLACEHOLDER_') || stat.canonical === 'unknown';
    if (isPlaceholder) {
      unmappedModels.push({
        model: stat.canonical,
        raw: Array.from(stat.rawSamples).slice(0, 3),
        tokens: stat.tokens,
        sessions: stat.sessions
      });
    } else if (!hasBaselinePricing(stat.canonical, BASELINE_MODEL_PRICING)) {
      unpricedBaselineModels.push({
        model: stat.canonical,
        tokens: stat.tokens,
        recentTokens: stat.recentTokens,
        sessions: stat.sessions
      });
    }
  }
  unmappedModels.sort((a, b) => b.tokens - a.tokens);
  unpricedBaselineModels.sort((a, b) => b.tokens - a.tokens);

  // 3. Dedup index health
  const dedupIndexPath = path.join(options.sessionRoot, '.token-monitor', 'dedup-index.v1.json');
  let dedupIndex = { exists: false, sizeBytes: 0, indexedSessions: 0, schemaVersion: null };
  if (fs.existsSync(dedupIndexPath)) {
    const st = fs.statSync(dedupIndexPath);
    dedupIndex.exists = true;
    dedupIndex.sizeBytes = st.size;
    try {
      const parsed = JSON.parse(fs.readFileSync(dedupIndexPath, 'utf8'));
      dedupIndex.schemaVersion = parsed?.schemaVersion ?? null;
      dedupIndex.indexedSessions = parsed?.sessions ? Object.keys(parsed.sessions).length : 0;
    } catch {
    }
  }

  const estimatedRatio = recent30dCount > 0 ? recentEstimated / recent30dCount : 0;
  const dedupSizeMiB = dedupIndex.sizeBytes / (1024 * 1024);

  const report = {
    elapsedMs: Number((performance.now() - startMs).toFixed(1)),
    version: {
      consistent: versionCheck.ok,
      repoVersion: versionCheck.expectedVersion,
      installedVersion,
      installedMatchesRepo: installedVersion === null ? null : installedVersion === versionCheck.expectedVersion
    },
    sessions: {
      dataDir,
      total: sessionList.length,
      active: activeCount,
      archived: archivedCount,
      recent30d: recent30dCount,
      recentReported,
      recentEstimated,
      recentRpc,
      recentFilesystem,
      estimatedRatioPct: Number((estimatedRatio * 100).toFixed(1))
    },
    models: {
      distinctCanonicalModels: modelStats.size,
      unmappedModels,
      unpricedBaselineModels
    },
    dedupIndex: {
      ...dedupIndex,
      sizeMiB: Number(dedupSizeMiB.toFixed(2))
    }
  };

  return report;
}

function printHumanReport(r) {
  const statusTag = (cond, warnCond = false) => (cond ? '[PASS]' : warnCond ? '[WARN]' : '[FAIL]');

  console.log('==========================================================');
  console.log(' Antigravity TokenScope 本地健康巡检报告 (0 Token 只读)');
  console.log('==========================================================');

  const verOk = r.version.consistent && (r.version.installedMatchesRepo !== false);
  console.log(`${statusTag(verOk, r.version.consistent)} 1. 版本一致性: 仓库 v${r.version.repoVersion}` +
    (r.version.installedVersion ? ` | 本机已安装 v${r.version.installedVersion}` : ' | 本机尚未安装'));

  console.log(`[INFO] 2. 会话统计 (${r.sessions.dataDir})`);
  console.log(`       总会话 ${r.sessions.total} (活跃 ${r.sessions.active} / 归档 ${r.sessions.archived}) | 近30天活跃 ${r.sessions.recent30d}`);

  const accuracyOk = r.sessions.recent30d === 0 || r.sessions.estimatedRatioPct <= 15;
  console.log(`${statusTag(accuracyOk, true)} 3. 采集精度 (近30天): Reported=${r.sessions.recentReported}, Estimated=${r.sessions.recentEstimated} (${r.sessions.estimatedRatioPct}%) | RPC=${r.sessions.recentRpc}, FS=${r.sessions.recentFilesystem}`);

  const modelOk = r.models.unmappedModels.length === 0;
  console.log(`${statusTag(modelOk, true)} 4. 模型映射与兜底计价: 共 ${r.models.distinctCanonicalModels} 个规范模型`);
  if (r.models.unmappedModels.length > 0) {
    console.log(`       发现 ${r.models.unmappedModels.length} 个未映射占位/未知模型 (建议补充 src/modelAliases.ts):`);
    for (const item of r.models.unmappedModels.slice(0, 8)) {
      console.log(`         - ${item.model} (raw: ${item.raw.join(', ')}) | ${item.tokens.toLocaleString()} tokens, ${item.sessions} sessions`);
    }
  }
  if (r.models.unpricedBaselineModels.length > 0) {
    console.log(`       提示: ${r.models.unpricedBaselineModels.length} 个模型未在内置 BASELINE_MODEL_PRICING 中 (依赖远程 LiteLLM JSON):`);
    for (const item of r.models.unpricedBaselineModels.slice(0, 8)) {
      console.log(`         - ${item.model} | ${item.tokens.toLocaleString()} tokens, ${item.sessions} sessions`);
    }
  }

  const indexOk = !r.dedupIndex.exists || (r.dedupIndex.schemaVersion === 1 && r.dedupIndex.sizeMiB < 15);
  console.log(`${statusTag(indexOk, true)} 5. 增量去重索引: ` +
    (r.dedupIndex.exists
      ? `v${r.dedupIndex.schemaVersion}, ${r.dedupIndex.indexedSessions} 会话, ${r.dedupIndex.sizeMiB} MiB`
      : '尚未生成 (首次刷新后自动创建)'));
  console.log(`----------------------------------------------------------`);
  console.log(`巡检完成，耗时 ${r.elapsedMs} ms`);
}

const args = parseCliArgs(process.argv.slice(2));
const report = runHealthCheck(args);
if (args.json) {
  console.log(JSON.stringify(report, null, 2));
} else {
  printHumanReport(report);
}
