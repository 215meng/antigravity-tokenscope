import * as vscode from 'vscode';

export function getWebviewHtml(webview: vscode.Webview, extensionUri: vscode.Uri): string {
  const scriptUri = webview.asWebviewUri(vscode.Uri.joinPath(extensionUri, 'dist', 'webview', 'main.js'));
  const nonce = createNonce();

  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta
      http-equiv="Content-Security-Policy"
      content="default-src 'none'; img-src ${webview.cspSource} data:; style-src 'unsafe-inline' ${webview.cspSource}; script-src 'nonce-${nonce}';"
    />
    <title>Antigravity TokenScope</title>
    <style>
      :root {
        color-scheme: dark light;
        /* Fallbacks for standalone testing, overridden by VS Code themes when available */
        --bg: var(--vscode-editor-background, #0b1012);
        --bg-elevated: var(--vscode-editorWidget-background, rgba(20, 29, 33, 0.88));
        --panel: var(--vscode-panel-background, rgba(15, 22, 25, 0.82));
        --surface-base: var(--bg);
        --surface-glass: color-mix(in srgb, var(--bg-elevated) 78%, transparent);
        --surface-elevated: color-mix(in srgb, var(--bg-elevated) 92%, #ffffff 4%);
        --popover-bg: var(--vscode-editorWidget-background, #121a1d);
        --panel-deep: color-mix(in srgb, var(--bg-elevated) 84%, #000 16%);
        --line: var(--vscode-widget-border, rgba(148, 194, 179, 0.14));
        --line-hover: rgba(148, 214, 192, 0.3);
        --line-strong: var(--vscode-focusBorder, rgba(171, 220, 204, 0.28));
        --edge-highlight: linear-gradient(90deg, transparent, rgba(136, 216, 176, 0.55), transparent);
        --text: var(--vscode-editor-foreground, #e8f1ed);
        --muted: var(--vscode-descriptionForeground, #93a79f);
        --accent: var(--vscode-textLink-foreground, #5eead4);
        --accent-strong: var(--vscode-textLink-activeForeground, #a7f3d0);
        --accent-emerald: #b9f48c;
        --accent-cache: #60a5fa;
        --warm: var(--vscode-editorWarning-foreground, #fbbf24);
        --danger: var(--vscode-editorError-foreground, #f87171);
        --focus: var(--vscode-focusBorder, #38bdf8);
        --surface-line: rgba(255, 255, 255, 0.06);
        --surface-subtle: rgba(255, 255, 255, 0.028);
        --track-bg: rgba(255, 255, 255, 0.06);
        --bar-neutral: rgba(255, 255, 255, 0.35);
        --shadow: 0 20px 50px rgba(0, 0, 0, 0.32);
        --shadow-elevated: 0 10px 28px rgba(0, 0, 0, 0.28), inset 0 1px 0 rgba(255, 255, 255, 0.04);
        --ease-spring: cubic-bezier(0.22, 1, 0.36, 1);
        --hm-0: rgba(255, 255, 255, 0.035);
        --hm-border-0: rgba(255, 255, 255, 0.06);
        --hm-1: #163242;
        --hm-2: #17445a;
        --hm-3: #185773;
        --hm-4: #186a8c;
        --hm-5: #177ea6;
        --hm-6: #1a92bf;
        --hm-7: #25a6d6;
        --hm-8: #3cb9e8;
        --hm-9: #5ecdf5;
        --hm-10: #8ae0fc;
        --code-font: "SFMono-Regular", Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace;
        --font-display: var(--vscode-font-family, "Segoe UI", "Inter", "SF Pro Text", Arial, sans-serif);
        --font-body: var(--vscode-font-family, "Segoe UI", "Inter", "SF Pro Text", Arial, sans-serif);
        --radius: 18px;
        
        --spacing-xs: 4px;
        --spacing-sm: 8px;
        --spacing-md: 16px;
        --spacing-lg: 24px;
        --spacing-xl: 32px;
        --spacing-2xl: 48px;
        
        --hero-bg: linear-gradient(180deg, var(--bg-elevated) 0%, var(--panel) 100%);
        --canvas-bg: transparent;
        --rail-bg: var(--panel);
        --deck-bg: var(--panel);
      }

      :root[data-theme="light"],
      body.vscode-light {
        color-scheme: light;
        --bg: var(--vscode-editor-background, #f4f7f6);
        --bg-elevated: var(--vscode-editorWidget-background, rgba(255, 255, 255, 0.94));
        --panel: var(--vscode-panel-background, #ffffff);
        --surface-base: var(--bg);
        --surface-glass: color-mix(in srgb, var(--bg-elevated) 88%, #ffffff 12%);
        --surface-elevated: #ffffff;
        --popover-bg: #ffffff;
        --panel-deep: #eaf0ee;
        --line: var(--vscode-widget-border, rgba(15, 23, 42, 0.12));
        --line-hover: rgba(13, 148, 136, 0.42);
        --line-strong: var(--vscode-focusBorder, rgba(15, 23, 42, 0.22));
        --edge-highlight: linear-gradient(90deg, transparent, rgba(13, 148, 136, 0.42), transparent);
        --text: var(--vscode-editor-foreground, #0f172a);
        --muted: var(--vscode-descriptionForeground, #475569);
        --accent: #0f766e;
        --accent-strong: #115e59;
        --accent-emerald: #15803d;
        --accent-cache: #2563eb;
        --warm: #b45309;
        --danger: #b91c1c;
        --focus: #0284c7;
        --surface-line: rgba(15, 23, 42, 0.08);
        --surface-subtle: rgba(15, 23, 42, 0.035);
        --track-bg: rgba(15, 23, 42, 0.08);
        --bar-neutral: rgba(15, 23, 42, 0.28);
        --shadow: 0 18px 42px rgba(15, 23, 42, 0.1);
        --shadow-elevated: 0 8px 24px rgba(15, 23, 42, 0.07), inset 0 1px 0 rgba(255, 255, 255, 0.8);
        --hm-0: rgba(15, 23, 42, 0.05);
        --hm-border-0: rgba(15, 23, 42, 0.1);
        --hm-1: #dff3fc;
        --hm-2: #c0e6f8;
        --hm-3: #9dd6f2;
        --hm-4: #78c4ea;
        --hm-5: #52b1e0;
        --hm-6: #2e9ed4;
        --hm-7: #1c88be;
        --hm-8: #1471a1;
        --hm-9: #0f5c85;
        --hm-10: #0a4668;
      }

      body.vscode-light {
        background:
          radial-gradient(circle at 0% 0%, rgba(15, 118, 110, 0.05), transparent 42%),
          radial-gradient(circle at 100% 0%, rgba(37, 99, 235, 0.04), transparent 38%),
          linear-gradient(140deg, var(--bg) 0%, var(--panel-deep) 100%);
      }
      body.vscode-light .dashboard-app-shell::before {
        background-image:
          linear-gradient(rgba(15, 23, 42, 0.03) 1px, transparent 1px),
          linear-gradient(90deg, rgba(15, 23, 42, 0.03) 1px, transparent 1px);
      }

      * { box-sizing: border-box; }
      html, body { margin: 0; padding: 0; background: var(--bg); color: var(--text); }
      body {
        font: 13px/1.45 var(--vscode-font-family, "Segoe UI", "Inter", "SF Pro Text", Arial, sans-serif);
        min-height: 100vh;
        background:
          radial-gradient(circle at 0% 0%, rgba(255, 255, 255, 0.03), transparent 42%),
          radial-gradient(circle at 100% 0%, rgba(255, 255, 255, 0.02), transparent 38%),
          linear-gradient(140deg, var(--bg) 0%, var(--panel-deep) 100%);
      }
      button, input { font: inherit; }
      code, pre, .mono { font-family: var(--code-font); }

      .dashboard-app-shell {
        min-height: 100vh;
        position: relative;
        isolation: isolate;
      }

      .dashboard-app-shell::before {
        content: "";
        position: fixed;
        inset: 0;
        background-image:
          linear-gradient(rgba(255, 255, 255, 0.018) 1px, transparent 1px),
          linear-gradient(90deg, rgba(255, 255, 255, 0.018) 1px, transparent 1px);
        background-size: 48px 48px;
        background-position: 0 0, 0 0;
        pointer-events: none;
        opacity: 0.35;
        z-index: -1;
      }

      /* Accessibility: Visible focus */
      *:focus-visible {
        outline: 2px solid var(--focus);
        outline-offset: 2px;
      }

      /* High contrast mode support */
      @media (forced-colors: active) {
        :root {
          --line: CanvasText;
          --line-strong: CanvasText;
          --bg-elevated: Canvas;
          --panel: Canvas;
        }
        .card, .header, .status-pill, .button, .stat-band, .analytical-table-container, .status-card, .config-card, .info-card {
          border: 1px solid CanvasText !important;
        }
      }
    </style>
  </head>
  <body>
    <div id="app" class="dashboard-app-shell"></div>
    <script nonce="${nonce}" src="${scriptUri}"></script>
  </body>
</html>`;
}

function createNonce(): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  let value = '';
  for (let index = 0; index < 32; index += 1) {
    value += chars.charAt(Math.floor(Math.random() * chars.length));
  }

  return value;
}
