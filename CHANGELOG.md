# Changelog

All notable changes to **Antigravity TokenScope** are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [1.5.0] - 2026-12-25

### Added
- **Native SQLite Metadata Enrichment (`src/rpc/conversationSummariesReader.ts`)**: Read-only reader for `~/.gemini/antigravity/conversation_summaries.db` (`conversation_summaries` + `conversation_parents`) cached by `db + wal` stat signatures. Replaces bare UUID session labels with real titles (raising live active title coverage from `7.2%` to `76.8%` on real histories), resolves normalized project workspace names, and maps subagent-to-parent hierarchies.
- **Workspace Attribution & Subagent Rollups**: Added `WorkspaceBreakdown.svelte` ranking project workspaces by estimated USD cost, tokens, top-level/subagent counts, and cache hit rate, plus parent-session cost/token rollups (`rollupTokens`, `rollupCostUsd`, `subagentCount`).
- **Full-History MCP Session Query & Redacted Export**: Added app-only MCP tools `app_list_sessions` (search, status/mode/workspace/model filter, `flat`/`grouped` view, sort, pagination across all tracked sessions — eliminating the 150-session / 700 KiB view truncation) and `app_export_sessions` (full CSV/JSON export with optional `redacted: true` mode).
- **Frontend Telemetry & UX Upgrades**:
  - Live **5-minute Prompt Cache TTL** indicator (`Warm / Cooling / Cold`) in both `HeaderBar` and `SidebarKpi` (connecting `computeCacheTtlFreshness`).
  - Manual **Theme Switcher** (`Auto / Light / Dark`) persisted in `localStorage` via `themeBridge.ts`.
  - **Export Dropdown Menu** in `HeaderBar`: Daily CSV, full **Sessions CSV**, full JSON, and Redacted JSON.
  - **KpiStrip Insights**: Today vs. yesterday delta chip, active-day streak badge, and projected monthly burn rate.
  - **Trend & Heatmap Cross-Linking**: Added `180d` trend range, average reference line, top-model tooltips/popovers, keyboard-accessible date selection linking into `TokenBreakdownPanel`, and estimated **cache savings ($)**.
  - **Model Efficiency & Click-to-Filter**: Expanded `ModelUsageBreakdown` with per-model `input/output/cache/reasoning`, `cacheHitRate`, `effectiveUsdPer1M`, `estimatedCacheSavingsUsd`, and `Cache %` sort toggle; clicking any model or workspace jumps directly to filtered `Sessions`.
  - **System Diagnostics Card**: Added storage size, dedup index size, title coverage %, retained snapshots, and pricing source readouts in `SystemStatus.svelte`, and upgraded `scripts/health-check.mjs` with check #6 (`存储与元数据健康`).

### Fixed
- **RPC Coverage Accounting**: Fixed `rpcCoverage.skippedSessions` returning `0` when all sessions were cached and `lastExportedCount === 0` (now tracks whether an export cycle has completed via `lastExportAt`).
- **Accessibility Warning**: Added keyboard handler (`Enter` / `Space`) to interactive date slots in `UsageTrendChart.svelte`, bringing `svelte-check` to `0 errors, 0 warnings`.

### Performance
- **Snapshot Storage Slimming**: Switched `SnapshotStore` to compact JSON serialization and lowered default `historyLimit` / retained snapshot cap from `120` to `24` (preserving `recentTotals.slice(-12)` and latest deltas while shrinking real `monitor-state.json` by ~52%, from `3.59–3.74 MB` to `1.72 MiB`).

## [1.4.1] - 2026-12-24

### Performance
- **Faster MCP Cold-Start Handshake**: Reordered `src/mcp/server.ts` so `server.connect(transport)` completes before asynchronous snapshot hydration (`setImmediate`), ensuring `initialize`, `tools/list`, and `resources/list` respond immediately.
- **Deferred Warm-Start Background Sync**: Delayed warm-start background `exportNow()` by `3s` (with clean timer disposal on shutdown) so Antigravity startup no longer contends for CPU and disk I/O with initial session export.
- **UI HTML Bundle Caching**: Added `path + mtimeMs + size` in-memory caching inside `readUiHtml()` to avoid repeatedly reading ~1 MiB single-file HTML bundles from disk.

## [1.4.0] - 2026-12-21

