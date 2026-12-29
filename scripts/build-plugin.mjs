import esbuild from 'esbuild';
import esbuildSvelte from 'esbuild-svelte';
import * as fs from 'fs/promises';
import * as path from 'path';
import { fileURLToPath } from 'url';
import { EMBEDDED_FONTS_CSS } from '../src/webview/styles/embeddedFonts.generated.mjs';
import { buildSharedThemeCss } from '../src/webview/styles/designTokens.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const templateDir = path.join(rootDir, 'plugin-template');
const outDir = path.join(rootDir, 'dist', 'antigravity-plugin');
const binDir = path.join(outDir, 'bin');

const MAX_HTML_BYTES = 10 * 1024 * 1024;

function escapeInlineScript(code) {
  return code.replace(/<\/script>/gi, '<\\/script>');
}

function wrapDashboardHtml(bundleJs) {
  const sharedCss = buildSharedThemeCss({
    host: 'mcp',
    view: 'dashboard',
    embeddedFontsCss: EMBEDDED_FONTS_CSS
  });
  return `<!DOCTYPE html>
<html lang="zh-CN">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Antigravity TokenScope</title>
    <style>${sharedCss}</style>
  </head>
  <body>
    <div id="app" class="dashboard-app-shell"></div>
    <script>${escapeInlineScript(bundleJs)}</script>
  </body>
</html>`;
}

function wrapSidebarHtml(bundleJs) {
  const sharedCss = buildSharedThemeCss({
    host: 'mcp',
    view: 'sidebar',
    embeddedFontsCss: EMBEDDED_FONTS_CSS
  });
  return `<!DOCTYPE html>
<html lang="zh-CN">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>TokenScope</title>
    <style>${sharedCss}</style>
  </head>
  <body>
    <div id="sidebar-app" class="sidebar-shell-root"></div>
    <script>${escapeInlineScript(bundleJs)}</script>
  </body>
</html>`;
}

async function bundleBrowserEntry(entryRelativePath) {
  const result = await esbuild.build({
    entryPoints: [path.join(rootDir, entryRelativePath)],
    bundle: true,
    write: false,
    minify: true,
    format: 'iife',
    platform: 'browser',
    target: ['es2020'],
    plugins: [
      esbuildSvelte({
        compilerOptions: { css: 'injected' }
      })
    ]
  });

  const output = result.outputFiles?.[0]?.text;
  if (!output) {
    throw new Error(`No output produced for ${entryRelativePath}`);
  }
  return output;
}

async function copyDirRecursive(src, dest) {
  await fs.mkdir(dest, { recursive: true });
  const entries = await fs.readdir(src, { withFileTypes: true });
  for (const entry of entries) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      await copyDirRecursive(srcPath, destPath);
    } else {
      await fs.copyFile(srcPath, destPath);
    }
  }
}

async function run() {
  await fs.rm(outDir, { recursive: true, force: true });
  await fs.mkdir(binDir, { recursive: true });

  const isDev = process.argv.includes('--dev');
  await esbuild.build({
    entryPoints: [path.join(rootDir, 'src', 'mcp', 'server.ts')],
    outfile: path.join(binDir, 'mcp-server.cjs'),
    bundle: true,
    minify: true,
    platform: 'node',
    target: ['node22'],
    format: 'cjs',
    sourcemap: isDev,
    external: ['node:sqlite']
  });

  const [dashboardJs, sidebarJs] = await Promise.all([
    bundleBrowserEntry('src/webview/mcp/dashboardMain.ts'),
    bundleBrowserEntry('src/webview/mcp/sidebarMain.ts')
  ]);

  const dashboardHtml = wrapDashboardHtml(dashboardJs);
  const sidebarHtml = wrapSidebarHtml(sidebarJs);

  const dashboardPath = path.join(binDir, 'dashboard.html');
  const sidebarPath = path.join(binDir, 'sidebar.html');

  await Promise.all([
    fs.writeFile(dashboardPath, dashboardHtml, 'utf8'),
    fs.writeFile(sidebarPath, sidebarHtml, 'utf8')
  ]);

  await copyDirRecursive(templateDir, outDir);

  for (const [label, filePath] of [
    ['mcp-server.cjs', path.join(binDir, 'mcp-server.cjs')],
    ['dashboard.html', dashboardPath],
    ['sidebar.html', sidebarPath]
  ]) {
    const stat = await fs.stat(filePath);
    if (label.endsWith('.html') && stat.size >= MAX_HTML_BYTES) {
      throw new Error(`${label} exceeds 10 MiB limit (${stat.size} bytes)`);
    }
    console.log(`[build-plugin] ${label}: ${(stat.size / 1024).toFixed(1)} KiB`);
  }

  console.log(`[build-plugin] Plugin bundle ready at: ${outDir}`);
}

run().catch((error) => {
  console.error('[build-plugin] Failed:', error);
  process.exit(1);
});
