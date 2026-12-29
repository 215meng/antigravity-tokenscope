---
name: token-monitor
description: Antigravity TokenScope — Antigravity 原生 Token 使用量、本月累计与成本可观测性工具。当用户询问“今天用了多少 token”、“本月累计用了多少”、“查看 token 使用量”、“统计每日消耗”、“打开 token 监控看板”时使用。
---

# Antigravity TokenScope

本插件（Antigravity TokenScope）直接运行在 Antigravity 内部，自动扫描本地 `~/.gemini/antigravity` 会话、只读解析 `conversation_summaries.db` 与本机 Language Server 通信，提供零重复、零云端上传的高精度每日/每月 Token 消耗、USD/CNY 多币种与日/月预算警戒、模型效率矩阵、项目工作区归因、主会话与子代理成本总账、按日下钻与全量会话检索、5m Prompt Cache TTL 实时状态、Sidebar 常驻驾驶舱与脱敏导出。

## 可用工具与推荐动作

1. **在右侧辅助栏打开常驻驾驶舱面板（默认推荐）**：
   当用户希望边聊边看实时数据、查看今日/本月汇总、Top 工作区或原地展开会话明细时，调用 `open_token_sidebar`（可在右侧辅助栏弹出/刷新，同时返回完整本月与今日用量摘要）。
2. **打开全页可观测性大屏**：
   当用户要求打开完整大屏、查看趋势图/热力图、模型效率矩阵、当日 Token 细分或按日检索全部会话时，调用 `open_token_dashboard`（也可引导用户直接点击左侧导航栏中的 **TokenScope** 入口）。
3. **纯文本快速查询用量**：
   调用 `get_token_usage_summary` 可直接返回 `today` / `month` / `all` 周期汇总文本与结构化摘要。