### Changed
- **Ethereal Frosted Telemetry Redesign (Option B++)**: Rebuilt both the dashboard and sidebar around an ultra-pale frosted matte glass aesthetic with soft diffused aurora light washes, a 22px micro dot-matrix canvas, 1px specular top rims, precision L-shaped corner brackets (`.tech-corners`), micro-ruler tick strips (`.micro-ruler`), and fully balanced light and cool mist-slate dark themes (replacing legacy neon green glow).
- **Offline Embedded Variable Typography**: Added `@fontsource-variable/inter` (latin, 47.2 KiB) and `@fontsource-variable/jetbrains-mono` (latin, 39.5 KiB) via `scripts/generate-embedded-fonts.mjs` as inline Base64 `@font-face` rules (115.9 KiB CSS), paired with modern CJK system fallbacks (`PingFang SC`, `HarmonyOS Sans SC`, `Microsoft YaHei UI`). Hero metrics now use crisp `Inter Variable` 600 with `tabular-nums` instead of `Consolas 300`.
- **Single-Source Design Tokens**: Consolidated four duplicated theme CSS blocks into `src/webview/styles/designTokens.mjs` shared by VS Code Webviews (`getWebviewHtml.ts`, `getSidebarHtml.ts`) and Antigravity MCP App bundles (`scripts/build-plugin.mjs`), and added `font-src data:` to VS Code Webview CSP headers.
- **Streamlined Three-Tab Dashboard Architecture**: Replaced the crowded single-page stack with a floating frosted header containing **`Overview / Sessions / System`** tabs (`总览 / 会话 / 系统`), a geometric HUD viewfinder logo, compact countdown ring, and grouped `CSV / JSON / EN` micro-chips.

### Added
- **Hero Sparklines & Smooth Trend Reticle**: Added real-data SVG mini sparklines inside `KpiStrip` focal cards (derived from `activityHeatmap`), and upgraded `UsageTrendChart` to smooth Bezier area curves with gradient fills, dashed gridlines, vertical crosshair reticles, and frosted floating tooltips across `Tokens / Est. Cost / Cache Hit`.

## [1.3.0] - 2026-12-20

### Added
- **Interactive Daily Trend Chart (`UsageTrendChart.svelte`)**: Added a zero-dependency SVG trend chart switching between **`7d / 30d / 90d`** windows and **`Tokens / Est. Cost / Cache Hit`** metrics with period totals, peak day, daily average, and hover readouts.
- **Period Switcher for Token Mix**: Added **`Today / Month / 30d`** switcher in `TokenBreakdownPanel` backed by existing heatmap bins (`last30DaysUsage`).
- **Session Deck Controls & Truncation Banner**: Added live search (label/ID), status/mode filters (`All / Active / Archived / Reported / Estimated`), sortable columns, 20-item pagination, and an explicit banner when MCP payload caps truncate the loaded session list.
- **Model Distribution Controls**: Added **`Tokens / Cost`** sort toggle, cost share percentages, and collapsible default top-6 view in `ModelUsage`.
- **Pipeline Controls & One-Click Export**: Wired **Force Export All** and **Reset Cache** (with inline confirmation) into `SystemStatus` for both MCP and VS Code hosts, and added pure-frontend **CSV (UTF-8 BOM) / JSON** report export buttons in `HeaderBar`.
- **Gemini 4 Helium Support**: Mapped `MODEL_PLACEHOLDER_M557` to `gemini-4-helium` with display name and baseline pricing aligned with `gemini-4-hydrogen` (`analysis-v11-gemini4-helium`).

### Fixed
- **VS Code Light Theme & Narrow Sidebar Polish**: Added full `:root[data-theme="light"]` / `body.vscode-light` palettes to `getWebviewHtml.ts` and `getSidebarHtml.ts`, replaced hardcoded dark-mode rgba glows across components, fixed `SidebarKpi` narrow single-column breakpoint, prevented layout shift in `SidebarHeatmap`, showed full session name/ID tooltips with 15s relative-time ticks and expand caps in `SidebarSessionList`, fixed `SessionLeaderboard` column widths (`110%` -> `100%`) and `SparkBars` clipping, fixed `formatCompact` rounding boundary (`999,950` -> `1.0M`), and removed unused components (`InsightRail.svelte`, `TokenMixBar.svelte`) and dead `tokenBreakdown` derivation.
- **Backend Reliability Hardening**: Added token-verified `PollLock.release()`, empty-lock grace window, retry cap, and `EPERM` handling; added `sessionId` path traversal validation and Windows atomic write retries in `RpcArtifactStore`; fixed Protobuf varint truncation checks, `isSafeInteger` guards, and last-one-wins field lookup in `sqliteTrajectoryReader.ts`; prevented cold-start double `exportNow` race and unsafe console JSON serialization in `src/mcp/server.ts`; fixed duplicate `onDidChange` registration and missing `forceRefresh: true` in `src/extension.ts`.

