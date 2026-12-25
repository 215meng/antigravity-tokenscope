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

![Antigravity TokenScope v1.5.0 Demo](docs/demo.gif)

## Why Antigravity TokenScope?

Ever wondered how many tokens your Antigravity agents actually consumed **today** or **this month**—without switching editors, without 2x–5x subagent inflation, and without sending a single byte of your prompts to third-party servers?

**Antigravity TokenScope** runs natively inside Antigravity as an **MCP App Plugin** (while keeping the original VS Code extension in maintenance mode), turning raw session logs, SQLite databases, and localhost RPC metadata into an exact, real-time cost & usage observatory wrapped in a refined **Ethereal Frosted Telemetry UI** (light & cool mist-slate dark themes with offline embedded **Inter Variable** + **JetBrains Mono Variable** typography).

| Dimension | Antigravity TokenScope (Official Built-in Plugin) | Unofficial DOM Injectors / External Counters |
| :--- | :--- | :--- |
| **Zero-Intrusion Architecture** | Runs natively via official Antigravity MCP App & Plugin APIs—**zero CDP injection, no `--remote-debugging-port` flags, immune to client DOM updates** | Requires launching Antigravity with debugging ports or patching UI DOM, brittle across host upgrades |
| **Native Workflow** | Built right into Antigravity's left sidebar (`global`), right aux pane (`aux_pane`), and chat with instant EN/中文 switching | Requires switching to VS Code, external shells, or fragile overlay hacks |
| **Visual Craft & Readability** | Frosted matte glass **Light & Dark themes**, offline embedded **Inter + JetBrains Mono** fonts, streamlined **`Overview / Sessions / System`** 3-tab layout | Raw unstyled logs, cramped tables, or broken system font fallbacks |
| **Accounting Accuracy** | Orthogonal Thinking/Output split, cross-session `responseId` arbitration, reverted-branch fusion | Double-counts reasoning tokens, retries, and cloned subagent history (2x–5x inflated) |
| **Deep Analytics & Export** | Hero **Today / Month** cards with sparklines, burn-rate & streak badges, smooth **`7d / 30d / 90d / 180d`** trend chart with day cross-linking, **Workspace Attribution**, **subagent rollups**, 5m **Cache TTL** indicator, full-history session search/filter/pagination, and **Daily CSV / Sessions CSV / JSON / Redacted JSON** export | Mixes multi-day sessions into the latest day or offers no exportable report |
| **Incremental Performance** | 4-layer incremental engine (`< 1ms` warm dashboard read, `~100ms` single-session incremental dedup across 900+ sessions) | Re-scans full history on every open or blocks UI on cold reads |
| **Privacy** | 100% local parsing & `127.0.0.1` loopback-only RPC; zero telemetry | Often requires external proxies, cloud sync, or open debugging ports |

---

## Three Native Entry Points Inside Antigravity

1. **Left Sidebar Global Dashboard (`TokenScope`)**
   Full-page Svelte 5 observatory organized into three clean frosted tabs:
   - **Overview**: Dual **Today / Monthly Cumulative** focal cards (with sparklines, day-over-day delta, streak, & burn rate), 4-column metric strip, smooth **`7d / 30d / 90d / 180d`** Daily Trend Chart (average line, date cross-linking), interactive **Daily Activity Heatmap**, **Model Distribution** (cache hit %, `$/1M` rate, click-to-filter), **Workspace Attribution**, and **Token Mix** (with cache savings estimate).
   - **Sessions**: Full-history server-queried ledger (`app_list_sessions`) with **`Flat / Grouped`** subagent rollup views, workspace/model filters, cost & cache hit columns, inline breakdown details, and pagination.
   - **System**: Ingestion coverage, storage & title-coverage diagnostics, RPC export pipeline controls (**Force Export All** / **Reset Cache**), runtime config, and accounting spec.
   Plus live **5m Prompt Cache TTL** indicator, **`Auto / Light / Dark`** theme switcher, **Daily CSV / Sessions CSV / JSON / Redacted JSON** export menu, and instant **EN / 中文** switching in the floating header bar.
