import { spawn, spawnSync } from 'child_process';
import * as fs from 'fs';
import * as fsp from 'fs/promises';
import * as http from 'http';
import * as os from 'os';
import * as path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const BUNDLE_BIN_DIR = path.join(ROOT_DIR, 'dist', 'antigravity-plugin', 'bin');
const DOCS_DIR = path.join(ROOT_DIR, 'docs');

const VIEW_WIDTH = 1280;
const VIEW_HEIGHT = 720;
const FPS = 12;

function formatLocalDate(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function buildDemoDashboardState(extraTodayTokens = 0) {
  const now = new Date();
  const nowMs = now.getTime();
  const heatmap = [];

  for (let offset = 165; offset >= 0; offset--) {
    const dt = new Date(now.getFullYear(), now.getMonth(), now.getDate() - offset);
    const key = formatLocalDate(dt);
    const dow = dt.getDay();

    // Deterministic rich pattern covering all 10 heatmap gradient levels
    const wave = Math.sin((180 - offset) * 0.23) * 0.5 + 0.5;
    const weekendFactor = dow === 0 || dow === 6 ? 0.25 : 1.0;
    const recentBoost = offset < 28 ? 1.45 : offset < 65 ? 1.15 : 0.75;
    const isZero = offset > 4 && ((offset * 17 + dow * 3) % 13 === 0);

    let total = 0;
    if (!isZero) {
      const base = (1_800_000 + wave * 34_000_000) * weekendFactor * recentBoost;
      const spike = offset === 2 || offset === 9 || offset === 18 || offset === 33 ? 2.1 : 1.0;
      total = Math.round(base * spike);
    }
    if (offset === 0) {
      total = 26_480_000 + extraTodayTokens;
    }

    const inputTokens = Math.round(total * 0.14);
    const outputTokens = Math.round(total * 0.032);
    const reasoningTokens = Math.round(total * 0.018);
    const cacheReadTokens = Math.max(0, total - inputTokens - outputTokens - reasoningTokens);
    const msgCount = total > 0 ? Math.max(4, Math.round(total / 210_000)) : 0;
    const sessionCount = total > 0 ? Math.max(1, Math.min(18, Math.round(total / 2_800_000))) : 0;
    const costUsd = Number(((inputTokens * 1.2 + outputTokens * 8 + reasoningTokens * 8 + cacheReadTokens * 0.15) / 1_000_000).toFixed(4));

    heatmap.push({
      date: key,
      totalTokens: total,
      sessionCount,
      inputTokens,
      outputTokens,
      cacheReadTokens,
      cacheWriteTokens: 0,
      reasoningTokens,
      costUsd,
      messageCount: msgCount,
      topModel: offset % 3 === 0 ? 'gemini-4-hydrogen' : 'gemini-3.8-flash',
      modelTokens: {
        'gemini-3.8-flash': Math.round(total * 0.54),
        'gemini-4-hydrogen': Math.round(total * 0.28),
        'gemini-4-neon': Math.round(total * 0.18)
      }
    });
  }

  const demoSessions = [
    {
      sessionId: 'demo-inc-dedup-engine',
      label: 'Incremental Dedup Index & Cache Pipeline',
      total: 42_680_000 + extraTodayTokens,
      delta: extraTodayTokens > 0 ? extraTodayTokens : 18_420,
      msg: 148,
      status: 'active',
      minsAgo: 1
    },
    {
      sessionId: 'demo-optical-ui-system',
      label: 'Optical Glass Design System & Dual-Theme UI',
      total: 31_920_000,
      delta: 6_240,
      msg: 112,
      status: 'active',
      minsAgo: 8
    },
    {
      sessionId: 'demo-sqlite-trajectory',
      label: 'Native node:sqlite Trajectory Reader',
      total: 24_510_000,
      delta: 0,
      msg: 94,
      status: 'active',
      minsAgo: 26
    },
    {
      sessionId: 'demo-heatmap-10step',
      label: '10-Step Progressive Heatmap Quantizer',
      total: 18_340_000,
      delta: 0,
      msg: 68,
      status: 'active',
      minsAgo: 54
    },
    {
      sessionId: 'demo-i18n-runtime',
      label: 'Bilingual Runtime Store & MCP App Host',
      total: 12_890_000,
      delta: 0,
      msg: 49,
      status: 'active',
      minsAgo: 120
    },
    {
      sessionId: 'demo-vitest-suite',
      label: 'Cross-Session Equivalence Test Suite',
      total: 9_640_000,
      delta: 0,
      msg: 37,
      status: 'archived',
      minsAgo: 420
    }
  ].map((item) => {
    const input = Math.round(item.total * 0.14);
    const output = Math.round(item.total * 0.032);
    const reasoning = Math.round(item.total * 0.018);
    const cacheRead = Math.max(0, item.total - input - output - reasoning);
    return {
      sessionId: item.sessionId,
      label: item.label,
      filePath: `~/.gemini/antigravity/brain/${item.sessionId}`,
      lastModifiedMs: nowMs - item.minsAgo * 60_000,
      status: item.status,
      lastSeenAt: nowMs - item.minsAgo * 60_000,
      mode: 'reported',
      source: 'rpc-artifact',
      messageCount: item.msg,
      latest: {
        inputTokens: input,
        outputTokens: output,
        cacheReadTokens: cacheRead,
        cacheWriteTokens: 0,
        reasoningTokens: reasoning,
        totalTokens: item.total
      },
      latestDelta: {
        inputTokens: Math.round(item.delta * 0.2),
        outputTokens: Math.round(item.delta * 0.1),
        cacheReadTokens: Math.round(item.delta * 0.7),
        cacheWriteTokens: 0,
        reasoningTokens: 0,
        totalTokens: item.delta
      },
      recentTotals: [
        Math.round(item.total * 0.25),
        Math.round(item.total * 0.42),
        Math.round(item.total * 0.68),
        Math.round(item.total * 0.85),
        item.total
      ],
      snapshotCount: 14,
      costUsd: Number(((input * 1.2 + output * 8 + reasoning * 8 + cacheRead * 0.15) / 1_000_000).toFixed(2)),
      cacheHitRate: Number(((cacheRead / Math.max(1, input + cacheRead)) * 100).toFixed(1)),
      primaryModel: item.status === 'active' ? 'gemini-4-hydrogen' : 'gemini-3.8-flash',
      models: ['gemini-4-hydrogen', 'gemini-3.8-flash'],
      workspaceUri: 'file:///demo/antigravity/tokenscope',
      workspaceName: 'antigravity/tokenscope',
      subagentCount: item.sessionId === 'demo-inc-dedup-engine' ? 4 : 0,
      rollupTokens: item.sessionId === 'demo-inc-dedup-engine' ? item.total + 11_200_000 : undefined,
      rollupCostUsd: item.sessionId === 'demo-inc-dedup-engine' ? 21.84 : undefined,
      activeDates: [formatLocalDate(now)]
    };
  });

  const totalTokens = heatmap.reduce((s, d) => s + d.totalTokens, 0);
  const totalCost = Number(heatmap.reduce((s, d) => s + d.costUsd, 0).toFixed(2));
  const totalMsgs = heatmap.reduce((s, d) => s + d.messageCount, 0);

  return {
    rootPath: '~/.gemini/antigravity',
    config: {
      useRpcExport: true,
      exportStepsJsonl: false,
      pollIntervalMs: 60000
    },
    lastPollAt: nowMs - (extraTodayTokens > 0 ? 500 : 14_000),
    syncStatus: 'idle',
    syncMessage: 'Incremental Ready',
    exportStatus: {
      status: 'idle',
      message: 'Incremental index up to date',
      lastExportAt: nowMs - 18_000,
      lastExportedCount: extraTodayTokens > 0 ? 1 : 0
    },
    sessions: demoSessions,
    summary: {
      sessionCount: 783,
      activeSessionCount: 512,
      archivedSessionCount: 271,
      messageCount: totalMsgs,
      changedSessionCount: extraTodayTokens > 0 ? 2 : 1,
      totalTokens,
      estimatedSessionCount: 0
    },
    pricing: {
      status: 'ready',
      totalCostUsd: totalCost,
      pricedModelCount: 5,
      unpricedModelCount: 0,
      missingModels: [],
      lastUpdatedAt: nowMs,
      message: 'LiteLLM Catalog Synced'
    },
    analytics: {
      activityHeatmap: heatmap,
      sourceBreakdown: [
        { source: 'rpc-artifact', sessionCount: 783, changedSessionCount: 2, totalTokens }
      ],
      modeBreakdown: [
        { mode: 'reported', sessionCount: 783, changedSessionCount: 2, totalTokens }
      ],
      modelUsage: [
        { model: 'gemini-3.8-flash', totalTokens: Math.round(totalTokens * 0.56), sessionCount: 420, costUsd: Number((totalCost * 0.42).toFixed(2)), pricingStatus: 'priced', cacheHitRate: 88.2, effectiveUsdPer1M: 0.19, estimatedCacheSavingsUsd: Number((totalCost * 1.8).toFixed(2)) },
        { model: 'gemini-4-hydrogen', totalTokens: Math.round(totalTokens * 0.24), sessionCount: 215, costUsd: Number((totalCost * 0.28).toFixed(2)), pricingStatus: 'priced', cacheHitRate: 87.4, effectiveUsdPer1M: 0.31, estimatedCacheSavingsUsd: Number((totalCost * 1.1).toFixed(2)) },
        { model: 'gemini-4-neon', totalTokens: Math.round(totalTokens * 0.11), sessionCount: 92, costUsd: Number((totalCost * 0.19).toFixed(2)), pricingStatus: 'priced', cacheHitRate: 79.6, effectiveUsdPer1M: 0.88, estimatedCacheSavingsUsd: Number((totalCost * 0.5).toFixed(2)) },
        { model: 'claude-4.6-sonnet', totalTokens: Math.round(totalTokens * 0.06), sessionCount: 38, costUsd: Number((totalCost * 0.09).toFixed(2)), pricingStatus: 'priced', cacheHitRate: 74.1, effectiveUsdPer1M: 1.42, estimatedCacheSavingsUsd: Number((totalCost * 0.22).toFixed(2)) },
        { model: 'gpt-oss-120b', totalTokens: Math.round(totalTokens * 0.03), sessionCount: 18, costUsd: Number((totalCost * 0.02).toFixed(2)), pricingStatus: 'priced', cacheHitRate: 82.0, effectiveUsdPer1M: 0.09, estimatedCacheSavingsUsd: Number((totalCost * 0.08).toFixed(2)) }
      ],
      workspaceUsage: [
        { workspaceUri: 'file:///demo/tokenscope', workspaceName: 'antigravity/tokenscope', totalTokens: Math.round(totalTokens * 0.42), costUsd: Number((totalCost * 0.44).toFixed(2)), sessionCount: 28, topLevelSessionCount: 6, subagentSessionCount: 22, cacheHitRate: 88.4, lastModifiedMs: nowMs - 60_000 },
        { workspaceUri: 'file:///demo/analytics', workspaceName: 'quant-research', totalTokens: Math.round(totalTokens * 0.31), costUsd: Number((totalCost * 0.29).toFixed(2)), sessionCount: 19, topLevelSessionCount: 5, subagentSessionCount: 14, cacheHitRate: 85.9, lastModifiedMs: nowMs - 480_000 },
        { workspaceUri: 'file:///demo/desktop', workspaceName: 'desktop-agent', totalTokens: Math.round(totalTokens * 0.17), costUsd: Number((totalCost * 0.16).toFixed(2)), sessionCount: 12, topLevelSessionCount: 4, subagentSessionCount: 8, cacheHitRate: 91.2, lastModifiedMs: nowMs - 1_500_000 },
        { workspaceUri: 'file:///demo/docs', workspaceName: 'docs-site', totalTokens: Math.round(totalTokens * 0.10), costUsd: Number((totalCost * 0.11).toFixed(2)), sessionCount: 7, topLevelSessionCount: 3, subagentSessionCount: 4, cacheHitRate: 84.3, lastModifiedMs: nowMs - 3_600_000 }
      ],
      rpcCoverage: {
        trackedSessions: 783,
        exportedSessions: 783,
        skippedSessions: 0,
        changedSessions: extraTodayTokens > 0 ? 2 : 1
      }
    },
    diagnostics: {
      stateFileBytes: 1_437_791,
      dedupIndexBytes: 3_711_959,
      archiveFileCount: 2,
      titleCoveragePct: 79.6,
      totalSnapshots: 2459,
      summariesDbAvailable: true,
      pricingSource: 'litellm'
    }
  };
}

function buildStageHtml() {
  const initialStateJson = JSON.stringify(buildDemoDashboardState(0));
  const refreshedStateJson = JSON.stringify(buildDemoDashboardState(12_480_000));

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: ${VIEW_WIDTH}px;
    height: ${VIEW_HEIGHT}px;
    overflow: hidden;
    background: #04080c;
    color: #1e293b;
    font-family: "Inter Variable", "PingFang SC", "Microsoft YaHei UI", system-ui, sans-serif;
  }
  .stage {
    position: relative;
    width: ${VIEW_WIDTH}px;
    height: ${VIEW_HEIGHT}px;
    overflow: hidden;
    background:
      radial-gradient(ellipse 68% 50% at 12% 4%, rgba(186, 230, 253, 0.72), transparent 62%),
      radial-gradient(ellipse 58% 46% at 92% 10%, rgba(224, 231, 255, 0.68), transparent 60%),
      radial-gradient(ellipse 52% 46% at 50% 96%, rgba(204, 251, 241, 0.42), transparent 64%),
      linear-gradient(155deg, #f1f5fa 0%, #fafcfe 100%);
    transition: background 0.45s ease;
  }
  .stage.theme-dark {
    background:
      radial-gradient(ellipse 68% 50% at 12% 4%, rgba(125, 211, 252, 0.14), transparent 62%),
      radial-gradient(ellipse 58% 46% at 92% 10%, rgba(165, 180, 252, 0.13), transparent 60%),
      linear-gradient(155deg, #0b111c 0%, #111a28 100%);
  }
  .grid-overlay {
    position: absolute;
    inset: 0;
    background-image: radial-gradient(rgba(100, 128, 164, 0.18) 1px, transparent 1px);
    background-size: 22px 22px;
    pointer-events: none;
  }
  .stage.theme-dark .grid-overlay {
    background-image: radial-gradient(rgba(186, 214, 245, 0.13) 1px, transparent 1px);
  }
  .hud-topbar {
    position: relative;
    z-index: 20;
    height: 38px;
    padding: 0 22px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    border-bottom: 1px solid rgba(148, 163, 184, 0.22);
    background: rgba(255, 255, 255, 0.62);
    backdrop-filter: blur(18px);
    transition: background 0.35s ease, border-color 0.35s ease;
  }
  .stage.theme-dark .hud-topbar {
    border-bottom-color: rgba(203, 224, 255, 0.12);
    background: rgba(15, 23, 38, 0.72);
  }
  .hud-left {
    display: flex;
    align-items: center;
    gap: 9px;
    font-family: "JetBrains Mono Variable", Consolas, monospace;
    font-size: 11px;
    letter-spacing: 0.08em;
    color: #0369a1;
    font-weight: 600;
  }
  .stage.theme-dark .hud-left {
    color: #bae6fd;
  }
  .hud-dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: #38bdf8;
    box-shadow: 0 0 8px rgba(56, 189, 248, 0.6);
  }
  .hud-scene {
    font-family: "JetBrains Mono Variable", Consolas, monospace;
    font-size: 10.5px;
    letter-spacing: 0.08em;
    padding: 3px 12px;
    border-radius: 999px;
    border: 1px solid rgba(148, 163, 184, 0.32);
    background: rgba(255, 255, 255, 0.78);
    color: #1e293b;
    font-weight: 600;
  }
  .stage.theme-dark .hud-scene {
    border-color: rgba(186, 224, 255, 0.24);
    background: rgba(24, 34, 52, 0.78);
    color: #e2e8f0;
  }
  .hud-right {
    font-family: "JetBrains Mono Variable", Consolas, monospace;
    font-size: 10px;
    letter-spacing: 0.06em;
    color: #64748b;
  }
  .stage.theme-dark .hud-right {
    color: #94a3b8;
  }
  .viewport-area {
    position: relative;
    z-index: 10;
    width: ${VIEW_WIDTH}px;
    height: ${VIEW_HEIGHT - 64}px;
    padding: 12px 18px;
    display: flex;
    gap: 14px;
    align-items: stretch;
  }
  .frame-shell {
    position: relative;
    border-radius: 14px;
    border: 1px solid rgba(148, 163, 184, 0.3);
    background: rgba(244, 248, 252, 0.92);
    box-shadow:
      0 18px 46px rgba(100, 116, 139, 0.14),
      inset 0 1px 0 rgba(255, 255, 255, 0.92);
    overflow: hidden;
    transition: width 0.45s cubic-bezier(0.22, 1, 0.36, 1), background 0.35s ease, border-color 0.35s ease;
  }
  .stage.theme-dark .frame-shell {
    border-color: rgba(203, 224, 255, 0.16);
    background: #0d131f;
    box-shadow:
      0 20px 52px rgba(3, 8, 18, 0.55),
      inset 0 1px 0 rgba(214, 232, 255, 0.14);
  }
  .dash-shell {
    width: 1244px;
    height: 632px;
    flex-shrink: 0;
  }
  .stage.dual-pane .dash-shell {
    width: 906px;
  }
  .side-shell {
    width: 0;
    height: 632px;
    opacity: 0;
    flex-shrink: 0;
    transition: width 0.45s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.35s ease;
  }
  .stage.dual-pane .side-shell {
    width: 324px;
    opacity: 1;
  }
  iframe {
    border: none;
    display: block;
    background: transparent;
  }
  #dashFrame {
    width: 1460px;
    height: 742px;
    transform-origin: top left;
    transform: scale(0.852);
    transition: transform 0.45s cubic-bezier(0.22, 1, 0.36, 1), width 0.45s cubic-bezier(0.22, 1, 0.36, 1);
  }
  .stage.dual-pane #dashFrame {
    width: 1180px;
    height: 822px;
    transform: scale(0.768);
  }
  #sideFrame {
    width: 344px;
    height: 672px;
    transform-origin: top left;
    transform: scale(0.94);
  }
  .hud-bottom {
    position: relative;
    z-index: 20;
    height: 26px;
    padding: 0 22px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-family: "JetBrains Mono Variable", Consolas, monospace;
    font-size: 9.5px;
    letter-spacing: 0.06em;
    color: #64748b;
    border-top: 1px solid rgba(148, 163, 184, 0.2);
    background: rgba(255, 255, 255, 0.65);
    backdrop-filter: blur(14px);
    transition: background 0.35s ease, border-color 0.35s ease;
  }
  .stage.theme-dark .hud-bottom {
    color: #94a3b8;
    border-top-color: rgba(203, 224, 255, 0.1);
    background: rgba(13, 19, 31, 0.78);
  }
  .hud-bottom strong { color: #0284c7; font-weight: 600; }
  .stage.theme-dark .hud-bottom strong { color: #7dd3fc; }
  .scan-line {
    position: absolute;
    left: 0;
    right: 0;
    height: 2px;
    top: -10px;
    z-index: 35;
    pointer-events: none;
    background: linear-gradient(90deg, transparent, rgba(56, 189, 248, 0.65), rgba(129, 140, 248, 0.75), transparent);
    box-shadow: 0 0 14px rgba(56, 189, 248, 0.35);
    opacity: 0;
  }
  .cursor-ring {
    position: fixed;
    width: 22px;
    height: 22px;
    border-radius: 50%;
    border: 2px solid #0284c7;
    background: rgba(56, 189, 248, 0.18);
    box-shadow: 0 0 12px rgba(56, 189, 248, 0.45);
    transform: translate(-50%, -50%) scale(1);
    z-index: 9999;
    pointer-events: none;
    opacity: 0;
    transition: transform 0.14s ease, opacity 0.2s ease;
  }
  .cursor-ring.clicking {
    transform: translate(-50%, -50%) scale(0.7);
    background: rgba(56, 189, 248, 0.45);
  }
</style>
</head>
<body>
  <div id="stage" class="stage">
    <div class="grid-overlay"></div>
    <div id="scanLine" class="scan-line"></div>
    <header class="hud-topbar">
      <div class="hud-left">
        <span class="hud-dot"></span>
        <span>ANTIGRAVITY TOKENSCOPE v1.6.0</span>
      </div>
      <div id="hudScene" class="hud-scene">01 // FROSTED TELEMETRY</div>
      <div class="hud-right">ZERO-INTRUSION · USD/CNY · BUDGET GUARD · ZH / EN</div>
    </header>
    <main class="viewport-area">
      <div class="frame-shell dash-shell">
        <iframe id="dashFrame" src="/dashboard.html"></iframe>
      </div>
      <div class="frame-shell side-shell">
        <iframe id="sideFrame" src="/sidebar.html"></iframe>
      </div>
    </main>
    <footer class="hud-bottom">
      <span><strong>ENGINE</strong> DEDUP-V3 · POST-DEDUP DELTAS · MATRIX · SIDEBAR COCKPIT</span>
      <span><strong>PROTOCOL</strong> SEP-1865 MCP APP · 100% LOCAL · MIT</span>
    </footer>
    <div id="cursorRing" class="cursor-ring"></div>
  </div>
  <script>
    const INITIAL_STATE = ${initialStateJson};
    const REFRESHED_STATE = ${refreshedStateJson};
    let activeState = INITIAL_STATE;

    window.addEventListener('message', (event) => {
      const msg = event.data;
      if (!msg || typeof msg !== 'object' || msg.jsonrpc !== '2.0') return;
      const target = event.source;
      if (!target) return;

      if (msg.method === 'ui/initialize' && msg.id !== undefined) {
        target.postMessage({
          jsonrpc: '2.0',
          id: msg.id,
          result: {
            protocolVersion: '2026-01-26',
            hostInfo: { name: 'Antigravity', version: '2.0.0' },
            hostCapabilities: { serverTools: {} },
            hostContext: { theme: 'light' }
          }
        }, '*');
        return;
      }

      if (msg.method === 'ui/notifications/initialized') {
        target.postMessage({
          jsonrpc: '2.0',
          method: 'ui/notifications/host-context-changed',
          params: { theme: 'light' }
        }, '*');
        target.postMessage({
          jsonrpc: '2.0',
          method: 'ui/notifications/tool-result',
          params: {
            content: [{ type: 'text', text: 'ok' }],
            structuredContent: activeState
          }
        }, '*');
        return;
      }

      if (msg.method === 'tools/call' && msg.id !== undefined) {
        const toolName = msg.params && msg.params.name;
        if (toolName === 'app_list_sessions') {
          target.postMessage({
            jsonrpc: '2.0',
            id: msg.id,
            result: {
              content: [{ type: 'text', text: 'ok' }],
              structuredContent: {
                items: activeState.sessions,
                totalFiltered: activeState.sessions.length,
                totalSessions: activeState.summary.sessionCount,
                page: 1,
                pageSize: 20,
                workspaceOptions: [
                  { uri: 'file:///demo/antigravity/tokenscope', name: 'antigravity/tokenscope', count: activeState.sessions.length }
                ],
                modelOptions: [
                  { model: 'gemini-4-hydrogen', count: 5 },
                  { model: 'gemini-3.8-flash', count: 6 }
                ]
              }
            }
          }, '*');
          return;
        }
        const isRefresh = Boolean(msg.params && msg.params.arguments && msg.params.arguments.refresh);
        const delayMs = isRefresh ? 420 : 20;
        if (isRefresh) {
          activeState = REFRESHED_STATE;
        }
        setTimeout(() => {
          target.postMessage({
            jsonrpc: '2.0',
            id: msg.id,
            result: {
              content: [{ type: 'text', text: 'ok' }],
              structuredContent: activeState
            }
          }, '*');
          if (isRefresh) {
            const sideWin = document.getElementById('sideFrame').contentWindow;
            if (sideWin) {
              sideWin.postMessage({
                jsonrpc: '2.0',
                method: 'ui/notifications/tool-result',
                params: {
                  content: [{ type: 'text', text: 'ok' }],
                  structuredContent: activeState
                }
              }, '*');
            }
          }
        }, delayMs);
      }
    });

    window.__demoApi = {
      setScene(label, dualPane) {
        document.getElementById('hudScene').textContent = label;
        const stage = document.getElementById('stage');
        if (dualPane) stage.classList.add('dual-pane');
        else stage.classList.remove('dual-pane');
      },
      setTheme(theme) {
        const stage = document.getElementById('stage');
        if (theme === 'dark') stage.classList.add('theme-dark');
        else stage.classList.remove('theme-dark');
        for (const id of ['dashFrame', 'sideFrame']) {
          const win = document.getElementById(id)?.contentWindow;
          if (win) {
            win.postMessage({
              jsonrpc: '2.0',
              method: 'ui/notifications/host-context-changed',
              params: { theme }
            }, '*');
          }
        }
      },
      setScanY(y, opacity) {
        const line = document.getElementById('scanLine');
        line.style.top = y + 'px';
        line.style.opacity = String(opacity);
      },
      setCursor(x, y, visible, clicking) {
        const c = document.getElementById('cursorRing');
        c.style.left = x + 'px';
        c.style.top = y + 'px';
        c.style.opacity = visible ? '1' : '0';
        if (clicking) c.classList.add('clicking');
        else c.classList.remove('clicking');
      },
      getDashTargetPos(selector, nth = 0) {
        const frame = document.getElementById('dashFrame');
        const doc = frame.contentDocument;
        if (!doc) return null;
        const list = doc.querySelectorAll(selector);
        const el = list[nth];
        if (!el) return null;
        const r = el.getBoundingClientRect();
        const fr = frame.getBoundingClientRect();
        const scale = fr.width / frame.offsetWidth;
        return {
          x: fr.left + (r.left + r.width / 2) * scale,
          y: fr.top + (r.top + r.height / 2) * scale
        };
      },
      triggerDashHover(selector, nth = 0) {
        const frame = document.getElementById('dashFrame');
        const doc = frame.contentDocument;
        const el = doc && doc.querySelectorAll(selector)[nth];
        if (!el) return false;
        el.dispatchEvent(new MouseEvent('mouseenter', { bubbles: false }));
        return true;
      },
      triggerDashLeave(selector, nth = 0) {
        const frame = document.getElementById('dashFrame');
        const doc = frame.contentDocument;
        const el = doc && doc.querySelectorAll(selector)[nth];
        if (!el) return false;
        el.dispatchEvent(new MouseEvent('mouseleave', { bubbles: false }));
        return true;
      },
      clickDash(selector, nth = 0) {
        const frame = document.getElementById('dashFrame');
        const doc = frame.contentDocument;
        const el = doc && doc.querySelectorAll(selector)[nth];
        if (!el) return false;
        el.click();
        return true;
      },
      isReady() {
        const dDoc = document.getElementById('dashFrame').contentDocument;
        const sDoc = document.getElementById('sideFrame').contentDocument;
        return Boolean(
          dDoc && dDoc.querySelector('.hero-dual-grid') && dDoc.querySelectorAll('.heatmap-cell').length > 20 &&
          sDoc && sDoc.querySelector('.dual-focal-grid')
        );
      }
    };
  </script>
</body>
</html>`;
}

function findBrowserExecutable() {
  const candidates = [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'
  ];
  for (const exe of candidates) {
    if (fs.existsSync(exe)) {
      return exe;
    }
  }
  throw new Error('Neither Chrome nor Edge executable was found.');
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function startLocalServer(dashHtml, sideHtml, stageHtml) {
  const server = http.createServer((req, res) => {
    const reqUrl = (req.url || '/').split('?')[0];
    if (reqUrl === '/' || reqUrl === '/index.html') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(stageHtml);
      return;
    }
    if (reqUrl === '/dashboard.html') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(dashHtml);
      return;
    }
    if (reqUrl === '/sidebar.html') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(sideHtml);
      return;
    }
    res.writeHead(404);
    res.end('Not found');
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  return { server, url: `http://127.0.0.1:${address.port}/` };
}

async function launchHeadlessChrome(exePath, profileDir) {
  const proc = spawn(
    exePath,
    [
      '--headless=new',
      '--disable-gpu',
      '--no-sandbox',
      '--no-first-run',
      '--no-default-browser-check',
      '--remote-debugging-port=0',
      `--user-data-dir=${profileDir}`,
      `--window-size=${VIEW_WIDTH},${VIEW_HEIGHT}`,
      '--force-device-scale-factor=1',
      '--hide-scrollbars',
      'about:blank'
    ],
    { stdio: ['ignore', 'ignore', 'pipe'] }
  );

  const port = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Timed out waiting for Chrome DevTools port.')), 15000);
    let stderrBuf = '';
    proc.stderr.on('data', (chunk) => {
      stderrBuf += chunk.toString('utf8');
      const m = stderrBuf.match(/DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)\//);
      if (m) {
        clearTimeout(timer);
        resolve(Number(m[1]));
      }
    });
    proc.on('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`Chrome exited prematurely with code ${code}: ${stderrBuf}`));
    });
  });

  const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  const pageTarget = targets.find((t) => t.type === 'page') || targets[0];
  if (!pageTarget?.webSocketDebuggerUrl) {
    throw new Error('No page WebSocket debugger URL found.');
  }

  return { proc, wsUrl: pageTarget.webSocketDebuggerUrl };
}

class CdpClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.nextId = 1;
    this.pending = new Map();
  }

  async connect() {
    await new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve, { once: true });
      this.ws.addEventListener('error', reject, { once: true });
    });
    this.ws.addEventListener('message', (event) => {
      const payload = JSON.parse(String(event.data));
      if (payload.id && this.pending.has(payload.id)) {
        const { resolve, reject } = this.pending.get(payload.id);
        this.pending.delete(payload.id);
        if (payload.error) reject(new Error(payload.error.message || JSON.stringify(payload.error)));
        else resolve(payload.result);
      }
    });
  }

  send(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async evalJs(expression) {
    const res = await this.send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true
    });
    if (res.exceptionDetails) {
      throw new Error(`Runtime.evaluate exception: ${JSON.stringify(res.exceptionDetails)}`);
    }
    return res.result?.value;
  }

  close() {
    try {
      this.ws.close();
    } catch {}
  }
}

async function run() {
  const dashHtmlPath = path.join(BUNDLE_BIN_DIR, 'dashboard.html');
  const sideHtmlPath = path.join(BUNDLE_BIN_DIR, 'sidebar.html');
  if (!fs.existsSync(dashHtmlPath) || !fs.existsSync(sideHtmlPath)) {
    throw new Error('Missing built plugin HTML files. Run `npm run build:plugin` first.');
  }

  const [dashHtml, sideHtml] = await Promise.all([
    fsp.readFile(dashHtmlPath, 'utf8'),
    fsp.readFile(sideHtmlPath, 'utf8')
  ]);
  const stageHtml = buildStageHtml();

  const tempRoot = await fsp.mkdtemp(path.join(os.tmpdir(), 'tokenscope-demo-'));
  const framesDir = path.join(tempRoot, 'frames');
  const profileDir = path.join(tempRoot, 'chrome-profile');
  await fsp.mkdir(framesDir, { recursive: true });
  await fsp.mkdir(profileDir, { recursive: true });
  await fsp.mkdir(DOCS_DIR, { recursive: true });

  const { server, url } = await startLocalServer(dashHtml, sideHtml, stageHtml);
  let browserProc = null;
  let cdp = null;

  try {
    const browserExe = findBrowserExecutable();
    console.log('[render-demo-gif] Launching browser:', browserExe);
    const launched = await launchHeadlessChrome(browserExe, profileDir);
    browserProc = launched.proc;
    cdp = new CdpClient(launched.wsUrl);
    await cdp.connect();

    await cdp.send('Page.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: VIEW_WIDTH,
      height: VIEW_HEIGHT,
      deviceScaleFactor: 1,
      mobile: false
    });
    await cdp.send('Page.navigate', { url });

    // Wait for both iframes to complete MCP App handshake & render telemetry
    let ready = false;
    for (let i = 0; i < 60; i++) {
      ready = Boolean(await cdp.evalJs('window.__demoApi && window.__demoApi.isReady()'));
      if (ready) break;
      await sleep(150);
    }
    if (!ready) {
      throw new Error('Timed out waiting for dashboard & sidebar iframes to hydrate.');
    }
    await sleep(300);

    let frameIndex = 0;
    const screenshotPaths = [];
    const captureFrame = async (saveAsKeyFrame = false) => {
      const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' });
      const buf = Buffer.from(data, 'base64');
      const filePath = path.join(framesDir, `frame_${String(frameIndex).padStart(4, '0')}.png`);
      await fsp.writeFile(filePath, buf);
      screenshotPaths.push(filePath);
      if (saveAsKeyFrame) {
        await fsp.writeFile(path.join(DOCS_DIR, 'screenshot.png'), buf);
      }
      frameIndex += 1;
    };

    // Scene 1 (0 - 20): B++ Light Frosted Telemetry Intro with subtle light sweep
    await cdp.evalJs(`window.__demoApi.setTheme('light'); window.__demoApi.setScene('01 // FROSTED TELEMETRY · LIGHT', false)`);
    for (let f = 0; f < 20; f++) {
      const y = -8 + (f / 16) * (VIEW_HEIGHT + 24);
      const opacity = f < 16 ? 0.85 : 0;
      await cdp.evalJs(`window.__demoApi.setScanY(${y.toFixed(1)}, ${opacity})`);
      await captureFrame(f === 18);
      await sleep(30);
    }

    // Scene 2 (20 - 44): Smooth Trend Crosshair & Heatmap Inspection
    await cdp.evalJs(`window.__demoApi.setScene('02 // TREND RETICLE & HEATMAP', false)`);
    const cell1 = await cdp.evalJs(`window.__demoApi.getDashTargetPos('.trend-svg rect[role="button"]', 21)`);
    const cell2 = await cdp.evalJs(`window.__demoApi.getDashTargetPos('.heatmap-cell:not(.heatmap-cell--zero)', 130)`);
    for (let f = 0; f < 24; f++) {
      if (f === 2 && cell1) {
        await cdp.evalJs(`window.__demoApi.setCursor(${cell1.x.toFixed(1)}, ${cell1.y.toFixed(1)}, true, false)`);
        await cdp.evalJs(`window.__demoApi.triggerDashHover('.trend-svg rect[role="button"]', 21)`);
      } else if (f === 12 && cell2) {
        await cdp.evalJs(`window.__demoApi.triggerDashLeave('.trend-svg rect[role="button"]', 21)`);
        await cdp.evalJs(`window.__demoApi.setCursor(${cell2.x.toFixed(1)}, ${cell2.y.toFixed(1)}, true, false)`);
        await cdp.evalJs(`window.__demoApi.triggerDashHover('.heatmap-cell:not(.heatmap-cell--zero)', 130)`);
      } else if (f === 23) {
        await cdp.evalJs(`window.__demoApi.triggerDashLeave('.heatmap-cell:not(.heatmap-cell--zero)', 130)`);
      }
      await captureFrame();
      await sleep(35);
    }

    // Scene 3 (44 - 66): Streamlined 3-Tab Architecture (Sessions Tab -> Overview)
    await cdp.evalJs(`window.__demoApi.setScene('03 // SESSIONS TAB & FILTERS', false)`);
    const sessionsTabPos = await cdp.evalJs(`window.__demoApi.getDashTargetPos('.tab-pill', 1)`);
    const overviewTabPos = await cdp.evalJs(`window.__demoApi.getDashTargetPos('.tab-pill', 0)`);
    for (let f = 0; f < 22; f++) {
      if (f === 2 && sessionsTabPos) {
        await cdp.evalJs(`window.__demoApi.setCursor(${sessionsTabPos.x.toFixed(1)}, ${sessionsTabPos.y.toFixed(1)}, true, true)`);
      } else if (f === 4 && sessionsTabPos) {
        await cdp.evalJs(`window.__demoApi.clickDash('.tab-pill', 1)`);
        await cdp.evalJs(`window.__demoApi.setCursor(${sessionsTabPos.x.toFixed(1)}, ${sessionsTabPos.y.toFixed(1)}, true, false)`);
      } else if (f === 17 && overviewTabPos) {
        await cdp.evalJs(`window.__demoApi.setCursor(${overviewTabPos.x.toFixed(1)}, ${overviewTabPos.y.toFixed(1)}, true, true)`);
      } else if (f === 19 && overviewTabPos) {
        await cdp.evalJs(`window.__demoApi.clickDash('.tab-pill', 0)`);
        await cdp.evalJs(`window.__demoApi.setCursor(${overviewTabPos.x.toFixed(1)}, ${overviewTabPos.y.toFixed(1)}, true, false)`);
      }
      await captureFrame();
      await sleep(35);
    }

    // Scene 4 (66 - 88): Instant Bilingual Switch (ZH -> EN) & Cool Mist Dark Theme
    await cdp.evalJs(`window.__demoApi.setScene('04 // DARK FROST THEME · EN', false)`);
    const langPos = await cdp.evalJs(`window.__demoApi.getDashTargetPos('.chip-btn', 2)`);
    for (let f = 0; f < 22; f++) {
      if (f === 3 && langPos) {
        await cdp.evalJs(`window.__demoApi.setCursor(${langPos.x.toFixed(1)}, ${langPos.y.toFixed(1)}, true, true)`);
      } else if (f === 5 && langPos) {
        await cdp.evalJs(`window.__demoApi.clickDash('.chip-btn', 2)`);
        await cdp.evalJs(`window.__demoApi.setTheme('dark')`);
        await cdp.evalJs(`window.__demoApi.setCursor(${langPos.x.toFixed(1)}, ${langPos.y.toFixed(1)}, true, false)`);
      } else if (f === 14) {
        await cdp.evalJs(`window.__demoApi.setCursor(0, 0, false, false)`);
      }
      await captureFrame();
      await sleep(40);
    }

    // Scene 5 (88 - 110): Dual-Pane Official Native Plugin Showcase (Dark Frost)
    await cdp.evalJs(`window.__demoApi.setScene('05 // DUAL-PANE NATIVE PLUGIN', true)`);
    for (let f = 0; f < 22; f++) {
      await captureFrame();
      await sleep(40);
    }

    console.log(`[render-demo-gif] Captured ${frameIndex} frames. Encoding GIF via ffmpeg...`);

    const inputPattern = path.join(framesDir, 'frame_%04d.png');
    const palettePath = path.join(tempRoot, 'palette.png');
    const outGifPath = path.join(DOCS_DIR, 'demo.gif');

    const runFfmpeg = (args) => {
      const res = spawnSync('ffmpeg', args, { encoding: 'utf8' });
      if (res.status !== 0) {
        throw new Error(`ffmpeg failed: ${res.stderr}`);
      }
    };

    runFfmpeg([
      '-y', '-framerate', String(FPS), '-i', inputPattern,
      '-vf', 'palettegen=max_colors=256:stats_mode=diff',
      palettePath
    ]);
    runFfmpeg([
      '-y', '-framerate', String(FPS), '-i', inputPattern, '-i', palettePath,
      '-lavfi', 'paletteuse=dither=sierra2_4a:diff_mode=rectangle',
      outGifPath
    ]);

    let gifStat = await fsp.stat(outGifPath);
    if (gifStat.size > 4.2 * 1024 * 1024) {
      console.log(`[render-demo-gif] GIF size ${(gifStat.size / 1024 / 1024).toFixed(2)} MiB > 4.2 MiB, optimizing scale to 1080px...`);
      runFfmpeg([
        '-y', '-framerate', String(FPS), '-i', inputPattern,
        '-vf', 'scale=1080:-1:flags=lanczos,palettegen=max_colors=192:stats_mode=diff',
        palettePath
      ]);
      runFfmpeg([
        '-y', '-framerate', String(FPS), '-i', inputPattern, '-i', palettePath,
        '-lavfi', 'scale=1080:-1:flags=lanczos[x];[x][1:v]paletteuse=dither=sierra2_4a:diff_mode=rectangle',
        outGifPath
      ]);
      gifStat = await fsp.stat(outGifPath);
    }

    const pngStat = await fsp.stat(path.join(DOCS_DIR, 'screenshot.png'));
    console.log(`[render-demo-gif] Done! demo.gif: ${(gifStat.size / 1024).toFixed(1)} KiB, screenshot.png: ${(pngStat.size / 1024).toFixed(1)} KiB`);
  } finally {
    if (cdp) cdp.close();
    if (browserProc) {
      try {
        browserProc.kill();
      } catch {}
    }
    server.close();
    await fsp.rm(tempRoot, { recursive: true, force: true }).catch(() => {});
  }
}

run().catch((err) => {
  console.error('[render-demo-gif] Failed:', err);
  process.exit(1);
});

