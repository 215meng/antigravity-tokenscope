import * as vscode from 'vscode';
import { EXTENSION_ID, readConfig } from './config';
import { SessionScanner } from './monitor/sessionScanner';
import { SessionUsageCalculator } from './monitor/sessionUsageCalculator';
import { TokenMonitorService } from './monitor/tokenMonitorService';
import { AntigravitySessionParser } from './parser/antigravitySessionParser';
import { SnapshotStore } from './storage/snapshotStore';
import { TokenStatusBar } from './statusBar/tokenStatusBar';
import { DashboardPanel } from './webview/dashboardPanel';
import { SidebarViewProvider } from './webview/sidebarViewProvider';

export async function activate(context: vscode.ExtensionContext): Promise<void> {
  const outputChannel = vscode.window.createOutputChannel('Antigravity TokenScope');
  const scanner = new SessionScanner();
  const calculator = new SessionUsageCalculator();
  const store = new SnapshotStore(context.globalStorageUri.fsPath);
  const service = new TokenMonitorService(
    () => readConfig(),
    scanner,
    (config) => new AntigravitySessionParser(config.maxFileBytes),
    calculator,
    store,
    outputChannel
  );

  const panel = new DashboardPanel(
    context.extensionUri,
    () => { void service.exportNow({ force: false, refreshAfter: true, forceRefresh: true }); },
    () => { void vscode.commands.executeCommand(`${EXTENSION_ID}.exportNow`); },
    () => { void vscode.commands.executeCommand(`${EXTENSION_ID}.resetCache`); }
  );
  const statusBar = new TokenStatusBar();
  const sidebarProvider = new SidebarViewProvider(
    context.extensionUri,
    () => { void service.exportNow({ force: false, refreshAfter: true, forceRefresh: true }); },
    () => { void vscode.commands.executeCommand(`${EXTENSION_ID}.openDashboard`); }
  );

  let initialized = false;
  context.subscriptions.push(service, panel, statusBar, sidebarProvider, outputChannel);

  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider(
      SidebarViewProvider.viewType,
      sidebarProvider
    )
  );

  context.subscriptions.push(service.onDidChange((state) => {
    panel.update(state);
    sidebarProvider.update(state);
    if (initialized) {
      statusBar.update(state);
    }
  }));

  context.subscriptions.push(vscode.commands.registerCommand(`${EXTENSION_ID}.openDashboard`, async () => {
    panel.show(service.getDashboardState());
    await service.exportNow({ force: false, refreshAfter: true });
    panel.show(service.getDashboardState());
  }));

  context.subscriptions.push(vscode.commands.registerCommand(`${EXTENSION_ID}.refreshNow`, async () => {
    panel.show(service.getDashboardState());
    await service.exportNow({ force: false, refreshAfter: true, forceRefresh: true });
    panel.show(service.getDashboardState());
  }));

  context.subscriptions.push(vscode.commands.registerCommand(`${EXTENSION_ID}.exportNow`, async () => {
    const exportedCount = await service.exportNow({ force: true, refreshAfter: true });
    panel.show(service.getDashboardState());
    void vscode.window.showInformationMessage(`Antigravity TokenScope exported ${exportedCount} session${exportedCount === 1 ? '' : 's'}.`);
  }));

  context.subscriptions.push(vscode.commands.registerCommand(`${EXTENSION_ID}.resetCache`, async () => {
    const confirm = await vscode.window.showWarningMessage(
      'Antigravity TokenScope: This deletes all cached data and reprocesses everything from scratch. Do you want to continue?',
      { modal: true },
      'Reset Cache'
    );
    if (confirm !== 'Reset Cache') {
      return;
    }

    try {
      const clearedCount = await service.resetCache();
      panel.show(service.getDashboardState());
      void vscode.window.showInformationMessage(
        `Reset cache complete: cleared ${clearedCount} session cache${clearedCount === 1 ? '' : 's'} and started reprocessing.`
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      void vscode.window.showErrorMessage(`Reset cache failed: ${message}`);
    }
  }));

  context.subscriptions.push(vscode.workspace.onDidChangeConfiguration((event) => {
    if (event.affectsConfiguration(EXTENSION_ID)) {
      service.restart();
    }
  }));

  try {
    await service.initialize();
    initialized = true;
    statusBar.update(service.getDashboardState());
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to initialize token monitor.';
    outputChannel.appendLine(`[${new Date().toISOString()}] Activation initialize failed: ${message}`);
    statusBar.showError(`Antigravity TokenScope failed to initialize: ${message}`);
    void vscode.window.showErrorMessage(`Antigravity TokenScope failed to initialize: ${message}`);
  }
}

export function deactivate(): void {
}
