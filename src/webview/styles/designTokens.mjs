/**
 * Single source of truth for Antigravity TokenScope B++ Design Tokens
 * (Ethereal Frosted Telemetry — Ultra-Pale Light & Cool Mist-Slate Dark).
 *
 * Shared by VS Code Webviews (getWebviewHtml / getSidebarHtml) and MCP App
 * HTML bundles (scripts/build-plugin.mjs).
 */

/**
 * @param {{ host: 'vscode' | 'mcp'; view: 'dashboard' | 'sidebar'; embeddedFontsCss: string }} options
 * @returns {string}
 */
export function buildSharedThemeCss({ host, view, embeddedFontsCss }) {
  const isVsCode = host === 'vscode';
  const isSidebar = view === 'sidebar';

  const darkBg = isVsCode
    ? isSidebar
      ? 'var(--vscode-sideBar-background, var(--vscode-editor-background, #0d131f))'
      : 'var(--vscode-editor-background, #0d131f)'
    : 'var(--color-background-primary, #0d131f)';

  const lightBg = isVsCode
    ? isSidebar
      ? 'var(--vscode-sideBar-background, var(--vscode-editor-background, #f2f6fb))'
      : 'var(--vscode-editor-background, #f2f6fb)'
    : 'var(--color-background-primary, #f2f6fb)';

  const darkBgElevated = isVsCode
    ? 'var(--vscode-editorWidget-background, rgba(22, 32, 48, 0.72))'
    : 'var(--color-background-secondary, rgba(22, 32, 48, 0.72))';

  const lightBgElevated = isVsCode
    ? 'var(--vscode-editorWidget-background, rgba(255, 255, 255, 0.76))'
    : 'var(--color-background-secondary, rgba(255, 255, 255, 0.76))';

  const darkPanel = isVsCode
    ? isSidebar
      ? 'var(--vscode-sideBar-background, rgba(18, 27, 42, 0.62))'
      : 'var(--vscode-panel-background, rgba(18, 27, 42, 0.62))'
    : 'var(--color-background-tertiary, rgba(18, 27, 42, 0.62))';

  const lightPanel = isVsCode
    ? isSidebar
      ? 'var(--vscode-sideBar-background, rgba(255, 255, 255, 0.68))'
      : 'var(--vscode-panel-background, rgba(255, 255, 255, 0.68))'
    : 'var(--color-background-tertiary, rgba(255, 255, 255, 0.68))';

  const radius = isSidebar ? '12px' : '14px';
  const radiusSm = isSidebar ? '7px' : '8px';
  const bodyFontSize = isSidebar ? '12px' : '13px';

  return `
      ${embeddedFontsCss}

      :root {
        color-scheme: dark light;

        /* Core canvas & frosted surfaces (Dark: Cool Mist-Slate Frost) */
        --bg: ${darkBg};
        --bg-canvas-start: #0d131f;
        --bg-canvas-end: #131c2b;
        --bg-elevated: ${darkBgElevated};
        --panel: ${darkPanel};
        --surface-base: var(--bg);
        --surface-glass: rgba(24, 34, 52, 0.56);
        --surface-glass-strong: rgba(20, 29, 45, 0.76);
        --surface-elevated: rgba(30, 42, 62, 0.66);
        --popover-bg: rgba(17, 25, 39, 0.9);
        --panel-deep: rgba(12, 18, 29, 0.78);
        --glass-blur: blur(22px) saturate(140%);
        --glass-inner-rim: inset 0 1px 0 rgba(214, 232, 255, 0.12), inset 0 -1px 0 rgba(255, 255, 255, 0.02);

        /* Borders & precision instrumentation */
        --line: rgba(203, 224, 255, 0.14);
        --line-hover: rgba(165, 216, 255, 0.34);
        --line-strong: rgba(186, 220, 255, 0.24);
        --surface-line: rgba(203, 224, 255, 0.09);
        --surface-subtle: rgba(203, 224, 255, 0.045);
        --edge-highlight: linear-gradient(90deg, transparent, rgba(203, 232, 255, 0.44), transparent);
        --corner-tick: rgba(186, 224, 255, 0.44);
        --ruler-tick: rgba(186, 210, 240, 0.2);
        --dot-grid-color: rgba(186, 214, 245, 0.11);

        /* Typography inks (Cool Frost) */
        --text: #e2e8f0;
        --text-strong: #f1f5f9;
        --muted: #94a3b8;
        --muted-soft: #64748b;

        /* Pale desaturated telemetry accents */
        --accent: #7dd3fc;
        --accent-strong: #bae6fd;
        --accent-text: #7dd3fc;
        --accent-emerald: #a7f3d0;
        --accent-cache: #a5f3fc;
        --emerald-text: #6ee7b7;
        --cache-text: #67e8f9;
        --accent-indigo: #c7d2fe;
        --warm: #fde68a;
        --danger: #fca5a5;
        --focus: #7dd3fc;

        /* Tracks & controls */
        --track-bg: rgba(203, 224, 255, 0.08);
        --bar-neutral: rgba(203, 224, 255, 0.3);
        --pill-active-bg: rgba(125, 211, 252, 0.16);
        --pill-active-border: rgba(125, 211, 252, 0.36);

        /* Ambient aurora clouds */
        --aurora-1: rgba(125, 211, 252, 0.09);
        --aurora-2: rgba(165, 180, 252, 0.08);
        --aurora-3: rgba(165, 243, 252, 0.05);

        /* Shadows & motion */
        --shadow: 0 20px 52px rgba(3, 8, 18, 0.42);
        --shadow-elevated: 0 8px 28px rgba(4, 10, 22, 0.32), var(--glass-inner-rim);
        --ease-spring: cubic-bezier(0.22, 1, 0.36, 1);

        /* 11-level pale ice-blue/lavender heatmap */
        --hm-0: rgba(203, 224, 255, 0.045);
        --hm-border-0: rgba(203, 224, 255, 0.09);
        --hm-1: #162336;
        --hm-2: #1a2d47;
        --hm-3: #203959;
        --hm-4: #27486e;
        --hm-5: #315984;
        --hm-6: #3e6c9c;
        --hm-7: #5184b4;
        --hm-8: #6aa0cc;
        --hm-9: #8abde2;
        --hm-10: #b2d9f5;

        /* Embedded offline typography */
        --code-font: "JetBrains Mono Variable", "Cascadia Mono", Consolas, "Liberation Mono", monospace;
        --font-display: "Inter Variable", "PingFang SC", "HarmonyOS Sans SC", "Microsoft YaHei UI", system-ui, -apple-system, sans-serif;
        --font-body: "Inter Variable", "PingFang SC", "HarmonyOS Sans SC", "Microsoft YaHei UI", system-ui, -apple-system, sans-serif;

        /* Radii & spacing */
        --radius: ${radius};
        --radius-sm: ${radiusSm};
        --spacing-xs: 4px;
        --spacing-sm: ${isSidebar ? '6px' : '8px'};
        --spacing-md: ${isSidebar ? '12px' : '16px'};
        --spacing-lg: ${isSidebar ? '16px' : '22px'};
        --spacing-xl: ${isSidebar ? '20px' : '28px'};
        --spacing-2xl: 44px;

        /* Legacy compatibility aliases */
        --hero-bg: var(--surface-glass);
        --canvas-bg: transparent;
        --rail-bg: var(--surface-glass);
        --deck-bg: var(--surface-glass);
      }

      :root[data-theme="light"],
      body.vscode-light {
        color-scheme: light;

        /* Core canvas & frosted surfaces (Light: Ethereal Frosted Silver-White) */
        --bg: ${lightBg};
        --bg-canvas-start: #f1f5fa;
        --bg-canvas-end: #fafcfe;
        --bg-elevated: ${lightBgElevated};
        --panel: ${lightPanel};
        --surface-base: var(--bg);
        --surface-glass: rgba(255, 255, 255, 0.62);
        --surface-glass-strong: rgba(255, 255, 255, 0.8);
        --surface-elevated: rgba(255, 255, 255, 0.86);
        --popover-bg: rgba(255, 255, 255, 0.92);
        --panel-deep: #e8eef6;
        --glass-blur: blur(22px) saturate(145%);
        --glass-inner-rim: inset 0 1px 0 rgba(255, 255, 255, 0.94), inset 0 -1px 0 rgba(148, 163, 184, 0.08);

        /* Borders & precision instrumentation */
        --line: rgba(148, 163, 184, 0.24);
        --line-hover: rgba(56, 189, 248, 0.48);
        --line-strong: rgba(100, 116, 139, 0.28);
        --surface-line: rgba(148, 163, 184, 0.16);
        --surface-subtle: rgba(241, 245, 249, 0.56);
        --edge-highlight: linear-gradient(90deg, transparent, rgba(255, 255, 255, 0.98), transparent);
        --corner-tick: rgba(100, 130, 168, 0.44);
        --ruler-tick: rgba(100, 116, 139, 0.22);
        --dot-grid-color: rgba(100, 128, 164, 0.16);

        /* Typography inks (Crisp Slate) */
        --text: #1e293b;
        --text-strong: #0f172a;
        --muted: #64748b;
        --muted-soft: #94a3b8;

        /* Ultra-pale desaturated pastel telemetry accents */
        --accent: #38bdf8;
        --accent-strong: #0284c7;
        --accent-text: #0369a1;
        --accent-emerald: #34d399;
        --accent-cache: #22d3ee;
        --emerald-text: #047857;
        --cache-text: #0e7490;
        --accent-indigo: #818cf8;
        --warm: #d97706;
        --danger: #e11d48;
        --focus: #38bdf8;

        /* Tracks & controls */
        --track-bg: rgba(148, 163, 184, 0.15);
        --bar-neutral: rgba(100, 116, 139, 0.3);
        --pill-active-bg: rgba(255, 255, 255, 0.9);
        --pill-active-border: rgba(148, 163, 184, 0.34);

        /* Soft diffused ambient clouds for visible frosted blur */
        --aurora-1: rgba(186, 230, 253, 0.52);
        --aurora-2: rgba(224, 231, 255, 0.48);
        --aurora-3: rgba(204, 251, 241, 0.3);

        /* Shadows */
        --shadow: 0 18px 46px rgba(100, 116, 139, 0.12);
        --shadow-elevated: 0 6px 24px rgba(100, 116, 139, 0.08), var(--glass-inner-rim);

        /* 11-level ultra-pale ice-blue/lavender heatmap */
        --hm-0: rgba(148, 163, 184, 0.09);
        --hm-border-0: rgba(148, 163, 184, 0.16);
        --hm-1: #e6f4fe;
        --hm-2: #d3ebfc;
        --hm-3: #bae0fa;
        --hm-4: #a2d4f7;
        --hm-5: #8fc7f3;
        --hm-6: #82b8ef;
        --hm-7: #7aaae9;
        --hm-8: #789de3;
        --hm-9: #7c91dc;
        --hm-10: #6c7dd0;
      }

      * { box-sizing: border-box; }
      html, body {
        margin: 0;
        padding: 0;
        background: var(--bg-canvas-start);
        color: var(--text);
        font-family: var(--font-body);
        -webkit-font-smoothing: antialiased;
        -moz-osx-font-smoothing: grayscale;
        text-rendering: optimizeLegibility;
      }
      body {
        font: ${bodyFontSize}/1.5 var(--font-body);
        min-height: 100vh;
        background:
          radial-gradient(ellipse 68% 48% at 10% 4%, var(--aurora-1), transparent 62%),
          radial-gradient(ellipse 58% 44% at 92% 8%, var(--aurora-2), transparent 60%),
          radial-gradient(ellipse 52% 46% at 54% 96%, var(--aurora-3), transparent 64%),
          linear-gradient(155deg, var(--bg-canvas-start) 0%, var(--bg-canvas-end) 100%);
        background-attachment: fixed;
      }
      button, input, select { font: inherit; color: inherit; }
      code, pre, .mono { font-family: var(--code-font); }

      /* Precision micro dot-matrix layer */
      .dashboard-app-shell,
      .sidebar-shell-root {
        min-height: 100vh;
        position: relative;
        isolation: isolate;
      }
      .dashboard-app-shell::before,
      .sidebar-shell-root::before {
        content: "";
        position: fixed;
        inset: 0;
        background-image:
          radial-gradient(var(--dot-grid-color) 0.9px, transparent 0.9px);
        background-size: 22px 22px;
        background-position: 0 0;
        pointer-events: none;
        opacity: 0.72;
        z-index: -1;
      }

      /* Reusable frosted matte card utility */
      .frosted-card {
        background: var(--surface-glass);
        backdrop-filter: var(--glass-blur);
        -webkit-backdrop-filter: var(--glass-blur);
        border: 1px solid var(--line);
        border-radius: var(--radius);
        box-shadow: var(--shadow-elevated);
        position: relative;
      }

      /* Precision 1px L-shaped corner brackets */
      .tech-corners {
        background-image:
          linear-gradient(var(--corner-tick), var(--corner-tick)),
          linear-gradient(var(--corner-tick), var(--corner-tick)),
          linear-gradient(var(--corner-tick), var(--corner-tick)),
          linear-gradient(var(--corner-tick), var(--corner-tick)),
          linear-gradient(var(--corner-tick), var(--corner-tick)),
          linear-gradient(var(--corner-tick), var(--corner-tick)),
          linear-gradient(var(--corner-tick), var(--corner-tick)),
          linear-gradient(var(--corner-tick), var(--corner-tick));
        background-size: 9px 1px, 1px 9px, 9px 1px, 1px 9px, 9px 1px, 1px 9px, 9px 1px, 1px 9px;
        background-position:
          8px 8px, 8px 8px,
          calc(100% - 8px) 8px, calc(100% - 8px) 8px,
          8px calc(100% - 8px), 8px calc(100% - 8px),
          calc(100% - 8px) calc(100% - 8px), calc(100% - 8px) calc(100% - 8px);
        background-repeat: no-repeat;
      }

      /* Precision micro-ruler tick strip */
      .micro-ruler {
        height: 6px;
        width: 100%;
        background-image:
          repeating-linear-gradient(90deg, var(--ruler-tick) 0 1px, transparent 1px 6px),
          repeating-linear-gradient(90deg, var(--corner-tick) 0 1px, transparent 1px 30px);
        background-size: 100% 3px, 100% 6px;
        background-position: left bottom, left bottom;
        background-repeat: no-repeat;
        opacity: 0.7;
        pointer-events: none;
      }

      /* Accessibility: Visible focus */
      *:focus-visible {
        outline: 2px solid var(--focus);
        outline-offset: 2px;
      }

      @media (prefers-reduced-motion: reduce) {
        *, *::before, *::after {
          animation-duration: 0.01ms !important;
          animation-iteration-count: 1 !important;
          transition-duration: 0.01ms !important;
        }
      }

      /* High contrast mode support */
      @media (forced-colors: active) {
        :root {
          --line: CanvasText;
          --line-strong: CanvasText;
          --bg-elevated: Canvas;
          --panel: Canvas;
          --surface-glass: Canvas;
        }
        .frosted-card, .analytical-card, .focal-card, .kpi-card {
          border: 1px solid CanvasText !important;
        }
      }
  `;
}