### Changed
- **GitHub Actions Node 24 Readiness**: Upgraded `actions/checkout` and `actions/setup-node` to `@v7` in `ci.yml` and `release.yml` (with `persist-credentials: false` on release checkout) and aligned `mcp-server.cjs` build target to `node22`.

## [1.2.3] - 2026-12-14

### Fixed
- **Incremental Export Loop & RPC Safety**: Changed `shouldExport()` timestamp check from `!==` to monotonic `>` so local file mtimes slightly newer than RPC summaries no longer trigger infinite full re-exports; stopped empty-usage sessions from unconditionally forcing re-export every poll; guarded against overwriting non-empty `usage.jsonl` when RPC metadata transiently returns empty; isolated multi-connection failures in `listTrajectories()` with per-cycle dead-connection circuit breaking, 64 MiB response size cap, 30s clamped 429 backoff, SQLite `PRAGMA busy_timeout = 1000`, second-to-ms timestamp normalization, and fallback `reasoningTokens` summation.
- **Model Aliases & LiteLLM Pricing Accuracy**: Added `MODEL_PLACEHOLDER_M531` (`gemini-4-hydrogen`), stopped canonicalizing `unknown`/empty models to `gemini-3.8-flash` (now properly tracked as `unknown` / `unpriced`), prevented distinct pricing tiers (`o1-pro`, `gpt-4o-realtime`/`audio`, `gemini-3.1-flash-lite`) from mis-merging, and unified hyphenated Claude 4.5/4.6 matching; filtered empty remote LiteLLM entries, merged missing remote `cache_read`/`cache_creation` fields with `BASELINE_MODEL_PRICING`, added Claude 4.6 `anthropic/` aliases + cache-write pricing + `o1-pro` baseline, and added a 5s fetch timeout with 5-minute failure backoff.
- **Parser, Scanner & Summary Hardening**: Added a lightweight metadata-only path for `steps.jsonl` when `usage.jsonl` is authoritative and replaced large text concatenation with a character counter; fixed `walkForTokenSignals` total accumulation, `totalTokens`-only model attribution, and `outputTokens === 0` fallback; allowed `SessionScanner` to scan `conversations/*.db` even when `brain/` is missing, tolerated single unreadable session directories, sorted file/signature inputs to stop hash jitter, and restricted `fs.realpath` to symlinks; deduplicated `activeDays` and guarded `NaN` formatting in `usageSummary.ts`.

### Changed
- **Faster Diagnostics (`scripts/health-check.mjs`)**: Filtered non-session `brain/tempmediaStorage` directories (eliminating false missing-session drift) and scoped raw `usage.jsonl` scanning to the last 30 days by default (`--full-scan` for full history), speeding up local health checks by ~6x.

## [1.2.2] - 2026-12-08

