import { app, ipcMain, type BrowserWindow } from 'electron';
import { CHANNEL, parseViewState } from '../bridge/contract.ts';
import { appInfoCommand } from '../commands/app-info.ts';
import { createRegistry } from '../commands/registry.ts';
import { bringToFront, openWindow, registerPages, servePages } from './window.ts';

let window: BrowserWindow | undefined;
let viewState = parseViewState({ view: 'browse' });

function connectBridge(): void {
  const registry = createRegistry([appInfoCommand({ name: app.name, version: app.getVersion() })]);
  ipcMain.handle(CHANNEL.invoke, (_event, name: unknown, input: unknown) => registry.invoke(String(name), input));
  ipcMain.on(CHANNEL.viewState, (_event, state: unknown) => {
    viewState = parseViewState(state) ?? viewState;
  });
}

async function start(): Promise<void> {
  await app.whenReady();
  servePages();
  connectBridge();
  window = openWindow();
}

registerPages();
if (__TEST_BUILD__ && process.env.MOVIEFINDER_USER_DATA) {
  app.setPath('userData', process.env.MOVIEFINDER_USER_DATA);
}
if (app.requestSingleInstanceLock()) {
  app.on('second-instance', () => window && bringToFront(window));
  // The usual Mac habit is to stay open without a window. MovieFinder ends instead, as with Cmd+Q.
  app.on('window-all-closed', () => app.quit());
  void start();
} else {
  app.quit();
}
