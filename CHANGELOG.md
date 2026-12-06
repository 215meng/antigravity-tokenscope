# Changelog

All notable changes to **Antigravity TokenScope** are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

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
