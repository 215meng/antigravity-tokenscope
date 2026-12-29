import {
  applyDocumentTheme,
  applyHostFonts,
  applyHostStyleVariables,
  type McpUiHostContext
} from '@modelcontextprotocol/ext-apps';
import { get, writable } from 'svelte/store';

export type ThemePreference = 'auto' | 'light' | 'dark';

const THEME_STORAGE_KEY = 'tokenscope-theme-preference';

let lastHostTheme: 'light' | 'dark' | undefined;

function readInitialThemePreference(): ThemePreference {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
      if (saved === 'light' || saved === 'dark' || saved === 'auto') {
        return saved;
      }
    }
  } catch {
  }
  return 'auto';
}

export const themePreference = writable<ThemePreference>(readInitialThemePreference());

function applyEffectiveTheme(pref: ThemePreference): void {
  if (typeof document === 'undefined') {
    return;
  }
  if (pref === 'light' || pref === 'dark') {
    applyDocumentTheme(pref);
    return;
  }
  if (lastHostTheme) {
    applyDocumentTheme(lastHostTheme);
    return;
  }
  if (typeof document.documentElement !== 'undefined') {
    document.documentElement.removeAttribute('data-theme');
  }
}

// Immediately apply persisted manual theme preference on initial load.
applyEffectiveTheme(get(themePreference));

if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  window.addEventListener('storage', (event) => {
    if (event.key !== THEME_STORAGE_KEY) {
      return;
    }
    const next = readInitialThemePreference();
    themePreference.set(next);
    applyEffectiveTheme(next);
  });
}

export function setThemePreference(next: ThemePreference): void {
  themePreference.set(next);
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(THEME_STORAGE_KEY, next);
    }
  } catch {
  }
  applyEffectiveTheme(next);
}

export function cycleThemePreference(): void {
  const current = get(themePreference);
  const next: ThemePreference = current === 'auto' ? 'light' : current === 'light' ? 'dark' : 'auto';
  setThemePreference(next);
}

export function applyMcpHostContext(ctx?: Partial<McpUiHostContext> | null): void {
  if (!ctx) {
    return;
  }

  if (ctx.theme === 'light' || ctx.theme === 'dark') {
    lastHostTheme = ctx.theme;
    if (get(themePreference) === 'auto') {
      applyDocumentTheme(ctx.theme);
    }
  }

  if (ctx.styles?.variables) {
    applyHostStyleVariables(ctx.styles.variables);
  }

  if (ctx.styles?.css?.fonts) {
    applyHostFonts(ctx.styles.css.fonts);
  }
}
