import { writable } from 'svelte/store';
import type { SessionQueryViewMode } from '../../types';

export type CurrencyCode = 'USD' | 'CNY';
export type TrendMetricMode = 'tokens' | 'cost' | 'cacheHit';
export type TrendRangeDays = 7 | 30 | 90 | 180;
export type ModelSortMode = 'tokens' | 'cost' | 'cacheHit';
export type ModelViewMode = 'bars' | 'matrix';
export type BreakdownPeriod = 'today' | 'month' | '30d';

export type UserPreferences = {
  currency: CurrencyCode;
  usdToCnyRate: number;
  dailyBudgetUsd: number | null;
  monthlyBudgetUsd: number | null;
  trendMetric: TrendMetricMode;
  trendRange: TrendRangeDays;
  modelSort: ModelSortMode;
  modelViewMode: ModelViewMode;
  sessionViewMode: SessionQueryViewMode;
  hideSubagents: boolean;
  breakdownPeriod: BreakdownPeriod;
};

export const PREFERENCES_STORAGE_KEY = 'tokenscope-preferences-v1';

export const DEFAULT_PREFERENCES: UserPreferences = {
  currency: 'USD',
  usdToCnyRate: 7.25,
  dailyBudgetUsd: null,
  monthlyBudgetUsd: null,
  trendMetric: 'tokens',
  trendRange: 30,
  modelSort: 'tokens',
  modelViewMode: 'bars',
  sessionViewMode: 'flat',
  hideSubagents: false,
  breakdownPeriod: 'today'
};

function sanitizePositiveNumber(value: unknown, min: number, max: number, fallback: number): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num) || num < min || num > max) {
    return fallback;
  }
  return Number(num.toFixed(4));
}

function sanitizeNullableBudget(value: unknown): number | null {
  if (value === null || value === undefined || value === '') {
    return null;
  }
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num) || num <= 0) {
    return null;
  }
  return Number(Math.min(num, 1_000_000).toFixed(2));
}

function sanitizePreferences(raw: unknown): UserPreferences {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_PREFERENCES };
  }
  const obj = raw as Record<string, unknown>;
  return {
    currency: obj.currency === 'CNY' ? 'CNY' : 'USD',
    usdToCnyRate: sanitizePositiveNumber(obj.usdToCnyRate, 0.1, 100, DEFAULT_PREFERENCES.usdToCnyRate),
    dailyBudgetUsd: sanitizeNullableBudget(obj.dailyBudgetUsd),
    monthlyBudgetUsd: sanitizeNullableBudget(obj.monthlyBudgetUsd),
    trendMetric: obj.trendMetric === 'cost' || obj.trendMetric === 'cacheHit' ? obj.trendMetric : 'tokens',
    trendRange: obj.trendRange === 7 || obj.trendRange === 90 || obj.trendRange === 180 ? obj.trendRange : 30,
    modelSort: obj.modelSort === 'cost' || obj.modelSort === 'cacheHit' ? obj.modelSort : 'tokens',
    modelViewMode: obj.modelViewMode === 'matrix' ? 'matrix' : 'bars',
    sessionViewMode: obj.sessionViewMode === 'grouped' ? 'grouped' : 'flat',
    hideSubagents: obj.hideSubagents === true,
    breakdownPeriod: obj.breakdownPeriod === 'month' || obj.breakdownPeriod === '30d' ? obj.breakdownPeriod : 'today'
  };
}

function readInitialPreferences(): UserPreferences {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const saved = window.localStorage.getItem(PREFERENCES_STORAGE_KEY);
      if (saved) {
        return sanitizePreferences(JSON.parse(saved));
      }
    }
  } catch {
    // Ignore storage read/parse errors
  }
  return { ...DEFAULT_PREFERENCES };
}

function persistPreferences(next: UserPreferences): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify(next));
    }
  } catch {
    // Ignore storage write errors
  }
}

export const preferences = writable<UserPreferences>(readInitialPreferences());

export function updatePreferences(patch: Partial<UserPreferences>): void {
  preferences.update((current) => {
    const next = sanitizePreferences({ ...current, ...patch });
    persistPreferences(next);
    return next;
  });
}

export function setCurrency(currency: CurrencyCode): void {
  updatePreferences({ currency });
}

export function toggleCurrency(): void {
  preferences.update((current) => {
    const next: UserPreferences = {
      ...current,
      currency: current.currency === 'USD' ? 'CNY' : 'USD'
    };
    persistPreferences(next);
    return next;
  });
}

export function setUsdToCnyRate(rate: number): void {
  updatePreferences({ usdToCnyRate: rate });
}

export function setDailyBudgetUsd(amount: number | null): void {
  updatePreferences({ dailyBudgetUsd: amount });
}

export function setMonthlyBudgetUsd(amount: number | null): void {
  updatePreferences({ monthlyBudgetUsd: amount });
}

export function resetPreferences(): void {
  const next = { ...DEFAULT_PREFERENCES };
  preferences.set(next);
  persistPreferences(next);
}

if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  window.addEventListener('storage', (event) => {
    if (event.key !== PREFERENCES_STORAGE_KEY) {
      return;
    }
    preferences.set(readInitialPreferences());
  });
}
