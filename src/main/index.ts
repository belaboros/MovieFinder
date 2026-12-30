import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { app, ipcMain, powerMonitor, shell, type BrowserWindow } from 'electron';
import { CHANNEL, type LeavingAnswer, type ViewState } from '../bridge/contract.ts';
import { parseViewState } from '../bridge/view-state.ts';
import { FIRST_ORDER, NO_FILTERS } from '../domain/browse.ts';
import { appInfoCommand } from '../commands/app-info.ts';
import { createRegistry, type Registry } from '../commands/registry.ts';
import type { Backup } from '../domain/cloud.ts';
import type { Posters } from '../posters/posters.ts';
import { connect, type Addresses } from './connect.ts';
import { createLeaving, type Leaving } from './leaving.ts';
import { setMenu } from './menu.ts';
import { runSmokeTest, SMOKE_OPTION } from './smoke.ts';
import { bringToFront, openWindow, registerPages, servePages } from './window.ts';

let window: BrowserWindow | undefined;
let viewState: ViewState = { view: 'browse', filters: NO_FILTERS, order: FIRST_ORDER, open: null, shown: 0 };
let screenIsDrawn = () => {};
const firstScreen = new Promise<void>((done) => (screenIsDrawn = done));
const isSmokeTest = process.argv.includes(SMOKE_OPTION);

const NOWHERE = 'http://127.0.0.1:9';
const googleAt = (origin: string) => ({ signIn: `${origin}/sign-in`, accounts: origin, api: origin });

/** Tests and the start check must never reach the real services or the user's Keychain. */
function addresses(): Addresses {
  const safe = { catalogueUrl: NOWHERE, scoresUrl: NOWHERE, securityTool: '/nowhere/security', posterOrigin: NOWHERE, google: googleAt(NOWHERE) };
  if (__TEST_BUILD__) {
    return {
      catalogueUrl: process.env.MOVIEFINDER_CATALOGUE_URL ?? safe.catalogueUrl,
      scoresUrl: process.env.MOVIEFINDER_SCORES_URL ?? safe.scoresUrl,
      securityTool: process.env.MOVIEFINDER_SECURITY_TOOL ?? safe.securityTool,
      posterOrigin: process.env.MOVIEFINDER_POSTER_ORIGIN ?? safe.posterOrigin,
      google: googleAt(process.env.MOVIEFINDER_GOOGLE_URL ?? NOWHERE),
      renewMarkerEvery: Number(process.env.MOVIEFINDER_RENEW_MARKER_EVERY) || undefined,
    };
  }
  return isSmokeTest ? safe : {};
}

const HOUR = 60 * 60 * 1000;

function send(channel: string, message: unknown): void {
  if (window && !window.isDestroyed()) window.webContents.send(channel, message);
}

/** Asks the app to stay until everything is in Google Drive. */
function guardExit(backup: Backup): void {
  const leaving: Leaving = createLeaving({
    needsUpload() {
      const { connection, usedBy, waiting } = backup.status();
      return connection !== 'none' && usedBy === null && (waiting.myData || waiting.movieData);
    },
    upload: () => backup.synchronize(),
    error: () => backup.status().error,
    tell: (state) => send(CHANNEL.leaving, state),
    async sayGoodbye() {
      window?.hide();
      await backup.leave();
    },
    quit: () => app.quit(),
  });
  ipcMain.on(CHANNEL.leavingAnswer, (_event, answer: LeavingAnswer) => leaving.answer(answer));
  app.on('before-quit', (event) => {
    if (!leaving.request()) event.preventDefault();
  });
  // Without this, closing the window would leave nothing to ask with.
  app.on('browser-window-created', (_event, created) =>
    created.on('close', (event) => {
      if (!leaving.request()) event.preventDefault();
    }),
  );
  powerMonitor.on('shutdown', () => leaving.force());
}

function connectBridge(): { registry: Registry; posters: Posters } {
  const { commands, sync, backup, posters, close } = connect({
    folder: app.getPath('userData'),
    addresses: addresses(),
    onStatus: (status) => send(CHANNEL.syncStatus, status),
    onCloudStatus: (status) => send(CHANNEL.cloudStatus, status),
    openInBrowser: (address) => shell.openExternal(address),
  });
  sync.tidyUp();
  sync.resume();
  setInterval(() => {
    sync.tidyUp();
    sync.resume();
  }, HOUR);
  if (!isSmokeTest) guardExit(backup);
  void backup.start();
  const registry = createRegistry([appInfoCommand({ name: app.name, version: app.getVersion() }), ...commands]);
  ipcMain.handle(CHANNEL.invoke, (_event, name: unknown, input: unknown) =>
    typeof name === 'string' ? registry.invoke(name, input) : { ok: false, error: 'The command name must be text' },
  );
  ipcMain.on(CHANNEL.viewState, (_event, state: unknown) => {
    viewState = parseViewState(state) ?? viewState;
    screenIsDrawn();
  });
  // A job that still runs would write to the closed file, so it is told to stop. It continues at the next start.
  app.on('will-quit', () => {
    void sync.stop();
    close();
  });
  return { registry, posters };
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
  setMenu();
  const { registry, posters } = connectBridge();
  servePages(posters);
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
