import esbuild from 'esbuild';
import * as fs from 'fs';
import { createRequire } from 'module';
import * as os from 'os';
import * as path from 'path';
import * as vm from 'vm';
import { fileURLToPath, pathToFileURL } from 'url';
import { checkVersionConsistency } from './bump-version.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const nodeRequire = createRequire(import.meta.url);

const KNOWN_USAGE_KEYS = new Set([
  'inputTokens',
  'outputTokens',
  'cacheReadTokens',
  'cacheWriteTokens',
  'thinkingOutputTokens',
  'responseOutputTokens',
  'reasoningTokens',
  'totalTokens',
  'promptTokens',
  'completionTokens',
  'cachedTokens',
  'model',
  'messageId',
  'responseId',
  'apiProvider',
  'requestId',
  'stepIndex',
  'timestamp',
  'providerAssignedMessageId',
  'responseHeader'
]);

const EXCLUDED_NAMES = new Set(['.ds_store', 'thumbs.db', 'transcript_full.jsonl']);
const EXCLUDED_BRAIN_DIRS = new Set(['tempmediastorage']);
const TEXT_EXTENSIONS = new Set(['.json', '.jsonl', '.md', '.txt', '.log', '.yaml', '.yml']);
const SUSPECT_MODEL_PATTERN = /model_placeholder_|"unknown"/i;
const HAS_NONEMPTY_MODEL_PATTERN = /"(?:responseModel|model)"\s*:\s*"[^"]+"/;
const USAGE_KEY_CAPTURE_PATTERN = /"([^"\\]+)"\s*:/g;

function parseCliArgs(argv) {
  const args = {
    sessionRoot: path.join(os.homedir(), '.gemini', 'antigravity'),
    dataDir: null,
    json: false,
    fullScan: false
  };
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === '--json') args.json = true;
    else if (token === '--full-scan') args.fullScan = true;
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

function resolveDataDirInfo(sessionRoot, explicitDataDir) {
  if (explicitDataDir) {
    return { dataDir: explicitDataDir, extraDataDirs: [] };
  }
  const candidates = [
    path.join(sessionRoot, 'plugin_data', 'antigravity-token-monitor'),
    path.join(os.homedir(), '.gemini', 'config', 'plugin_data', 'antigravity-token-monitor'),
    path.join(sessionRoot, '.token-monitor', 'plugin-data'),
    path.join(sessionRoot, '.token-monitor')
  ];

  const found = [];
  for (const dir of candidates) {
    const stateFile = path.join(dir, 'monitor-state.json');
    if (fs.existsSync(stateFile)) {
      let freshness = 0;
      try {
        const stat = fs.statSync(stateFile);
        freshness = stat.mtimeMs;
        const parsed = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
        if (typeof parsed?.lastPollAt === 'number' && parsed.lastPollAt > 0) {
          freshness = parsed.lastPollAt;
        }
      } catch {
      }
      found.push({ dir, freshness });
    }
  }

  if (found.length === 0) {
    return { dataDir: candidates[0], extraDataDirs: [] };
  }

  found.sort((a, b) => b.freshness - a.freshness);
  return {
    dataDir: found[0].dir,
    extraDataDirs: found.slice(1).map((item) => item.dir)
  };
}

function loadCoreHelpersInMemory() {
  const virtualEntry = [
    `import { canonicalizeModelId } from './src/modelAliases';`,
    `import { LiteLlmPricingCatalog } from './src/pricing/litellmPricing';`,
    `import { loadConversationSummariesIndex, resolveConversationLabel, isUuidLabel } from './src/rpc/conversationSummariesReader';`,
    `export { canonicalizeModelId, LiteLlmPricingCatalog, loadConversationSummariesIndex, resolveConversationLabel, isUuidLabel };`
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
    target: ['node20'],
    external: ['node:sqlite']
  });

  const code = built.outputFiles[0].text;
  const mod = { exports: {} };
  const fn = new vm.Script(code, { filename: 'health-check-helpers.cjs' });
  fn.runInNewContext({
    module: mod,
    exports: mod.exports,
    require: nodeRequire,
    console,
    process,
    fetch: globalThis.fetch
  });
  return mod.exports;
}

