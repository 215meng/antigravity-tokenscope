<div align="center">

<img src="icon.png" width="84" alt="Antigravity TokenScope Logo" />

# Antigravity TokenScope

**Native Token & Cost Observability Inside Antigravity — Zero Double-Counting, Zero Cloud Upload, No VS Code Required.**

[![Release](https://img.shields.io/github/v/release/215meng/antigravity-tokenscope?style=flat-square&color=0284c7)](https://github.com/215meng/antigravity-tokenscope/releases/latest)
[![Antigravity](https://img.shields.io/badge/Antigravity-Native%20MCP%20App-0f766e?style=flat-square)](https://antigravity.google/)
[![MCP Apps](https://img.shields.io/badge/MCP%20Apps-SEP--1865-2563eb?style=flat-square)](https://github.com/modelcontextprotocol/ext-apps)
[![Svelte 5](https://img.shields.io/badge/UI-Svelte%205-ff3e00?style=flat-square&logo=svelte&logoColor=white)](https://svelte.dev/)
[![Privacy](https://img.shields.io/badge/Privacy-100%25%20Local-16a34a?style=flat-square)](#-privacy--disclaimer)
[![License: MIT](https://img.shields.io/badge/License-MIT-eab308?style=flat-square)](LICENSE)

**English** | [简体中文](docs/README.zh-CN.md)

</div>

---

![Antigravity TokenScope v1.6.0 Demo](docs/demo.gif)

## Why Antigravity TokenScope?

Ever wondered how many tokens your Antigravity agents actually consumed **today** or **this month**—without switching editors, without 2x–5x subagent inflation, and without sending a single byte of your prompts to third-party servers?

**Antigravity TokenScope** runs natively inside Antigravity as an **MCP App Plugin** (while keeping the original VS Code extension in maintenance mode), turning raw session logs, SQLite databases, and localhost RPC metadata into an exact, real-time cost & usage observatory wrapped in a refined **Ethereal Frosted Telemetry UI** (light & cool mist-slate dark themes with offline embedded **Inter Variable** + **JetBrains Mono Variable** typography).

| Dimension | Antigravity TokenScope (Official Built-in Plugin) | Unofficial DOM Injectors / External Counters |
| :--- | :--- | :--- |
| **Zero-Intrusion Architecture** | Runs natively via official Antigravity MCP App & Plugin APIs—**zero CDP injection, no `--remote-debugging-port` flags, immune to client DOM updates** | Requires launching Antigravity with debugging ports or patching UI DOM, brittle across host upgrades |
| **Native Workflow** | Built right into Antigravity's left sidebar (`global`), right aux pane (`aux_pane`), and chat with instant EN/中文 switching | Requires switching to VS Code, external shells, or fragile overlay hacks |
| **Visual Craft & Readability** | Frosted matte glass **Light & Dark themes** (WCAG high-contrast semantic inks), offline embedded **Inter + JetBrains Mono** fonts, streamlined **`Overview / Sessions / System`** 3-tab layout, and compact **Preferences Center** (`USD ↔ CNY`, budgets, shortcuts) | Raw unstyled logs, cramped tables, or broken system font fallbacks |
| **Accounting Accuracy** | Orthogonal Thinking/Output split, cross-session `responseId` arbitration, reverted-branch fusion, post-dedup snapshot deltas, local-timezone year-rollover safety, and `transcript.jsonl` title fallback | Double-counts reasoning tokens, retries, and cloned subagent history (2x–5x inflated) |
| **Deep Analytics & Export** | Hero **Today / Month** cards with sparklines, delta, streak, burn-rate & optional **Daily/Monthly Budget Guard**; **`7d / 30d / 90d / 180d`** trend chart; **Model Efficiency Matrix (`Bars / Matrix`)**; **Workspace Attribution**; **Day-to-Session Drill-Down**; 5m **Cache TTL**; keyboard shortcuts (`1/2/3`, `r`, `/`, `Esc`); and **Daily CSV / Sessions CSV / JSON / Redacted JSON** export with clipboard fallback | Mixes multi-day sessions into the latest day or offers no exportable report |
| **Incremental Performance** | 4-layer incremental engine with compact `dedup-index.v3.json` (`3.54 MiB`), minified **`408 KiB`** stdio MCP server, concurrent scanning (`16x`), and `709 ms` health-check across 1,094 sessions | Re-scans full history on every open or blocks UI on cold reads |
| **Privacy** | 100% local parsing & `127.0.0.1` loopback-only RPC; zero telemetry | Often requires external proxies, cloud sync, or open debugging ports |

---

## Three Native Entry Points Inside Antigravity

1. **Left Sidebar Global Dashboard (`TokenScope`)**
   Full-page Svelte 5 observatory organized into three clean frosted tabs with global keyboard shortcuts (`1/2/3`, `r`, `/`, `Esc`):
   - **Overview**: Dual **Today / Monthly Cumulative** focal cards (sparklines, midnight-safe delta, streak, burn rate, & optional **Daily/Monthly Budget Guard** bars), 4-column metric strip, smooth **`7d / 30d / 90d / 180d`** Daily Trend Chart (input-side cache hit %, year-rollover labels, keyboard-accessible points), interactive **Daily Activity Heatmap**, **Model Distribution** (**`Bars / Matrix`** efficiency switcher with cache hit %, `$/1M` rate, & cache savings), **Workspace Attribution**, and **Token Mix** (with **"View day's sessions →"** drill-down).
   - **Sessions**: Full-history server-queried ledger (`app_list_sessions`) with **`Flat / Grouped`** subagent rollup views, workspace/model/date filters, cost & cache hit columns, keyboard-expandable two-column breakdown panels (5-way bar, `cacheWrite`, full model chips, Copy ID), and pagination.
   - **System**: Ingestion coverage, storage & title-coverage diagnostics, RPC export pipeline controls (**Force Export All** / **Reset Cache**), runtime config + currency/budget quick controls, and accounting spec.
   Plus live **5m Prompt Cache TTL** indicator, compact **Preferences Center** (`Auto / Light / Dark` theme, **`USD ↔ CNY`** currency & exchange rate, Daily/Monthly budgets), **Daily CSV / Sessions CSV / JSON / Redacted JSON** export menu (with clipboard fallback), and instant **EN / 中文** switching.
2. **Right Auxiliary Pane Cockpit (`Token 用量`)**
   Open from the side pane `+` menu for a persistent frosted companion featuring theme toggle, live 15s-ticking **5m Cache TTL**, **Today / Month** focal cards (with delta, cache savings, & budget progress), **Token Mix** (`Today / Month` toggle + input-side `Cache Hit %`), **Top 3 Workspaces**, **Model Distribution**, 30-day mini heatmap, and **expandable Session Cards** (cost, 5-way breakdown, primary model, workspace, and Open in Dashboard).
3. **Conversational Queries (Bundled Skill)**
   Ask `"How many tokens did I spend this month?"` or `"今天用了多少 token"` right in chat—with shortened MCP server key `ts`, all 9 tools stay `≤ 56` chars and register cleanly inside Antigravity.

---

## 60-Second Quick Start (Antigravity Native Plugin)

### Prerequisites

- [Antigravity](https://antigravity.google/) installed locally (or existing sessions under `~/.gemini/antigravity`)
- [Node.js](https://nodejs.org/) `≥ 22` (provides built-in `node:sqlite` for direct `.db` reading; Node 20+ falls back automatically to RPC & filesystem parsing)

### Option A — Prebuilt Release ZIP (Recommended, Zero Build)

1. Download `antigravity-tokenscope-v1.6.0.zip` from the [Latest Release](https://github.com/215meng/antigravity-tokenscope/releases/latest).
2. Extract it into `~/.gemini/config/plugins/antigravity-token-monitor/` (Windows: `%USERPROFILE%\.gemini\config\plugins\antigravity-token-monitor\`).
3. Reload Antigravity (or refresh MCP servers in Plugins Manager) and open **TokenScope**.

### Option B — Build from Source (3 Commands)

```bash
git clone https://github.com/215meng/antigravity-tokenscope.git
cd antigravity-tokenscope
npm install && npm run build:plugin && npm run install:plugin
```

`install:plugin` packages the self-contained single-file MCP App UI (`< 1 MiB`, including embedded variable fonts) + stdio MCP server into `~/.gemini/config/plugins/antigravity-token-monitor/` and hot-refreshes your running Antigravity instance.

### Option C — Ask Your AI Agent to Install

Copy and paste this prompt into Antigravity or your coding agent:

```text
Install Antigravity TokenScope from https://github.com/215meng/antigravity-tokenscope:
clone the repo, run npm install && npm run build:plugin && npm run install:plugin,
and verify the installed plugin version.
```

> [!TIP]
> Upgrading from an older standalone skill at `~/.gemini/config/skills/token-monitor/`? You can delete that legacy folder after installing—TokenScope bundles the updated skill cleanly inside the plugin.

---

## Under the Hood: Exact Accounting & Architecture

```text
Core (Config / UsageSummary) → Storage → Acquisition (Loopback Env / Process / SQLite) → Analysis (Dedup / Pricing) → Orchestration → Presentation (MCP App / VS Code)
```

- **Zero Double-Counting Engine**: Prioritizes authoritative `raw.chatModel.usage`, orthogonally separates `responseOutputTokens` and `thinkingOutputTokens`, arbitrates cross-session `responseId` ownership across subagent forks, computes snapshot deltas strictly *after* cross-session deduplication, and fuses reverted/edited `PLANNER_RESPONSE` branches from `transcript.jsonl`.
- **True Per-Day Attribution & Native SQLite Metadata**: Resolves per-step timestamps from SQLite `steps` tables and `created_at` in local calendar time (year-rollover safe), reads `conversation_summaries.db` (read-only) plus `transcript.jsonl` header fallbacks to restore real session titles, maps project workspaces (`WorkspaceBreakdown`), and rolls up subagent costs to parent sessions.
- **Full-History Queries & Compact Storage**: Exposes 9 short-key (`ts`) MCP tools (`≤ 56` chars) including `app_list_sessions` (search, filter, date drill-down, `Flat / Grouped` view, sort, pagination across all sessions) and `app_export_sessions` (formula-safe CSV/JSON + `redacted` export); persists compact `dedup-index.v3.json` (-44.5% size) and 12-snapshot-capped `monitor-state.json` (-35.4% size) alongside a minified **`408 KiB`** MCP server.
- **Module Layout**:
  - `src/core/` — Host-agnostic configuration, minimal logger/disposable interfaces, and unified today/month/all-time aggregators
  - `src/mcp/` — Minified (`408 KiB`) Antigravity MCP App stdio server (`SEP-1865` + `com.google.antigravity/ui`, server key `ts`), loopback-verified `envLocator`, and bounded/paginated tool handlers (`app_list_sessions` with `date`, `app_export_sessions`)
  - `src/rpc/` — Windows/macOS/Linux process detection, HTTP/HTTPS localhost RPC client, native `node:sqlite` readers (`sqliteTrajectoryReader.ts`, `conversationSummariesReader.ts`), and concurrent (`16x`) incremental JSONL exporter
  - `src/parser/` & `src/monitor/` — Canonical token extraction, `transcript.jsonl` title fallback, `dedup-index.v3.json` compact deduplication, post-dedup snapshot deltas, token-verified file locks, workspace/subagent rollup analytics, and low-CPU debounced polling service
  - `src/pricing/` — LiteLLM pricing catalog matching and alias resolution (Gemini 4 family incl. Helium `M556–M562` / Hydrogen, Gemini 3.8, Claude 5.5 / 4.6, GPT-OSS, etc.)
  - `src/webview/` — Dual-mode Svelte 5 UI (`HostBridge` + `ThemeBridge` + `preferencesStore` for `USD ↔ CNY` / Budget Guards / persistent views), `ModelUsage` Bars/Matrix view, Sidebar Cockpit (`SidebarWorkspaceUsage` + inline session cards), formula-safe CSV/JSON/Redacted exporters with clipboard fallback, and `src/webview/styles/designTokens.mjs` single-source high-contrast theme tokens
  - `plugin-template/` & `scripts/` — Clean open-source plugin manifest (`ts` server key), embedded variable font generator (`generate-embedded-fonts.mjs`), minified single-file builder, cross-platform installer, and `health-check.mjs` (6 checks, ~709 ms, zero false positives)

---

## VS Code Extension (Maintenance Mode)

The original VS Code extension shares the same core engine, Design Tokens, and Svelte 5 components. To build and install the `.vsix` package:

```bash
npm run verify && npm run package
```

On Windows, run `.\install-extension.ps1` or install the generated `.vsix` via **Extensions: Install from VSIX...**.

---

## Privacy & Disclaimer

- **100% Local Processing**: All session scanning, SQLite reads, font rendering, and analytics happen strictly on your machine. The only external request fetches the public [LiteLLM pricing JSON](https://github.com/BerriAI/litellm) for cost estimation; loopback RPC enforces `127.0.0.1` / `localhost` / `::1` only.
- **Unofficial Community Tool**: Not affiliated with Google. Internal Antigravity schemas and `127.0.0.1` RPC methods may change across updates; cost estimates are for reference only, not billing reconciliation.

---

## Upstream Attribution & Credits

Antigravity TokenScope began as a deep fork of **[ddarkr/antigravity-token-monitor](https://github.com/ddarkr/antigravity-token-monitor)** (MIT License) and has since evolved with native Antigravity MCP App integration, an exact cross-session deduplication & daily attribution engine, Windows & SQLite support, and dual-theme frosted observability UI. All upstream copyright notices are preserved with gratitude.

- **[ddarkr/antigravity-token-monitor](https://github.com/ddarkr/antigravity-token-monitor)** — Original project and foundation
- **[antigravity-storage-manager](https://github.com/unchase/antigravity-storage-manager)** — Session token parsing reference
- **[tokscale](https://github.com/junhoyeo/tokscale)** — Usage tracking & visualization inspiration

## License

MIT — see [LICENSE](LICENSE). If **Antigravity TokenScope** saves you time or catches hidden token spikes, consider giving it a ⭐ on GitHub!
