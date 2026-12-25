<div align="center">

<img src="../plugin-template/assets/logo.svg" width="84" alt="Antigravity TokenScope Logo" />

# Antigravity TokenScope

**原生运行在 Antigravity 内的 Token 与成本可观测性插件 —— 零重复核算、零云端上传、无需切换 VS Code。**

[![Release](https://img.shields.io/github/v/release/215meng/antigravity-tokenscope?style=flat-square&color=0284c7)](https://github.com/215meng/antigravity-tokenscope/releases/latest)
[![Antigravity](https://img.shields.io/badge/Antigravity-原生%20MCP%20App-0f766e?style=flat-square)](https://antigravity.google/)
[![MCP Apps](https://img.shields.io/badge/MCP%20Apps-SEP--1865-2563eb?style=flat-square)](https://github.com/modelcontextprotocol/ext-apps)
[![Svelte 5](https://img.shields.io/badge/UI-Svelte%205-ff3e00?style=flat-square&logo=svelte&logoColor=white)](https://svelte.dev/)
[![Privacy](https://img.shields.io/badge/隐私安全-100%25%20本地运行-16a34a?style=flat-square)](#-隐私声明与免责)
[![License: MIT](https://img.shields.io/badge/License-MIT-eab308?style=flat-square)](../LICENSE)

[English](../README.md) | **简体中文**

</div>

---

![Antigravity TokenScope v1.5.0 演示动图](demo.gif)

## 为什么选择 Antigravity TokenScope？

您是否一直想知道自己的 Antigravity Agent **今天**或**本月**到底消耗了多少 Token 和费用——却不想每次都打开笨重的 VS Code、不想被 Subagent 克隆记录导致的 2~5 倍虚高账单误导、更不想把本地对话隐私上传到任何第三方服务器？

**Antigravity TokenScope** 以 **Antigravity 原生插件（MCP App）** 形态深度集成在您的日常工作流中（同时继续以维护模式兼容原 VS Code 扩展），将本地会话日志、SQLite `.db` 数据库与回环 RPC 元数据实时转化为精准、清透的 **极淡雾面精密科技 UI（Ethereal Frosted Telemetry）**（支持亮/暗双主题与离线内嵌 **Inter Variable + JetBrains Mono Variable** 现代字体）。

| 对比维度 | Antigravity TokenScope（官方原生内置插件） | 非官方注入 / 外部统计脚本 |
| :--- | :--- | :--- |
| **官方内置零侵入优势** | 100% 遵循 Antigravity 官方插件与 MCP App 规范，**无需开启 `--remote-debugging-port`、不做任何非官方 DOM 注入**，随客户端升级稳定不失效 | 依赖调试端口与前端 DOM 注入，易随宿主改版失效且存在端口暴露风险 |
| **原生交互体验** | 直接内置于 Antigravity 左侧全局栏、右侧辅助栏与对话查询，支持一键中/英双语切换 | 必须切回 VS Code、手动敲命令或依赖脆弱浮层 |
| **雾面视觉与排版** | 极淡雾面玻璃**亮/暗双主题**、离线内嵌 **Inter + JetBrains Mono** 字体、精简 **`总览 / 会话 / 系统`** 三页签架构 | 简陋文本表格或系统回退字体发虚模糊 |
| **核算精准度** | 深度思考与纯输出正交拆分、`responseId` 跨会话仲裁、撤回分支融合 | 重复累加思考 Token、重试镜像与 Subagent 克隆（虚高 2~5 倍） |
| **深度分析与导出** | **今日/本月**焦卡（迷你走势、环比、连续活跃与月末预估）、平滑 **`7d / 30d / 90d / 180d`** 趋势曲线与点击联动、**项目工作区归因**、**主会话 + 子代理总账**、5m **Cache TTL** 指示灯、全量历史会话检索/分页及 **日报 CSV / 会话 CSV / JSON / 脱敏 JSON** 导出 | 跨日会话归属错乱、缺乏可导出的统计报表 |
| **4 层增量引擎** | 持久化局部去重索引 + 内存版本缓存（热打开 `< 1ms`，900+ 会话单次增量仅 `~100ms`） | 每次打开重复全量扫描全盘历史，越用越慢 |
| **隐私安全** | 100% 本地扫描分析，严格限制仅本机 `127.0.0.1` 回环 RPC，零遥测 | 依赖外部代理、云端同步或开放调试端口 |

---

## 三种原生使用方式

1. **左侧全局全页大屏（`TokenScope`）**
   全新重构的三页签悬浮雾面 Svelte 5 看板：
   - **总览（Overview）**：**今日用量 + 本月累计**双焦卡（迷你走势、环比、连续活跃与月末预估）、4 格指标条、平滑 **`7d / 30d / 90d / 180d`** 日趋势曲线（含均值线与点击锁定联动）、交互式**每日活跃热力图**、**模型分布**（命中率、`$/1M` 均价、点击跳转筛选）、**项目工作区分布**以及含缓存省钱估算的 **Token 构成细分**。
   - **会话（Sessions）**：突破截断上限的全量服务端检索（`app_list_sessions`），支持 **`扁平列表 / 主会话聚合`** 双视图、工作区/模型筛选、费用与命中率排序、行内明细展开与分页。
   - **系统（System）**：采集覆盖率、存储与真实标题覆盖率诊断卡片、RPC 导出管道控制（**强制全量导出 / 重建缓存索引**）、运行时配置与核算口径说明。
   顶栏支持 **5m Prompt Cache TTL** 实时指示灯、**`自动 / 浅色 / 深色`** 主题切换、**日报 CSV / 会话 CSV / 完整 JSON / 脱敏 JSON** 导出菜单与 **中/EN** 瞬时切换。
2. **右侧辅助栏常驻面板（`Token 用量`）**
   从右侧栏 `+` 菜单打开精简雾面面板，首屏突出显示**今日用量**、**本月累计**、**Token 构成细分**、模型分布、最近 30 天热力图与最近活跃会话，方便边聊边看。
3. **对话内直接询问（内置 Skill）**
   直接在对话里问“今天用了多少 token”或“本月累计消耗多少”，内置 `token-monitor` 技能会自动汇总今日、本月与全量数据。

---

## 60 秒快速开始（Antigravity 原生插件）

### 环境要求

- 本机已安装并运行 [Antigravity](https://antigravity.google/)（或 `~/.gemini/antigravity` 下有历史会话）
- [Node.js](https://nodejs.org/) `≥ 22`（提供内置 `node:sqlite` 支持本地 `.db` 直读；Node 20+ 会自动降级回 RPC 与文件系统解析）

### 方式 A — 下载预编译 Release 包（推荐，免编译）

1. 前往 [最新 Release 页面](https://github.com/215meng/antigravity-tokenscope/releases/latest) 下载 `antigravity-tokenscope-v1.5.0.zip`。
2. 解压到 `~/.gemini/config/plugins/antigravity-token-monitor/`（Windows 路径：`%USERPROFILE%\.gemini\config\plugins\antigravity-token-monitor\`）。
3. 重启或刷新 Antigravity 插件列表，即可打开 **TokenScope**。

### 方式 B — 3 步源码构建与一键接入

```bash
git clone https://github.com/215meng/antigravity-tokenscope.git
cd antigravity-tokenscope
npm install && npm run build:plugin && npm run install:plugin
```

`install:plugin` 会自动将单文件自包含前端（`< 1 MiB`，含离线可变字体）与 `stdio` MCP Server 安装到 `~/.gemini/config/plugins/antigravity-token-monitor/`，并向运行中的 Antigravity 触发热刷新，立即可用。

### 方式 C — 复制给你的 AI Agent 自动安装

```text
请帮我安装 Antigravity TokenScope（https://github.com/215meng/antigravity-tokenscope）：
克隆仓库，执行 npm install && npm run build:plugin && npm run install:plugin，并验证安装后的版本号。
```

> [!TIP]
> 如果您此前手动安装过旧版散装技能 `~/.gemini/config/skills/token-monitor/`，升级到 TokenScope 原生插件后可手动删除该旧目录，避免重复触发。

---

## 核心技术与项目架构

```text
Core (纯配置/周期汇总) → Storage → Acquisition (回环直连/进程探测/SQLite) → Analysis (精确去重/计价) → Orchestration → Presentation (MCP App / VS Code)
```

- **全链路精确去重引擎**：优先解析权威 `raw.chatModel.usage`，屏蔽顶层翻倍脏字段与 `retryInfos` 镜像；正交拆分 `responseOutputTokens` 与 `thinkingOutputTokens`；基于 `responseId` 执行跨会话所有权仲裁消除 Subagent 虚高；自动融合 `transcript.jsonl` 中的撤回/重发分支。
- **真实逐日分模型计费与原生 SQLite 元数据**：提取 SQLite `steps` 时间戳与 `created_at` 精准按日分模型核算；只读查询 `conversation_summaries.db` 恢复真实会话标题、映射项目工作区（`WorkspaceBreakdown`），并自动将子代理成本归并到主会话总账。
- **全量服务端检索与紧凑存储**：提供 MCP app-only 工具 `app_list_sessions`（突破 150 条 / 700 KiB 截断，支持全量搜索/筛选/分组/排序/分页）与 `app_export_sessions`（支持脱敏 CSV/JSON 导出）；`SnapshotStore` 采用紧凑 JSON 与 24 条快照保留上限，账本体积缩减约 52%。
- **模块结构**：
  - `src/core/` — 无宿主依赖的纯配置、通用接口抽象与今日/本月/全量汇总器
  - `src/mcp/` — Antigravity MCP App `stdio` 服务端（SEP-1865 + `com.google.antigravity/ui`）、回环安全校验直连器与全量分页/脱敏导出工具处理器
  - `src/rpc/` — 跨平台进程探测、HTTP/HTTPS 本地 RPC 客户端、`node:sqlite` 直读（`sqliteTrajectoryReader.ts`、`conversationSummariesReader.ts`）与增量导出
  - `src/parser/` & `src/monitor/` — 规范化解析、跨会话去重、持有 token 校验文件锁、工作区/子代理聚合与非阻塞轮询编排
  - `src/pricing/` — LiteLLM 价格表同步与模型别名解析（支持 Gemini 4 系列含 Helium/Hydrogen、Gemini 3.8、Claude 5.5 / 4.6、GPT-OSS 等）
  - `src/webview/` — 双模 Svelte 5 前端（`HostBridge` + `ThemeBridge` 支持 `自动/浅色/深色`）、纯前端/脱敏导出器、5m Prompt Cache TTL 指示灯、`WorkspaceBreakdown` 与单源主题系统 `src/webview/styles/designTokens.mjs`
  - `plugin-template/` & `scripts/` — 已脱敏的开源插件模板、离线可变字体生成脚本（`generate-embedded-fonts.mjs`）、单文件打包、跨平台一键安装与 `health-check.mjs`（6 项巡检含存储与标题覆盖率）

---

## VS Code 扩展（维护模式）

原 VS Code 扩展与 Antigravity 原生插件共享同一套核心引擎、Design Tokens 与 Svelte 5 组件。如需打包 VSIX：

```bash
npm run verify && npm run package
```

Windows 用户也可直接运行根目录的 `.\install-extension.ps1`，或在 VS Code 中执行 `Extensions: Install from VSIX...`。

---

## 隐私声明与免责

- **100% 本地运算**：所有会话扫描、数据库读取、字体渲染与统计分析均在本地完成，绝不上传对话内容或隐私数据；仅向 GitHub 拉取公开的 [LiteLLM 模型定价 JSON](https://github.com/BerriAI/litellm)；直连环境变量强制限制仅允许回环地址（`127.0.0.1` / `localhost` / `::1`）。
- **非官方社区工具**：与 Google 无关；依赖 Antigravity 本地持久化数据与内部 RPC 接口；估算费用仅供参考，不作财务结算依据。

---

## 致谢与上游声明（Upstream Attribution）

**Antigravity TokenScope** 起源于对开源项目 **[ddarkr/antigravity-token-monitor](https://github.com/ddarkr/antigravity-token-monitor)**（MIT License）的深度重构与演进，现已发展为原生的 Antigravity MCP App 可观测性插件，完整保留原作者版权声明并致以敬意：

- **[ddarkr/antigravity-token-monitor](https://github.com/ddarkr/antigravity-token-monitor)** — 原作者与基础项目
- **[antigravity-storage-manager](https://github.com/unchase/antigravity-storage-manager)** — 会话 Token 解析思路参考
- **[tokscale](https://github.com/junhoyeo/tokscale)** — 用量追踪与可视化灵感

## License

MIT License — 详见 [LICENSE](../LICENSE)。如果 **Antigravity TokenScope** 帮您省下了频繁切窗口的时间或揪出了隐形 Token 消耗，欢迎在 GitHub 点一颗 ⭐ Star 支持！