function loadAllPersistedSessions(dataDir) {
  const merged = {};
  const corruptFiles = [];
  let lastPollAt = null;
  if (!fs.existsSync(dataDir)) {
    return { sessions: merged, lastPollAt, corruptFiles };
  }

  const files = fs.readdirSync(dataDir)
    .filter((f) => f === 'monitor-state.json' || (f.startsWith('monitor-state.archive-') && f.endsWith('.json')))
    .sort((a, b) => (a === 'monitor-state.json' ? 1 : b === 'monitor-state.json' ? -1 : a.localeCompare(b)));

  for (const file of files) {
    const filePath = path.join(dataDir, file);
    try {
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      if (file === 'monitor-state.json' && typeof parsed?.lastPollAt === 'number') {
        lastPollAt = parsed.lastPollAt;
      }
      if (parsed && parsed.sessions && typeof parsed.sessions === 'object') {
        Object.assign(merged, parsed.sessions);
      }
    } catch (error) {
      corruptFiles.push({
        file,
        error: error instanceof Error ? error.message : String(error)
      });
    }
  }
  return { sessions: merged, lastPollAt, corruptFiles };
}

function hasTextEvidenceInDir(dirPath) {
  let entries;
  try {
    entries = fs.readdirSync(dirPath, { withFileTypes: true });
  } catch {
    return false;
  }

  for (const entry of entries) {
    const lowerName = entry.name.toLowerCase();
    if (EXCLUDED_NAMES.has(lowerName) || entry.name.endsWith('~')) {
      continue;
    }

    const fullPath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      if (lowerName === 'chunks' && path.basename(dirPath).toLowerCase() === 'logs') {
        continue;
      }
      if (hasTextEvidenceInDir(fullPath)) {
        return true;
      }
      continue;
    }

    if (TEXT_EXTENSIONS.has(path.extname(lowerName))) {
      return true;
    }
  }

  return false;
}

function collectDiskSessionIds(sessionRoot) {
  const diskIds = new Set();
  const brainDir = path.join(sessionRoot, 'brain');
  if (fs.existsSync(brainDir)) {
    try {
      for (const entry of fs.readdirSync(brainDir, { withFileTypes: true })) {
        if (entry.isDirectory() && !entry.name.startsWith('.') && !EXCLUDED_BRAIN_DIRS.has(entry.name.toLowerCase())) {
          const sessionDir = path.join(brainDir, entry.name);
          if (hasTextEvidenceInDir(sessionDir)) {
            diskIds.add(entry.name);
          }
        }
      }
    } catch {
    }
  }

  const convDir = path.join(sessionRoot, 'conversations');
  if (fs.existsSync(convDir)) {
    try {
      for (const entry of fs.readdirSync(convDir, { withFileTypes: true })) {
        if (!entry.isFile()) continue;
        const match = entry.name.match(/^(.+)\.(db|pb)$/i);
        if (match?.[1]) {
          diskIds.add(match[1]);
        }
      }
    } catch {
    }
  }
  return diskIds;
}