2. **Right Auxiliary Pane (`Token 用量`)**
   Open from the side pane `+` menu for a persistent compact frosted companion card highlighting **Today**, **This Month**, **Token Mix**, **Model Distribution**, a 30-day mini heatmap, and recent sessions while you chat.
3. **Conversational Queries (Bundled Skill)**
   Ask `"How many tokens did I spend this month?"` or `"今天用了多少 token"` right in chat—the bundled `token-monitor` skill invokes the local MCP tools and returns an accurate breakdown.

---

## 60-Second Quick Start (Antigravity Native Plugin)

### Prerequisites

- [Antigravity](https://antigravity.google/) installed locally (or existing sessions under `~/.gemini/antigravity`)
- [Node.js](https://nodejs.org/) `≥ 22` (provides built-in `node:sqlite` for direct `.db` reading; Node 20+ falls back automatically to RPC & filesystem parsing)

### Option A — Prebuilt Release ZIP (Recommended, Zero Build)

1. Download `antigravity-tokenscope-v1.5.0.zip` from the [Latest Release](https://github.com/215meng/antigravity-tokenscope/releases/latest).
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

- **Zero Double-Counting Engine**: Prioritizes authoritative `raw.chatModel.usage`, orthogonally separates `responseOutputTokens` and `thinkingOutputTokens`, arbitrates cross-session `responseId` ownership across subagent forks, and fuses reverted/edited `PLANNER_RESPONSE` branches from `transcript.jsonl`.
- **True Per-Day Attribution & Native SQLite Metadata**: Resolves per-step timestamps from SQLite `steps` tables and `created_at` so every call lands on its exact local calendar date, and reads `conversation_summaries.db` (read-only) to restore real session titles, map project workspaces (`WorkspaceBreakdown`), and roll up subagent costs to parent sessions.
- **Full-History Queries & Compact Storage**: Exposes app-only MCP tools `app_list_sessions` (server-side search, filter, `Flat / Grouped` view, sort, pagination across all sessions) and `app_export_sessions` (full CSV/JSON + `redacted` export), while storing compact JSON snapshots capped at 24 entries per session (~52% smaller state files).
- **Module Layout**:
  - `src/core/` — Host-agnostic configuration, minimal logger/disposable interfaces, and unified today/month/all-time aggregators
  - `src/mcp/` — Antigravity MCP App stdio server (`SEP-1865` + `com.google.antigravity/ui`), loopback-verified `envLocator`, and bounded/paginated tool handlers (`app_list_sessions`, `app_export_sessions`)
  - `src/rpc/` — Windows/macOS/Linux process detection, HTTP/HTTPS localhost RPC client, native `node:sqlite` readers (`sqliteTrajectoryReader.ts`, `conversationSummariesReader.ts`), and incremental JSONL exporter
  - `src/parser/` & `src/monitor/` — Canonical token extraction, cross-session deduplication, token-verified file locks, workspace/subagent rollup analytics, and non-blocking polling service
  - `src/pricing/` — LiteLLM pricing catalog matching and alias resolution (Gemini 4 family incl. Helium/Hydrogen, Gemini 3.8, Claude 5.5 / 4.6, GPT-OSS, etc.)
  - `src/webview/` — Dual-mode Svelte 5 UI (`HostBridge` + `ThemeBridge` with `Auto / Light / Dark`), pure-frontend CSV/JSON/Redacted exporters, 5m Prompt Cache TTL indicator, `WorkspaceBreakdown`, and `src/webview/styles/designTokens.mjs` single-source theme tokens
  - `plugin-template/` & `scripts/` — Clean open-source plugin manifest, embedded variable font generator (`generate-embedded-fonts.mjs`), single-file builder, cross-platform installer, and `health-check.mjs` (6 checks incl. storage & title coverage)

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
