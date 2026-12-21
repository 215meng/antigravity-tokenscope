export interface SharedThemeCssOptions {
  host: 'vscode' | 'mcp';
  view: 'dashboard' | 'sidebar';
  embeddedFontsCss: string;
}

export function buildSharedThemeCss(options: SharedThemeCssOptions): string;