function hasOnlyKnownFlatUsageKeys(trimmedLine) {
  let searchFrom = 0;
  while (true) {
    const usageIdx = trimmedLine.indexOf('"usage"', searchFrom);
    if (usageIdx === -1) {
      return true;
    }
    const colonIdx = trimmedLine.indexOf(':', usageIdx + 7);
    if (colonIdx === -1) {
      return false;
    }
    let openIdx = colonIdx + 1;
    while (openIdx < trimmedLine.length && (trimmedLine[openIdx] === ' ' || trimmedLine[openIdx] === '\t')) {
      openIdx += 1;
    }
    if (trimmedLine[openIdx] !== '{') {
      // Null/non-object usage value: safe to skip, keep scanning for any later "usage"
      searchFrom = openIdx + 1;
      continue;
    }
    const closeIdx = trimmedLine.indexOf('}', openIdx + 1);
    if (closeIdx === -1) {
      return false;
    }
    const body = trimmedLine.slice(openIdx + 1, closeIdx);
    // Nested object inside usage (e.g. responseHeader): fall back to full JSON.parse
    if (body.includes('{')) {
      return false;
    }
    USAGE_KEY_CAPTURE_PATTERN.lastIndex = 0;
    let match;
    while ((match = USAGE_KEY_CAPTURE_PATTERN.exec(body)) !== null) {
      if (!KNOWN_USAGE_KEYS.has(match[1])) {
        return false;
      }
    }
    searchFrom = closeIdx + 1;
  }
}

function shouldParseUsageLine(trimmedLine) {
  if (SUSPECT_MODEL_PATTERN.test(trimmedLine)) {
    return true;
  }
  if (!HAS_NONEMPTY_MODEL_PATTERN.test(trimmedLine)) {
    return true;
  }
  if (!hasOnlyKnownFlatUsageKeys(trimmedLine)) {
    return true;
  }
  return false;
}

function scanRawRpcUsageArtifacts(sessionRoot, canonicalizeModelId, options = {}) {
  const rpcRoot = path.join(sessionRoot, '.token-monitor', 'rpc-cache', 'v1');
  const rawUnmapped = new Map();
  const unknownUsageFields = new Set();
  let scannedFiles = 0;
  const fullScan = options.fullScan === true;
  const cutoffMs = Date.now() - 30 * 24 * 60 * 60 * 1000;

  if (!fs.existsSync(rpcRoot)) {
    return { scannedFiles, rawUnmapped: [], unknownUsageFields: [] };
  }

  let sessionDirs = [];
  try {
    sessionDirs = fs.readdirSync(rpcRoot, { withFileTypes: true });
  } catch {
    return { scannedFiles, rawUnmapped: [], unknownUsageFields: [] };
  }

  for (const entry of sessionDirs) {
    if (!entry.isDirectory()) continue;
    const usagePath = path.join(rpcRoot, entry.name, 'usage.jsonl');
    let stat;
    try {
      stat = fs.statSync(usagePath);
    } catch {
      continue;
    }
    if (!stat.isFile() || stat.size === 0) continue;
    if (!fullScan && stat.mtimeMs < cutoffMs) continue;
    scannedFiles += 1;

    let content = '';
    try {
      content = fs.readFileSync(usagePath, 'utf8');
    } catch {
      continue;
    }

    for (const line of content.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      if (!shouldParseUsageLine(trimmed)) continue;
      let obj;
      try {
        obj = JSON.parse(trimmed);
      } catch {
        continue;
      }

      const raw = obj?.raw;
      const chatModel = raw?.chatModel;
      const usageObj = chatModel?.usage ?? raw?.usage ?? obj?.usage;
      if (usageObj && typeof usageObj === 'object' && !Array.isArray(usageObj)) {
        for (const key of Object.keys(usageObj)) {
          if (!KNOWN_USAGE_KEYS.has(key)) {
            unknownUsageFields.add(key);
          }
        }
      }

      const rawModelCandidate =
        raw?.responseModel
        || chatModel?.responseModel
        || obj?.responseModel
        || usageObj?.model
        || chatModel?.model
        || obj?.model
        || '';
      const rawModelStr = typeof rawModelCandidate === 'string' ? rawModelCandidate.trim() : '';
      const lowerRaw = rawModelStr.toLowerCase();
      const isRawPlaceholderOrUnknown =
        !rawModelStr
        || lowerRaw === 'unknown'
        || lowerRaw.startsWith('model_placeholder_');

      if (isRawPlaceholderOrUnknown) {
        const canonical = rawModelStr ? canonicalizeModelId(rawModelStr) : 'unknown';
        const resolvedToPlaceholderOrUnknown =
          canonical === 'unknown' || canonical.toLowerCase().startsWith('model_placeholder_');
        if (resolvedToPlaceholderOrUnknown) {
          const tokens = Number(obj?.totalTokens ?? 0) || 0;
          const key = rawModelStr || '(empty)';
          const existing = rawUnmapped.get(key) ?? {
            model: canonical,
            raw: [key],
            tokens: 0,
            sessions: new Set()
          };
          existing.tokens += tokens;
          existing.sessions.add(entry.name);
          rawUnmapped.set(key, existing);
        }
      }
    }
  }

  return {
    scannedFiles,
    rawUnmapped: Array.from(rawUnmapped.values())
      .map((item) => ({
        model: item.model,
        raw: item.raw,
        tokens: item.tokens,
        sessions: item.sessions.size
      }))
      .sort((a, b) => b.tokens - a.tokens),
    unknownUsageFields: Array.from(unknownUsageFields).sort()
  };
}

