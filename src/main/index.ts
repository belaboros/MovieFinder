import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { app, ipcMain, type BrowserWindow } from 'electron';
import { CHANNEL, parseViewState, type ViewState } from '../bridge/contract.ts';
import { appInfoCommand } from '../commands/app-info.ts';
import { createRegistry, type Registry } from '../commands/registry.ts';
import { setMenu } from './menu.ts';
import { runSmokeTest, SMOKE_OPTION } from './smoke.ts';
import { bringToFront, openWindow, registerPages, servePages } from './window.ts';

let window: BrowserWindow | undefined;
let viewState: ViewState = { view: 'browse' };
let screenIsDrawn = () => {};
const firstScreen = new Promise<void>((done) => (screenIsDrawn = done));
const isSmokeTest = process.argv.includes(SMOKE_OPTION);

function connectBridge(): Registry {
  const registry = createRegistry([appInfoCommand({ name: app.name, version: app.getVersion() })]);
  ipcMain.handle(CHANNEL.invoke, (_event, name: unknown, input: unknown) =>
    typeof name === 'string' ? registry.invoke(name, input) : { ok: false, error: 'The command name must be text' },
  );
  ipcMain.on(CHANNEL.viewState, (_event, state: unknown) => {
    viewState = parseViewState(state) ?? viewState;
    screenIsDrawn();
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
  setMenu();
  const registry = connectBridge();
  if (__TEST_BUILD__) await openTestServer(registry);
  window = openWindow();
  if (isSmokeTest) {
    void runSmokeTest({ firstScreen, version: app.getVersion(), print: console.log, exit: (code) => app.exit(code) });
  }
}

registerPages();
// The start check must not touch the user's data or meet a running copy.
if (isSmokeTest) app.setPath('userData', mkdtempSync(join(tmpdir(), 'moviefinder-smoke-')));
if (__TEST_BUILD__ && process.env.MOVIEFINDER_USER_DATA) {
  app.setPath('userData', process.env.MOVIEFINDER_USER_DATA);
}
if (app.requestSingleInstanceLock()) {
  app.on('second-instance', () => window && bringToFront(window));
  // A click on the Dock icon, or opening the running app again from Finder or Spotlight.
  app.on('activate', () => window && bringToFront(window));
  // The usual Mac habit is to stay open without a window. MovieFinder ends instead, as with Cmd+Q.
  app.on('window-all-closed', () => app.quit());
  void start();
} else {
  app.quit();
}
