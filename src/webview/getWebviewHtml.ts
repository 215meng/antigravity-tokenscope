import * as vscode from 'vscode';
import { EMBEDDED_FONTS_CSS } from './styles/embeddedFonts.generated';
import { buildSharedThemeCss } from './styles/designTokens.mjs';

export function getWebviewHtml(webview: vscode.Webview, extensionUri: vscode.Uri): string {
  const scriptUri = webview.asWebviewUri(vscode.Uri.joinPath(extensionUri, 'dist', 'webview', 'main.js'));
  const nonce = createNonce();
  const sharedCss = buildSharedThemeCss({
    host: 'vscode',
    view: 'dashboard',
    embeddedFontsCss: EMBEDDED_FONTS_CSS
  });

  return `<!DOCTYPE html>
<html lang="zh-CN">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta
      http-equiv="Content-Security-Policy"
      content="default-src 'none'; img-src ${webview.cspSource} data:; font-src data: ${webview.cspSource}; style-src 'unsafe-inline' ${webview.cspSource}; script-src 'nonce-${nonce}';"
    />
    <title>Antigravity TokenScope</title>
    <style>${sharedCss}</style>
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