export function runHealthCheck(options = {}) {
  const sessionRoot = options.sessionRoot ?? path.join(os.homedir(), '.gemini', 'antigravity');
  const startMs = performance.now();
  const {
    canonicalizeModelId,
    LiteLlmPricingCatalog,
    loadConversationSummariesIndex,
    resolveConversationLabel,
    isUuidLabel
  } = loadCoreHelpersInMemory();
  const pricingCatalog = new LiteLlmPricingCatalog();
  const summariesIndex = loadConversationSummariesIndex(sessionRoot);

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

  // 2. Load sessions (read-only) & disk reconciliation
  const { dataDir, extraDataDirs } = resolveDataDirInfo(sessionRoot, options.dataDir ?? null);
  const { sessions, lastPollAt, corruptFiles } = loadAllPersistedSessions(dataDir);
  const sessionList = Object.values(sessions);
  const diskSessionIds = collectDiskSessionIds(sessionRoot);
  const missingFromState = [];
  for (const diskId of diskSessionIds) {
    if (!Object.prototype.hasOwnProperty.call(sessions, diskId)) {
      missingFromState.push(diskId);
    }
  }

  const nowMs = Date.now();
  const cutoff30d = nowMs - 30 * 24 * 60 * 60 * 1000;
  const pollAgeHours = lastPollAt ? Number(((nowMs - lastPollAt) / 3_600_000).toFixed(1)) : null;
  const isPollStale = lastPollAt !== null && nowMs - lastPollAt > 24 * 3_600_000;

  let activeCount = 0;
  let archivedCount = 0;
  let recent30dCount = 0;
  let recentReported = 0;
  let recentEstimated = 0;
  let recentRpc = 0;
  let recentFilesystem = 0;
  let activeUuidLabelCount = 0;
  let runtimeUuidLabelCount = 0;
  let totalSnapshots = 0;

  const modelStats = new Map();

  for (const sess of sessionList) {
    totalSnapshots += Array.isArray(sess?.snapshots) ? sess.snapshots.length : 0;
    if (sess?.lifecycle?.status === 'archived') archivedCount += 1;
    else {
      activeCount += 1;
      const lbl = typeof sess?.latest?.label === 'string' ? sess.latest.label.trim() : '';
      if (!lbl || isUuidLabel(lbl)) {
        activeUuidLabelCount += 1;
      }
      const sid = typeof sess?.latest?.sessionId === 'string' ? sess.latest.sessionId : '';
      const resolved = sid
        ? resolveConversationLabel(lbl || undefined, sid, summariesIndex).label
        : lbl;
      if (!resolved || isUuidLabel(resolved)) {
        runtimeUuidLabelCount += 1;
      }
    }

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

  // 3. Scan raw usage.jsonl before canonicalizeModelId fallback hides unknown/placeholder models
  const rawScan = scanRawRpcUsageArtifacts(sessionRoot, canonicalizeModelId, { fullScan: options.fullScan === true });
  const unmappedMap = new Map();
  for (const item of rawScan.rawUnmapped) {
    unmappedMap.set(item.raw[0] ?? item.model, item);
  }

  const unpricedBaselineModels = [];
  for (const stat of modelStats.values()) {
    const lowerCanonical = stat.canonical.toLowerCase();
    const isPlaceholder = lowerCanonical.startsWith('model_placeholder_') || lowerCanonical === 'unknown';
    if (isPlaceholder) {
      const key = Array.from(stat.rawSamples)[0] ?? stat.canonical;
      if (!unmappedMap.has(key)) {
        unmappedMap.set(key, {
          model: stat.canonical,
          raw: Array.from(stat.rawSamples).slice(0, 3),
          tokens: stat.tokens,
          sessions: stat.sessions
        });
      }
    } else if (!pricingCatalog.resolveModelPricing(stat.canonical)) {
      unpricedBaselineModels.push({
        model: stat.canonical,
        tokens: stat.tokens,
        recentTokens: stat.recentTokens,
        sessions: stat.sessions
      });
    }
  }

  const unmappedModels = Array.from(unmappedMap.values()).sort((a, b) => b.tokens - a.tokens);
  unpricedBaselineModels.sort((a, b) => b.tokens - a.tokens);

  // 4. Dedup index health (v3 primary, compatible with legacy v2/v1)
  const dedupV3Path = path.join(sessionRoot, '.token-monitor', 'dedup-index.v3.json');
  const dedupV2Path = path.join(sessionRoot, '.token-monitor', 'dedup-index.v2.json');
  const dedupV1Path = path.join(sessionRoot, '.token-monitor', 'dedup-index.v1.json');
  const hasV3 = fs.existsSync(dedupV3Path);
  const hasV2 = fs.existsSync(dedupV2Path);
  const hasV1 = fs.existsSync(dedupV1Path);
  const activeDedupPath = hasV3 ? dedupV3Path : (hasV2 ? dedupV2Path : dedupV1Path);
  let dedupIndex = {
    exists: false,
    versionFile: hasV3 ? 'v3' : (hasV2 ? 'v2' : (hasV1 ? 'v1' : null)),
    hasLegacyV2: hasV3 && hasV2,
    hasLegacyV1: hasV1,
    sizeBytes: 0,
    indexedSessions: 0,
    schemaVersion: null,
    corrupt: false
  };
  if (fs.existsSync(activeDedupPath)) {
    const st = fs.statSync(activeDedupPath);
    dedupIndex.exists = true;
    dedupIndex.sizeBytes = st.size;
    try {
      const parsed = JSON.parse(fs.readFileSync(activeDedupPath, 'utf8'));
      dedupIndex.schemaVersion = parsed?.schemaVersion ?? null;
      dedupIndex.indexedSessions = parsed?.sessions ? Object.keys(parsed.sessions).length : 0;
    } catch {
      dedupIndex.corrupt = true;
    }
  }

  // 5. Storage & native metadata DB health
  const stateFilePath = path.join(dataDir, 'monitor-state.json');
  const stateFileBytes = fs.existsSync(stateFilePath) ? fs.statSync(stateFilePath).size : 0;
  const summariesDbPath = path.join(sessionRoot, 'conversation_summaries.db');
  const summariesDbExists = fs.existsSync(summariesDbPath);
  const activeReadablePct = activeCount > 0 ? Number((((activeCount - activeUuidLabelCount) / activeCount) * 100).toFixed(1)) : 100;
  const runtimeReadablePct = activeCount > 0 ? Number((((activeCount - runtimeUuidLabelCount) / activeCount) * 100).toFixed(1)) : 100;

  const estimatedRatio = recent30dCount > 0 ? recentEstimated / recent30dCount : 0;
  const dedupSizeMiB = dedupIndex.sizeBytes / (1024 * 1024);
  const stateSizeMiB = stateFileBytes / (1024 * 1024);
  const hasFailures =
    !versionCheck.ok
    || corruptFiles.length > 0
    || unmappedModels.length > 0
    || dedupIndex.corrupt;

  return {
    elapsedMs: Number((performance.now() - startMs).toFixed(1)),
    hasFailures,
    version: {
      consistent: versionCheck.ok,
      repoVersion: versionCheck.expectedVersion,
      installedVersion,
      installedMatchesRepo: installedVersion === null ? null : installedVersion === versionCheck.expectedVersion
    },
    sessions: {
      dataDir,
      extraDataDirs,
      lastPollAt,
      pollAgeHours,
      isPollStale,
      corruptFiles,
      total: sessionList.length,
      diskTotal: diskSessionIds.size,
      missingFromStateCount: missingFromState.length,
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
      scannedUsageFiles: rawScan.scannedFiles,
      unmappedModels,
      unpricedBaselineModels,
      unknownUsageFields: rawScan.unknownUsageFields
    },
    dedupIndex: {
      ...dedupIndex,
      sizeMiB: Number(dedupSizeMiB.toFixed(2))
    },
    storage: {
      stateSizeMiB: Number(stateSizeMiB.toFixed(2)),
      totalSnapshots,
      summariesDbExists,
      summariesDbAvailable: summariesIndex.dbAvailable,
      summariesIndexedCount: summariesIndex.byId.size,
      activeUuidLabelCount,
      activeReadablePct,
      runtimeUuidLabelCount,
      runtimeReadablePct
    }
  };
}

function printHumanReport(r) {
  const statusTag = (cond, warnCond = false) => (cond ? '[PASS]' : warnCond ? '[WARN]' : '[FAIL]');

  console.log('==========================================================');
  console.log(' Antigravity TokenScope 本地健康巡检报告 (0 Token 只读)');
  console.log('==========================================================');

  const verOk = r.version.consistent && (r.version.installedMatchesRepo !== false);
  console.log(`${statusTag(verOk, r.version.consistent)} 1. 版本一致性: 仓库 v${r.version.repoVersion}` +
    (r.version.installedVersion ? ` | 本机已安装 v${r.version.installedVersion}` : ' | 本机尚未安装'));

  const stateFilesOk = r.sessions.corruptFiles.length === 0;
  const stateFreshOk = !r.sessions.isPollStale;
  console.log(`${statusTag(stateFilesOk && stateFreshOk, stateFilesOk)} 2. 会话账本 (${r.sessions.dataDir})`);
  console.log(`       入账会话 ${r.sessions.total} (活跃 ${r.sessions.active} / 归档 ${r.sessions.archived}) | 磁盘会话 ${r.sessions.diskTotal} | 漏采差异 ${r.sessions.missingFromStateCount} | 近30天 ${r.sessions.recent30d}`);
  if (r.sessions.lastPollAt !== null) {
    console.log(`       最近同步: ${new Date(r.sessions.lastPollAt).toLocaleString()} (${r.sessions.pollAgeHours}h 前)${r.sessions.isPollStale ? ' [STALE >24h]' : ''}`);
  }
  if (r.sessions.extraDataDirs.length > 0) {
    console.log(`       提示: 发现额外数据目录: ${r.sessions.extraDataDirs.join(', ')}`);
  }
  if (r.sessions.corruptFiles.length > 0) {
    for (const bad of r.sessions.corruptFiles) {
      console.log(`       [FAIL] 损坏状态文件: ${bad.file} (${bad.error})`);
    }
  }

  const accuracyOk = r.sessions.recent30d === 0 || r.sessions.estimatedRatioPct <= 15;
  console.log(`${statusTag(accuracyOk, true)} 3. 采集精度 (近30天): Reported=${r.sessions.recentReported}, Estimated=${r.sessions.recentEstimated} (${r.sessions.estimatedRatioPct}%) | RPC=${r.sessions.recentRpc}, FS=${r.sessions.recentFilesystem}`);

  const modelOk = r.models.unmappedModels.length === 0;
  console.log(`${statusTag(modelOk, false)} 4. 模型映射与兜底计价: 共 ${r.models.distinctCanonicalModels} 个规范模型 (已扫描 ${r.models.scannedUsageFiles} 份原始 usage.jsonl)`);
  if (r.models.unmappedModels.length > 0) {
    console.log(`       发现 ${r.models.unmappedModels.length} 个未映射占位/未知模型 (请补充 src/modelAliases.ts):`);
    for (const item of r.models.unmappedModels.slice(0, 8)) {
      console.log(`         - ${item.model} (raw: ${item.raw.join(', ')}) | ${item.tokens.toLocaleString()} tokens, ${item.sessions} sessions`);
    }
  }
  if (r.models.unknownUsageFields.length > 0) {
    console.log(`       [WARN] 发现未收录的原始 usage 字段: ${r.models.unknownUsageFields.join(', ')}`);
  }
  if (r.models.unpricedBaselineModels.length > 0) {
    console.log(`       提示: ${r.models.unpricedBaselineModels.length} 个模型未在内置 BASELINE_MODEL_PRICING 中 (依赖远程 LiteLLM JSON):`);
    for (const item of r.models.unpricedBaselineModels.slice(0, 8)) {
      console.log(`         - ${item.model} | ${item.tokens.toLocaleString()} tokens, ${item.sessions} sessions`);
    }
  }

  const indexOk = !r.dedupIndex.exists || (!r.dedupIndex.corrupt && r.dedupIndex.schemaVersion === 3 && r.dedupIndex.sizeMiB < 15);
  const legacyHints = [];
  if (r.dedupIndex.versionFile === 'v3') {
    if (r.dedupIndex.hasLegacyV2) legacyHints.push('v2');
    if (r.dedupIndex.hasLegacyV1) legacyHints.push('v1');
  }
  const indexNote = r.dedupIndex.versionFile === 'v2'
    ? ' (旧版 v2 索引，下次刷新将自动升级为紧凑 v3)'
    : r.dedupIndex.versionFile === 'v1'
      ? ' (旧版 v1 索引，下次刷新将自动升级为紧凑 v3)'
      : legacyHints.length > 0
        ? ` (存在旧版 ${legacyHints.join('/')} 残留索引，下次保存或 reset 将清理)`
        : '';
  console.log(`${statusTag(indexOk, !r.dedupIndex.corrupt)} 5. 增量去重索引: ` +
    (r.dedupIndex.exists
      ? `${r.dedupIndex.versionFile} (schema v${r.dedupIndex.schemaVersion}), ${r.dedupIndex.indexedSessions} 会话, ${r.dedupIndex.sizeMiB} MiB${indexNote}`
      : '尚未生成 (首次刷新后自动创建)'));

  if (r.storage) {
    const storageOk = r.storage.stateSizeMiB < 3.0 && r.storage.totalSnapshots < 10000;
    const summariesLabel = r.storage.summariesDbAvailable
      ? `有(${r.storage.summariesIndexedCount}条)`
      : (r.storage.summariesDbExists ? '存在但只读不可用' : '无');
    console.log(`${statusTag(storageOk, true)} 6. 存储与元数据健康: monitor-state.json ${r.storage.stateSizeMiB} MiB | 快照 ${r.storage.totalSnapshots} 条 | 落盘可读标题 ${r.storage.activeReadablePct}% | 运行时可读标题 ${r.storage.runtimeReadablePct}% (裸UUID ${r.storage.runtimeUuidLabelCount}) | summariesDB=${summariesLabel}`);
  }
  console.log(`----------------------------------------------------------`);
  console.log(`巡检完成，耗时 ${r.elapsedMs} ms`);
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  const args = parseCliArgs(process.argv.slice(2));
  const report = runHealthCheck(args);
  if (args.json) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    printHumanReport(report);
  }
  if (report.hasFailures) {
    process.exitCode = 1;
  }
}
