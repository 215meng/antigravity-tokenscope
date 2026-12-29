import { derived, writable } from 'svelte/store';

export type Locale = 'zh' | 'en';

const STORAGE_KEY = 'tokenscope-locale';

function readInitialLocale(): Locale {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved === 'en' || saved === 'zh') {
        return saved;
      }
    }
  } catch {
  }
  return 'zh';
}

export const locale = writable<Locale>(readInitialLocale());

export function setLocale(next: Locale): void {
  locale.set(next);
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(STORAGE_KEY, next);
    }
  } catch {
  }
}

export function toggleLocale(): void {
  locale.update((current) => {
    const next: Locale = current === 'zh' ? 'en' : 'zh';
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(STORAGE_KEY, next);
      }
    } catch {
    }
    return next;
  });
}

export type TranslationDict = {
  // Common / Loading
  waitingDashboard: string;
  loadingSidebar: string;
  retry: string;
  retryLoad: string;
  initialScanBanner: string;
  initialScanBannerShort: string;
  langSwitchLabel: string;
  langSwitchTitle: string;

  // Header
  dashboardSubtitle: string;
  countdownTitle: string;
  syncIdleLabel: string;
  syncRunningLabel: string;
  refreshNow: string;
  refreshingNow: string;
  sidebarTitle: string;
  sidebarRefreshTitle: string;
  sidebarOpenDashboardTitle: string;
  tabOverview: string;
  tabSessions: string;
  tabSystem: string;

  // Hero & KPI
  todayFocus: string;
  todayLabel: string;
  monthlyCumulative: string;
  totalTokens: string;
  totalSessions: string;
  totalMessages: string;
  totalCost: string;
  activeLabel: string;
  archivedLabel: string;
  activeSessionsShort: string;
  messagesShort: string;
  estCostShort: string;
  activeDaysSuffix: string;
  dailyAvgPrefix: string;
  costUnavailable: string;
  noPricingMatch: string;
  sessionMetaSummary: (total: number, archived: number, estimated: number) => string;

  // Token Breakdown
  tokenBreakdownTitle: string;
  todayPrefix: string;
  classifiedTotal: string;
  classifiedPct: string;
  cacheHitLabel: string;
  cacheHitFormulaHint: string;
  ttlWarmLabel: string;
  ttlCoolingLabel: string;
  ttlColdLabel: string;
  inputLabel: string;
  outputLabel: string;
  cacheLabel: string;
  reasoningLabel: string;
  inputShort: string;
  outputShort: string;
  cacheShort: string;
  reasoningShort: string;
  inputDesc: string;
  outputDesc: string;
  cacheReadDesc: string;
  cacheWriteDesc: string;
  reasoningDesc: string;

  // Heatmap
  heatmapTitle: string;
  heatmapSubtitle: string;
  heatmapLess: string;
  heatmapMore: string;
  dayLabels: string[];
  last30Days: string;
  tokenThroughput: string;
  estimatedCostLabel: string;
  messagesCountLabel: string;
  sessionsUnit: (n: number) => string;

  // Model Usage
  modelUsageTitle: string;
  modelUsageSubtitle: string;
  sessionsCountSuffix: string;
  emptyModels: string;
  moreModels: (n: number) => string;

  // Session Leaderboard & Sidebar Sessions
  sessionDeckTitle: string;
  sessionDeckSubtitle: string;
  colSession: string;
  colMode: string;
  colMessages: string;
  colTotal: string;
  colDelta: string;
  colPulse: string;
  statusActive: string;
  statusArchived: string;
  modeReported: string;
  modeEstimated: string;
  lastActivePrefix: string;
  emptySessions: string;
  recentActiveSessions: string;
  activeCountSuffix: string;
  archivedCountSuffix: string;
  expandMoreSessions: (n: number) => string;
  collapseSessions: string;
  emptySidebarSessions: string;
  msgShort: string;

  // Coverage / Status / Config / About
  coverageTitle: string;
  coverageSubtitle: string;
  trackingScope: string;
  trackedSessions: string;
  changedSessions: string;
  exportHealth: string;
  exportedCoverage: string;
  lastExportWrite: string;
  archivedStable: string;

  systemStatusTitle: string;
  systemStatusSubtitle: string;
  exportPipeline: string;
  lastExportTime: string;
  neverExported: string;

  configTitle: string;
  configSubtitle: string;
  sessionRootLabel: string;
  rpcExportLabel: string;
  stepsExportLabel: string;
  enabled: string;
  disabled: string;
  stepsMetaOnlyTitle: string;
  stepsMetaOnlyCopy: string;

  aboutTitle: string;
  aboutSubtitle: string;
  aboutItems: Array<{ label: string; text: string }>;

  // Sidebar Sync
  runtimeStatusTitle: string;
  dataSyncLabel: string;
  backgroundExportLabel: string;
  syncingText: string;
  exportingText: string;
  notStarted: string;
  idleText: string;

  // Trend chart & period switch
  trendTitle: string;
  trendSubtitle: string;
  trendTokens: string;
  trendCost: string;
  trendCacheHit: string;
  range7d: string;
  range30d: string;
  range90d: string;
  periodToday: string;
  periodMonth: string;
  period30d: string;
  trendTotalLabel: string;
  trendPeakLabel: string;
  trendAvgLabel: string;

  // Model sort & expand
  sortByTokens: string;
  sortByCost: string;
  showAllModels: (n: number) => string;
  collapseModels: string;
  costShareLabel: string;

  // Session leaderboard controls
  searchSessionsPlaceholder: string;
  filterAll: string;
  filterActive: string;
  filterArchived: string;
  filterReported: string;
  filterEstimated: string;
  truncatedSessionsNotice: (shown: number, total: number) => string;
  pageSummary: (current: number, totalPages: number, totalItems: number) => string;
  prevPage: string;
  nextPage: string;
  noMatchingSessions: string;

  // Export & Pipeline Actions
  exportCsv: string;
  exportJson: string;
  exportSuccess: (fmt: string) => string;
  forceExportBtn: string;
  resetCacheBtn: string;
  resetCacheConfirm: string;
  confirmBtn: string;
  cancelBtn: string;
  lastSyncLabel: string;
  pollIntervalLabel: string;
  missingModelsLabel: string;
  exportPipelineIdleMsg: string;
  exportPipelineRunningMsg: string;

  // v1.5.0 additions
  themeAuto: string;
  themeLight: string;
  themeDark: string;
  themeSwitchTitle: string;
  exportMenuLabel: string;
  exportDailyCsv: string;
  exportSessionsCsv: string;
  exportFullJson: string;
  exportRedactedJson: string;
  range180d: string;
  streakLabel: (n: number) => string;
  monthProjectionPrefix: string;
  cacheSavingsLabel: string;
  selectedDayPrefix: string;
  clearSelectedDay: string;
  topModelLabel: string;
  sortByCacheHit: string;
  effectiveRateSuffix: string;
  workspaceTitle: string;
  workspaceSubtitle: string;
  emptyWorkspaces: string;
  workspaceFilterAll: string;
  modelFilterAll: string;
  viewFlat: string;
  viewGrouped: string;
  subagentBadge: (n: number) => string;
  hideSubagents: string;
  colCost: string;
  colCacheHit: string;
  diagnosticsTitle: string;
  stateSizeLabel: string;
  dedupSizeLabel: string;
  titleCoverageLabel: string;
  snapshotsCountLabel: string;
  pricingSourceLabel: string;
  pricingSourceLitellm: string;
  pricingSourceBaseline: string;
  pricingSourceMixed: string;
  pricingSourceUnavailable: string;
  serverQueryActive: string;
  sessionDetailToggle: string;
  workspaceUnbound: string;
  avgLineLabel: string;
  ttlActiveHint: string;

  // v1.6.0 additions
  showAllWorkspaces: (n: number) => string;
  collapseWorkspaces: string;
  preferencesLabel: string;
  preferencesTitle: string;
  currencyLabel: string;
  fxRateLabel: string;
  dailyBudgetLabel: string;
  monthlyBudgetLabel: string;
  budgetPlaceholder: string;
  budgetUsedLabel: (pct: number) => string;
  budgetExceededLabel: string;
  budgetProjectedOverLabel: string;
  themeLabel: string;
  languageLabel: string;
  viewBars: string;
  viewMatrix: string;
  colModel: string;
  colTokens: string;
  colEffRate: string;
  colSavings: string;
  viewDaySessions: string;
  dateFilterChip: (date: string) => string;
  copyIdLabel: string;
  copiedLabel: string;
  modelsUsedLabel: string;
  openInDashboard: string;
  shortcutsHint: string;
  exportCopiedFallback: (fmt: string) => string;
  exportFailed: string;
  sidebarWorkspacesTitle: string;
  sidebarPeriodToday: string;
  sidebarPeriodMonth: string;
  noBudgetConfigured: string;
};

