import { app, ipcMain, type BrowserWindow } from 'electron';
import { CHANNEL, parseViewState, type ViewState } from '../bridge/contract.ts';
import { appInfoCommand } from '../commands/app-info.ts';
import { createRegistry, type Registry } from '../commands/registry.ts';
import { bringToFront, openWindow, registerPages, servePages } from './window.ts';

let window: BrowserWindow | undefined;
let viewState: ViewState = { view: 'browse' };

function connectBridge(): Registry {
  const registry = createRegistry([appInfoCommand({ name: app.name, version: app.getVersion() })]);
  ipcMain.handle(CHANNEL.invoke, (_event, name: unknown, input: unknown) => registry.invoke(String(name), input));
  ipcMain.on(CHANNEL.viewState, (_event, state: unknown) => {
    viewState = parseViewState(state) ?? viewState;
  });
  return registry;
}

/** Lets Claude call the app directly. Vite removes this function from release builds. */
async function openTestServer(registry: Registry): Promise<void> {
  const token = process.env.MOVIEFINDER_TEST_TOKEN;
  if (!token) return;
  const { startTestServer } = await import('../test-server/server.ts');
  const { url } = await startTestServer({
    registry,
    token,
    port: Number(process.env.MOVIEFINDER_TEST_PORT ?? 0),
    currentView: () => viewState,
    sendViewAction: (action) => window?.webContents.send(CHANNEL.viewAction, action),
  });
  process.env.MOVIEFINDER_TEST_URL = url;
  console.log(`test-server ${url}`);
}

async function start(): Promise<void> {
  await app.whenReady();
  servePages();
  const registry = connectBridge();
  if (__TEST_BUILD__) await openTestServer(registry);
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
