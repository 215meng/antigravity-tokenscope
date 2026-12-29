import type { DashboardState } from '../../types';
import type { Locale } from './i18n';

export function formatNumber(value: number): string {
  return new Intl.NumberFormat('en-US').format(value);
}

export function formatCompact(value: number): string {
  if (!Number.isFinite(value) || value === 0) return '0';
  const abs = Math.abs(value);
  if (abs >= 999_950_000) {
    return `${(value / 1_000_000_000).toFixed(1)}B`;
  }
  if (abs >= 999_950) {
    return `${(value / 1_000_000).toFixed(1)}M`;
  }
  if (abs >= 1_000) {
    return `${(value / 1_000).toFixed(1)}K`;
  }
  return Math.round(value).toString();
}

export function formatUsd(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  if (Math.abs(safe) >= 1) {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(safe);
  }

  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 4, maximumFractionDigits: 4 }).format(safe);
}

export type CurrencyFormatOptions = {
  currency?: 'USD' | 'CNY';
  usdToCnyRate?: number;
};

export function formatCurrency(usdValue: number, options?: CurrencyFormatOptions): string {
  const safeUsd = Number.isFinite(usdValue) ? usdValue : 0;
  if (options?.currency === 'CNY') {
    const rate =
      typeof options.usdToCnyRate === 'number' && Number.isFinite(options.usdToCnyRate) && options.usdToCnyRate > 0
        ? options.usdToCnyRate
        : 7.25;
    const cny = safeUsd * rate;
    const abs = Math.abs(cny);
    const digits = abs >= 1 ? 2 : abs >= 0.01 ? 3 : 4;
    const sign = cny < 0 ? '-' : '';
    const formatted = abs.toLocaleString('en-US', {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits
    });
    return `${sign}¥${formatted}`;
  }
  return formatUsd(safeUsd);
}

export function formatDate(timestamp: number, locale: Locale = 'en'): string {
  return new Date(timestamp).toLocaleString(locale === 'zh' ? 'zh-CN' : 'en-US');
}

export function formatRelative(
  timestamp: number,
  now: number = Date.now(),
  locale: Locale = 'en'
): string {
  const seconds = Math.max(0, Math.round((now - timestamp) / 1000));
  if (locale === 'zh') {
    if (seconds < 60) {
      return `${seconds}秒前`;
    }
    if (seconds < 3600) {
      return `${Math.round(seconds / 60)}分钟前`;
    }
    if (seconds < 86400) {
      return `${Math.round(seconds / 3600)}小时前`;
    }
    return `${Math.round(seconds / 86400)}天前`;
  }

  if (seconds < 60) {
    return `${seconds}s ago`;
  }
  if (seconds < 3600) {
    return `${Math.round(seconds / 60)}m ago`;
  }
  if (seconds < 86400) {
    return `${Math.round(seconds / 3600)}h ago`;
  }
  return `${Math.round(seconds / 86400)}d ago`;
}

export function formatSource(
  source: DashboardState['sessions'][number]['source'],
  locale: Locale = 'en'
): string {
  if (locale === 'zh') {
    return source === 'rpc-artifact' ? 'RPC 采集' : '本地文件';
  }
  return source === 'rpc-artifact' ? 'RPC artifact' : 'Filesystem';
}

export function formatExportStatus(
  status: DashboardState['exportStatus']['status'],
  locale: Locale = 'en'
): string {
  if (locale === 'zh') {
    if (status === 'running') {
      return '运行中';
    }
    if (status === 'error') {
      return '异常';
    }
    return '空闲';
  }

  if (status === 'running') {
    return 'Running';
  }
  if (status === 'error') {
    return 'Error';
  }
  return 'Idle';
}