const ZH_DICT: TranslationDict = {
  waitingDashboard: '正在等待监控面板数据...',
  loadingSidebar: '正在加载 Token 数据...',
  retry: '重试',
  retryLoad: '重试加载',
  initialScanBanner: '正在扫描历史会话，完成后自动更新图表与统计。',
  initialScanBannerShort: '正在扫描历史会话...',
  langSwitchLabel: 'EN',
  langSwitchTitle: 'Switch to English',

  dashboardSubtitle: '可观测性看板',
  countdownTitle: '自动刷新倒计时',
  syncIdleLabel: '增量索引就绪',
  syncRunningLabel: '正在同步...',
  refreshNow: '立即刷新',
  refreshingNow: '刷新中...',
  sidebarTitle: 'Token 用量简报',
  sidebarRefreshTitle: '立即刷新',
  sidebarOpenDashboardTitle: '打开完整监控大屏',
  tabOverview: '总览',
  tabSessions: '会话',
  tabSystem: '系统',

  todayFocus: '今日用量',
  todayLabel: '今日',
  monthlyCumulative: '本月累计',
  totalTokens: 'Token 总消耗量',
  totalSessions: '监控会话总数',
  totalMessages: '交互消息总数',
  totalCost: '预估总成本',
  activeLabel: '活跃',
  archivedLabel: '归档',
  activeSessionsShort: '活跃会话',
  messagesShort: '消息数',
  estCostShort: '预估成本',
  activeDaysSuffix: '天活跃',
  dailyAvgPrefix: '日均',
  costUnavailable: '不可用',
  noPricingMatch: '未匹配 LiteLLM 价格表',
  sessionMetaSummary: (total, archived, estimated) =>
    `共 ${total} 个会话 (${archived} 个归档)${estimated > 0 ? ` • ${estimated} 个估算` : ''}`,

  tokenBreakdownTitle: 'Token 构成细分',
  todayPrefix: '今日',
  classifiedTotal: '已分类总计',
  classifiedPct: '已归类',
  cacheHitLabel: '缓存命中',
  cacheHitFormulaHint: '输入侧口径：Cache Read / (Input + Cache Read)',
  ttlWarmLabel: '缓存热 <3m',
  ttlCoolingLabel: '将过期 3-5m',
  ttlColdLabel: '已冷 >5m',
  inputLabel: '输入 (Input)',
  outputLabel: '输出 (Output)',
  cacheLabel: '缓存 (Cache)',
  reasoningLabel: '深度思考 (Reasoning)',
  inputShort: '输入',
  outputShort: '输出',
  cacheShort: '缓存',
  reasoningShort: '深度思考',
  inputDesc: '净输入 (Input)',
  outputDesc: '净输出 (Output)',
  cacheReadDesc: '缓存命中 (Cache Read)',
  cacheWriteDesc: '缓存写入 (Cache Write)',
  reasoningDesc: '深度思考 (Reasoning)',

  heatmapTitle: '每日活跃热力图',
  heatmapSubtitle: '按调用真实时间戳归档',
  heatmapLess: '少',
  heatmapMore: '多',
  dayLabels: ['日', '一', '二', '三', '四', '五', '六'],
  last30Days: '最近 30 天',
  tokenThroughput: 'Token 用量',
  estimatedCostLabel: '预估费用',
  messagesCountLabel: '消息数',
  sessionsUnit: (n) => `${n} 个会话`,

  modelUsageTitle: '模型使用分布',
  modelUsageSubtitle: '按消耗降序',
  sessionsCountSuffix: '个会话',
  emptyModels: '暂无模型数据',
  moreModels: (n) => `+ 其余 ${n} 个模型`,

  sessionDeckTitle: '会话明细',
  sessionDeckSubtitle: '按最近活跃排序',
  colSession: '会话',
  colMode: '状态与来源',
  colMessages: '消息数',
  colTotal: 'Token 总量',
  colDelta: '增量',
  colPulse: '趋势',
  statusActive: '活跃',
  statusArchived: '已归档',
  modeReported: 'Reported',
  modeEstimated: 'Estimated',
  lastActivePrefix: '活跃于',
  emptySessions: '暂无会话数据',
  recentActiveSessions: '最近活跃会话',
  activeCountSuffix: '活跃',
  archivedCountSuffix: '已归档',
  expandMoreSessions: (n) => `展开其余 ${n} 个会话`,
  collapseSessions: '收起',
  emptySidebarSessions: '暂无活跃会话',
  msgShort: '条消息',

  coverageTitle: '采集覆盖率',
  coverageSubtitle: 'RPC / 本地数据源',
  trackingScope: '会话范围',
  trackedSessions: '已跟踪',
  changedSessions: '近期变更',
  exportHealth: '导出覆盖',
  exportedCoverage: '已导出',
  lastExportWrite: '上次导出',
  archivedStable: '已归档稳定',

  systemStatusTitle: '运行状态',
  systemStatusSubtitle: '采集流水线',
  exportPipeline: 'RPC 导出管道',
  lastExportTime: '最近导出',
  neverExported: '暂无记录',

  configTitle: '运行时配置',
  configSubtitle: '当前参数',
  sessionRootLabel: '会话目录',
  rpcExportLabel: 'RPC 自动导出',
  stepsExportLabel: '步骤明细导出',
  enabled: '已启用',
  disabled: '未启用',
  stepsMetaOnlyTitle: 'Steps：仅元数据',
  stepsMetaOnlyCopy: '仅导出时间、模型与角色元数据，完整正文按需关闭。',

  aboutTitle: '核算口径',
  aboutSubtitle: '计量规范',
  aboutItems: [
    { label: 'Reported', text: '源自本地 RPC 响应载荷的精确 Token 计量。' },
    { label: 'Estimated', text: '无 RPC 载荷时的启发式字符保底估算。' },
    { label: '跨会话仲裁', text: '按 responseId 归属唯一父会话，剔除 Subagent 克隆重复并融合撤回分支。' },
    { label: '真实按日归属', text: '严格依每次调用真实时间戳入账对应自然日与当日模型价格。' }
  ],

  runtimeStatusTitle: '运行状态',
  dataSyncLabel: '数据同步',
  backgroundExportLabel: '后台导出',
  syncingText: '同步中...',
  exportingText: '导出中...',
  notStarted: '未同步',
  idleText: '空闲',

  trendTitle: '每日消耗趋势',
  trendSubtitle: '多维指标切换',
  trendTokens: 'Token 量',
  trendCost: '预估费用',
  trendCacheHit: '缓存命中率',
  range7d: '7天',
  range30d: '30天',
  range90d: '90天',
  periodToday: '今日',
  periodMonth: '本月',
  period30d: '近30天',
  trendTotalLabel: '周期合计',
  trendPeakLabel: '单日峰值',
  trendAvgLabel: '日均',

  sortByTokens: '按用量',
  sortByCost: '按费用',
  showAllModels: (n) => `展开全部 ${n} 个模型`,
  collapseModels: '收起',
  costShareLabel: '费用占比',

  searchSessionsPlaceholder: '搜索会话标题或 ID...',
  filterAll: '全部',
  filterActive: '活跃',
  filterArchived: '已归档',
  filterReported: 'Reported',
  filterEstimated: 'Estimated',
  truncatedSessionsNotice: (shown, total) => `已载入最近 ${shown} / ${total} 个会话（受限于视图载荷上限）`,
  pageSummary: (current, totalPages, totalItems) => `第 ${current}/${totalPages} 页 · 共 ${totalItems} 条`,
  prevPage: '上一页',
  nextPage: '下一页',
  noMatchingSessions: '没有匹配的会话',

  exportCsv: '导出 CSV',
  exportJson: '导出 JSON',
  exportSuccess: (fmt) => `已导出 ${fmt}`,
  forceExportBtn: '强制全量导出',
  resetCacheBtn: '重建缓存索引',
  resetCacheConfirm: '确定清空缓存并重新解析全部会话？',
  confirmBtn: '确认',
  cancelBtn: '取消',
  lastSyncLabel: '最近同步',
  pollIntervalLabel: '轮询间隔',
  missingModelsLabel: '未匹配定价',
  exportPipelineIdleMsg: '后台 JSONL 导出空闲中。',
  exportPipelineRunningMsg: '正在导出 Antigravity 会话...',

  themeAuto: '自动',
  themeLight: '浅色',
  themeDark: '深色',
  themeSwitchTitle: '切换主题（自动 / 浅色 / 深色）',
  exportMenuLabel: '导出',
  exportDailyCsv: '日报 CSV',
  exportSessionsCsv: '会话 CSV（全量）',
  exportFullJson: '完整报告 JSON',
  exportRedactedJson: '脱敏报告 JSON',
  range180d: '180天',
  streakLabel: (n) => `连续 ${n} 天`,
  monthProjectionPrefix: '月末预估',
  cacheSavingsLabel: '缓存省下',
  selectedDayPrefix: '已锁定日期',
  clearSelectedDay: '返回今日',
  topModelLabel: '主力模型',
  sortByCacheHit: '按命中率',
  effectiveRateSuffix: '/1M',
  workspaceTitle: '项目工作区分布',
  workspaceSubtitle: '按预估费用与消耗归因',
  emptyWorkspaces: '暂无已绑定工作区的会话数据',
  workspaceFilterAll: '全部工作区',
  modelFilterAll: '全部模型',
  viewFlat: '扁平列表',
  viewGrouped: '主会话聚合',
  subagentBadge: (n) => `+${n} 子代理`,
  hideSubagents: '隐藏子代理',
  colCost: '预估费用',
  colCacheHit: '命中率',
  diagnosticsTitle: '存储与数据健康',
  stateSizeLabel: '活跃账本体积',
  dedupSizeLabel: '去重索引体积',
  titleCoverageLabel: '真实标题覆盖率',
  snapshotsCountLabel: '保留快照数',
  pricingSourceLabel: '定价来源',
  pricingSourceLitellm: 'LiteLLM 远端',
  pricingSourceBaseline: '内置兜底表',
  pricingSourceMixed: '远端 + 兜底混合',
  pricingSourceUnavailable: '不可用',
  serverQueryActive: '全量服务端检索',
  sessionDetailToggle: '展开详情',
  workspaceUnbound: '未绑定工作区',
  avgLineLabel: '均值线',
  ttlActiveHint: '距最近会话活跃时间（Prompt Cache 5 分钟 TTL 窗口）',

  showAllWorkspaces: (n) => `展开全部 ${n} 个工作区`,
  collapseWorkspaces: '收起',
  preferencesLabel: '偏好',
  preferencesTitle: '外观、币种与预算警戒',
  currencyLabel: '计价币种',
  fxRateLabel: 'USD → CNY 汇率',
  dailyBudgetLabel: '日预算 (USD)',
  monthlyBudgetLabel: '月预算 (USD)',
  budgetPlaceholder: '留空关闭',
  budgetUsedLabel: (pct) => `预算 ${pct.toFixed(0)}%`,
  budgetExceededLabel: '已超预算',
  budgetProjectedOverLabel: '预计超支',
  themeLabel: '外观主题',
  languageLabel: '界面语言',
  viewBars: '条形',
  viewMatrix: '矩阵',
  colModel: '模型',
  colTokens: 'Token 量',
  colEffRate: '有效单价',
  colSavings: '缓存省下',
  viewDaySessions: '查看当日会话 →',
  dateFilterChip: (date) => `日期: ${date}`,
  copyIdLabel: '复制 ID',
  copiedLabel: '已复制',
  modelsUsedLabel: '模型',
  openInDashboard: '在大屏打开',
  shortcutsHint: '快捷键: 1/2/3 切页 · r 刷新 · / 搜索 · Esc 关闭',
  exportCopiedFallback: (fmt) => `已复制 ${fmt} 到剪贴板`,
  exportFailed: '导出失败',
  sidebarWorkspacesTitle: '项目工作区 Top',
  sidebarPeriodToday: '今日',
  sidebarPeriodMonth: '本月',
  noBudgetConfigured: '未设预算'
};