### Fixed
- **Incremental Dedup Index (`v2`)**: Upgraded dedup index to `dedup-index.v2.json` (`schemaVersion: 2`) bound to `ANALYSIS_SIGNATURE_VERSION` and local `timeZone`; included `.db-wal`, `persisted.signature`, and `modelTotals` in session signatures; added SQLite `PRAGMA busy_timeout = 200` and prevented transient read errors from poisoning cached snapshots; guarded empty/zero-record `usage.jsonl` from zeroing valid estimates.
- **SnapshotStore Durability & Reset**: Switched archive shard writes to atomic rename with Windows retry; replaced drop-on-busy `saveLock` with a coalescing serial write queue; added `SnapshotStore.clearAll()` so `resetCache()` clears all monthly archive shards; merged external shard changes by freshness timestamp.
- **Midnight Rollover, Offline Pricing & Concurrency**: Invalidated `cachedDashboardBase` on local date rollover; enabled `BASELINE_MODEL_PRICING` fallback when remote LiteLLM pricing fetch fails; added `refreshInFlight` coalescing, `forceRefresh: true` for file-watcher refreshes, missing `await exportLock.release()`, and accurate `rpcCoverage.exportedSessions`; isolated `buildBoundedDashboardState` cache per `sessions` reference via `WeakMap` with complete scalar fingerprinting.
- **MCP App Runtime & Low-Power UI**: Added monotonic `requestSeq` out-of-order response protection and write serialization in `createMcpAppRuntime`; replaced 60fps `requestAnimationFrame` polling in `HeaderBar` with a visibility-aware 1s `setInterval` and fixed MCP auto-refresh lockup; added midnight rollover recalculation in dashboard and sidebar apps.
- **Heatmap, Bilingual Polish & VSIX Packaging**: Preserved heatmap scroll position across polls, localized month/year labels with keyboard focus support and viewport-clamped popovers, completed ZH/EN formatter & component localization, and excluded `artifacts/**` / `plugin-template/**` / `*.zip` in `.vscodeignore` (reducing VSIX size from ~910 KB to ~357 KB).

### Changed
- **Diagnostics & CI/Release Hardening**: Upgraded `scripts/health-check.mjs` to scan raw `usage.jsonl` before canonical fallback, reconcile disk vs persisted sessions, verify `LiteLlmPricingCatalog` directly, and exit non-zero on failures; hardened `scripts/bump-version.mjs`; expanded `.github/workflows/ci.yml` to a dual-OS (`ubuntu-latest` + `windows-latest`) matrix and fixed `workflow_dispatch` checkout/env injection safety in `.github/workflows/release.yml`.

## [1.2.1] - 2026-12-06

### Fixed
- **Cross-Platform Process Locator**: Fixed `parseWindowsProcessCandidates()` in `src/rpc/processLocator.ts` using host `os.platform()` instead of `'win32'`, which caused CI unit tests to fail on Linux runners.

## [1.2.0] - 2026-12-06

### Added
- `scripts/bump-version.mjs` (`npm run version:check` / `npm run version:bump`) to keep all 5 version declarations synchronized.
- `scripts/health-check.mjs` (`npm run health-check`) for zero-token local diagnostics on model aliases, baseline pricing coverage, reported vs estimated accuracy, and dedup index health.
- Automated GitHub Actions CI (`ci.yml`) and prebuilt Antigravity native plugin ZIP release workflow (`release.yml`).

## [1.1.0] - 2026-11-26

### Added
- **4-Layer Incremental Computation Engine**: Persistent per-session dedup index (`.token-monitor/dedup-index.v1.json`), service/MCP state version caching, zero-change refresh short-circuiting, and dirty-month archive persistence (`0.0072 ms` warm read, `~101 ms` single-session incremental dedup across 783 sessions).
- **Optical Glass UI Overhaul**: Dual-focal **Today + Monthly Cumulative** hero cards, compact precision metric strip, and cache-hit badge in both global dashboard and aux-pane sidebar.
- **10-Step Progressive Activity Heatmap**: Rank-percentile + power-normalized 10-step color gradient across light and dark themes with a 10-step legend.
- **Instant Bilingual Toggle (`ZH / EN`)**: Real-time Chinese/English switcher persisted in `localStorage` with concise observability copy.
- **Sci-Fi Demo Asset Pipeline**: Automated `scripts/render-demo-gif.mjs` generating `docs/demo.gif` and updated `docs/screenshot.png`.

### Fixed
- **Manual Refresh Button**: Added `forceRefresh: true` bypass for manual clicks and immediate `dashboardRefreshing` spinner/disabled UI feedback; fixed countdown auto-refresh so it triggers an actual incremental server refresh.

## [1.0.0] - 2026-11-24

### Added
- Rebranded and restructured as **Antigravity TokenScope**, a native Antigravity MCP App plugin (`global` full-page observatory, `aux_pane` compact sidebar, and bundled conversational skill).
- Cross-session `responseId` deduplication, reverted-branch transcript fusion, and true per-day model cost attribution.
- Native `node:sqlite` `.db` step timestamp reader and Windows hot-reload installer (`scripts/install-plugin.mjs`).