const EN_DICT: TranslationDict = {
  waitingDashboard: 'Waiting for telemetry...',
  loadingSidebar: 'Loading token telemetry...',
  retry: 'Retry',
  retryLoad: 'Retry Load',
  initialScanBanner: 'Scanning local session history. Charts will populate automatically.',
  initialScanBannerShort: 'Scanning local sessions...',
  langSwitchLabel: '中文',
  langSwitchTitle: '切换至简体中文',

  dashboardSubtitle: 'Observability',
  countdownTitle: 'Auto-refresh countdown',
  syncIdleLabel: 'Incremental Ready',
  syncRunningLabel: 'Syncing...',
  refreshNow: 'Refresh',
  refreshingNow: 'Refreshing...',
  sidebarTitle: 'TokenScope Brief',
  sidebarRefreshTitle: 'Refresh now',
  sidebarOpenDashboardTitle: 'Open full dashboard',
  tabOverview: 'Overview',
  tabSessions: 'Sessions',
  tabSystem: 'System',

  todayFocus: 'Today',
  todayLabel: 'Today',
  monthlyCumulative: 'Monthly',
  totalTokens: 'Total Tokens',
  totalSessions: 'Sessions',
  totalMessages: 'Messages',
  totalCost: 'Est. Total Cost',
  activeLabel: 'Active',
  archivedLabel: 'Archived',
  activeSessionsShort: 'Active',
  messagesShort: 'Messages',
  estCostShort: 'Est. Cost',
  activeDaysSuffix: 'd active',
  dailyAvgPrefix: 'Avg',
  costUnavailable: 'N/A',
  noPricingMatch: 'Unpriced in LiteLLM',
  sessionMetaSummary: (total, archived, estimated) =>
    `${total} sessions (${archived} archived)${estimated > 0 ? ` • ${estimated} est.` : ''}`,

  tokenBreakdownTitle: 'Token Mix',
  todayPrefix: 'Today',
  classifiedTotal: 'Categorized',
  classifiedPct: 'classified',
  cacheHitLabel: 'Cache Hit',
  cacheHitFormulaHint: 'Input-side ratio: Cache Read / (Input + Cache Read)',
  ttlWarmLabel: 'Warm <3m',
  ttlCoolingLabel: 'Cooling 3-5m',
  ttlColdLabel: 'Cold >5m',
  inputLabel: 'Input',
  outputLabel: 'Output',
  cacheLabel: 'Cache',
  reasoningLabel: 'Reasoning',
  inputShort: 'Input',
  outputShort: 'Output',
  cacheShort: 'Cache',
  reasoningShort: 'Reasoning',
  inputDesc: 'Input',
  outputDesc: 'Output',
  cacheReadDesc: 'Cache Read',
  cacheWriteDesc: 'Cache Write',
  reasoningDesc: 'Reasoning',

  heatmapTitle: 'Daily Activity Heatmap',
  heatmapSubtitle: 'Attributed by call timestamp',
  heatmapLess: 'Less',
  heatmapMore: 'More',
  dayLabels: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
  last30Days: 'Last 30 Days',
  tokenThroughput: 'Tokens',
  estimatedCostLabel: 'Est. Cost',
  messagesCountLabel: 'Messages',
  sessionsUnit: (n) => `${n} session${n === 1 ? '' : 's'}`,

  modelUsageTitle: 'Model Distribution',
  modelUsageSubtitle: 'By token volume',
  sessionsCountSuffix: 'sessions',
  emptyModels: 'No model telemetry',
  moreModels: (n) => `+ ${n} more models`,

  sessionDeckTitle: 'Sessions',
  sessionDeckSubtitle: 'Ordered by recent activity',
  colSession: 'Session',
  colMode: 'Status & Source',
  colMessages: 'Messages',
  colTotal: 'Total Tokens',
  colDelta: 'Delta',
  colPulse: 'Trend',
  statusActive: 'Active',
  statusArchived: 'Archived',
  modeReported: 'Reported',
  modeEstimated: 'Estimated',
  lastActivePrefix: 'Seen',
  emptySessions: 'No sessions recorded',
  recentActiveSessions: 'Recent Sessions',
  activeCountSuffix: 'active',
  archivedCountSuffix: 'archived',
  expandMoreSessions: (n) => `Show ${n} more`,
  collapseSessions: 'Collapse',
  emptySidebarSessions: 'No active sessions',
  msgShort: 'msg',

  coverageTitle: 'Ingestion Coverage',
  coverageSubtitle: 'RPC & Local Store',
  trackingScope: 'Scope',
  trackedSessions: 'Tracked',
  changedSessions: 'Changed',
  exportHealth: 'Export Health',
  exportedCoverage: 'Exported',
  lastExportWrite: 'Last Export',
  archivedStable: 'Archived Stable',

  systemStatusTitle: 'Pipeline Status',
  systemStatusSubtitle: 'Ingestion Worker',
  exportPipeline: 'RPC Export Pipeline',
  lastExportTime: 'Last Export',
  neverExported: 'Never',

  configTitle: 'Runtime Config',
  configSubtitle: 'Parameters',
  sessionRootLabel: 'Session Root',
  rpcExportLabel: 'RPC Auto-Export',
  stepsExportLabel: 'Steps JSONL',
  enabled: 'Enabled',
  disabled: 'Disabled',
  stepsMetaOnlyTitle: 'Steps: Metadata Only',
  stepsMetaOnlyCopy: 'Exports timestamps, models, and roles only.',

  aboutTitle: 'Accounting Spec',
  aboutSubtitle: 'Methodology',
  aboutItems: [
    { label: 'Reported', text: 'Exact payload usage from Antigravity language-server RPC.' },
    { label: 'Estimated', text: 'Heuristic byte-length fallback when RPC payloads are absent.' },
    { label: 'Cross-Session Dedup', text: 'Arbitrates responseId ownership and fuses reverted branches.' },
    { label: 'True Daily Attribution', text: 'Bins every call onto its exact local calendar date and model rate.' }
  ],

  runtimeStatusTitle: 'Status',
  dataSyncLabel: 'Sync',
  backgroundExportLabel: 'Export',
  syncingText: 'Syncing...',
  exportingText: 'Exporting...',
  notStarted: 'Idle',
  idleText: 'Idle',

  trendTitle: 'Daily Trend',
  trendSubtitle: 'Switch metric & window',
  trendTokens: 'Tokens',
  trendCost: 'Est. Cost',
  trendCacheHit: 'Cache Hit',
  range7d: '7d',
  range30d: '30d',
  range90d: '90d',
  periodToday: 'Today',
  periodMonth: 'Month',
  period30d: '30d',
  trendTotalLabel: 'Window Total',
  trendPeakLabel: 'Peak Day',
  trendAvgLabel: 'Daily Avg',

  sortByTokens: 'Tokens',
  sortByCost: 'Cost',
  showAllModels: (n) => `Show all ${n} models`,
  collapseModels: 'Collapse',
  costShareLabel: 'Cost share',

  searchSessionsPlaceholder: 'Search session title or ID...',
  filterAll: 'All',
  filterActive: 'Active',
  filterArchived: 'Archived',
  filterReported: 'Reported',
  filterEstimated: 'Estimated',
  truncatedSessionsNotice: (shown, total) => `Loaded latest ${shown} / ${total} sessions (payload cap)`,
  pageSummary: (current, totalPages, totalItems) => `Page ${current}/${totalPages} · ${totalItems} items`,
  prevPage: 'Prev',
  nextPage: 'Next',
  noMatchingSessions: 'No matching sessions',

  exportCsv: 'CSV',
  exportJson: 'JSON',
  exportSuccess: (fmt) => `Exported ${fmt}`,
  forceExportBtn: 'Force Export All',
  resetCacheBtn: 'Reset Cache',
  resetCacheConfirm: 'Clear cache and reprocess all sessions?',
  confirmBtn: 'Confirm',
  cancelBtn: 'Cancel',
  lastSyncLabel: 'Last Sync',
  pollIntervalLabel: 'Poll Interval',
  missingModelsLabel: 'Unpriced',
  exportPipelineIdleMsg: 'Background JSONL export is idle.',
  exportPipelineRunningMsg: 'Exporting Antigravity sessions...',

  themeAuto: 'Auto',
  themeLight: 'Light',
  themeDark: 'Dark',
  themeSwitchTitle: 'Cycle theme (Auto / Light / Dark)',
  exportMenuLabel: 'Export',
  exportDailyCsv: 'Daily CSV',
  exportSessionsCsv: 'Sessions CSV (Full)',
  exportFullJson: 'Full Report JSON',
  exportRedactedJson: 'Redacted JSON',
  range180d: '180d',
  streakLabel: (n) => `${n}d streak`,
  monthProjectionPrefix: 'Est. month',
  cacheSavingsLabel: 'Cache saved',
  selectedDayPrefix: 'Selected date',
  clearSelectedDay: 'Back to today',
  topModelLabel: 'Top model',
  sortByCacheHit: 'Cache %',
  effectiveRateSuffix: '/1M',
  workspaceTitle: 'Workspace Attribution',
  workspaceSubtitle: 'Grouped by project cost & volume',
  emptyWorkspaces: 'No workspace-bound sessions yet',
  workspaceFilterAll: 'All workspaces',
  modelFilterAll: 'All models',
  viewFlat: 'Flat',
  viewGrouped: 'Grouped',
  subagentBadge: (n) => `+${n} sub`,
  hideSubagents: 'Hide subagents',
  colCost: 'Est. Cost',
  colCacheHit: 'Cache Hit',
  diagnosticsTitle: 'Storage & Health',
  stateSizeLabel: 'State file size',
  dedupSizeLabel: 'Dedup index size',
  titleCoverageLabel: 'Title coverage',
  snapshotsCountLabel: 'Retained snapshots',
  pricingSourceLabel: 'Pricing source',
  pricingSourceLitellm: 'LiteLLM remote',
  pricingSourceBaseline: 'Built-in baseline',
  pricingSourceMixed: 'Remote + baseline',
  pricingSourceUnavailable: 'Unavailable',
  serverQueryActive: 'Full server query',
  sessionDetailToggle: 'Details',
  workspaceUnbound: 'No workspace',
  avgLineLabel: 'Avg',
  ttlActiveHint: 'Elapsed since last activity (5-minute Prompt Cache TTL window)',

  showAllWorkspaces: (n) => `Show all ${n} workspaces`,
  collapseWorkspaces: 'Collapse',
  preferencesLabel: 'Prefs',
  preferencesTitle: 'Appearance, Currency & Budgets',
  currencyLabel: 'Currency',
  fxRateLabel: 'USD → CNY Rate',
  dailyBudgetLabel: 'Daily Budget (USD)',
  monthlyBudgetLabel: 'Monthly Budget (USD)',
  budgetPlaceholder: 'Off',
  budgetUsedLabel: (pct) => `${pct.toFixed(0)}% of budget`,
  budgetExceededLabel: 'Over budget',
  budgetProjectedOverLabel: 'Proj. over',
  themeLabel: 'Theme',
  languageLabel: 'Language',
  viewBars: 'Bars',
  viewMatrix: 'Matrix',
  colModel: 'Model',
  colTokens: 'Tokens',
  colEffRate: 'Eff. Rate',
  colSavings: 'Saved',
  viewDaySessions: "View day's sessions →",
  dateFilterChip: (date) => `Date: ${date}`,
  copyIdLabel: 'Copy ID',
  copiedLabel: 'Copied',
  modelsUsedLabel: 'Models',
  openInDashboard: 'Open in Dashboard',
  shortcutsHint: 'Shortcuts: 1/2/3 tabs · r refresh · / search · Esc close',
  exportCopiedFallback: (fmt) => `Copied ${fmt} to clipboard`,
  exportFailed: 'Export failed',
  sidebarWorkspacesTitle: 'Top Workspaces',
  sidebarPeriodToday: 'Today',
  sidebarPeriodMonth: 'Month',
  noBudgetConfigured: 'No budget'
};

export const i18n = derived(locale, ($locale) => ($locale === 'en' ? EN_DICT : ZH_DICT));
