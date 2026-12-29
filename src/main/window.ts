import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { BrowserWindow, protocol } from 'electron';
import type { Posters } from '../posters/posters.ts';

const SCHEME = 'app';
const HOME = `${SCHEME}://moviefinder/`;
const PAGES = join(import.meta.dirname, '../renderer');
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};
const POLICY = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "font-src 'self'",
  "img-src 'self'",
  "connect-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');

/** Must run before the app is ready. */
export function registerPages(): void {
  protocol.registerSchemesAsPrivileged([{ scheme: SCHEME, privileges: { standard: true, secure: true } }]);
}

/** Finds a packaged file for an address, or nothing when the address points outside the pages. */
export function pageFile(url: string, root = PAGES): string | undefined {
  const { host, pathname } = new URL(url);
  const file = normalize(join(root, pathname === '/' ? 'index.html' : decodeURIComponent(pathname)));
  return host === 'moviefinder' && file.startsWith(root + sep) ? file : undefined;
}

/** The title in an address such as app://moviefinder/posters/123. */
export function posterTitle(url: string): string | undefined {
  const { host, pathname } = new URL(url);
  const [, id] = /^\/posters\/([^/]+)$/.exec(pathname) ?? [];
  return host === 'moviefinder' && id ? decodeURIComponent(id) : undefined;
}

async function servePoster(titleId: string, posters: Pick<Posters, 'get'>, signal: AbortSignal): Promise<Response> {
  const poster = await posters.get(titleId, signal);
  if (!poster) throw new Error('There is no poster');
  return new Response(poster.data, { headers: { 'content-type': poster.type, 'x-content-type-options': 'nosniff' } });
}

/** Serves the packaged pages and the posters. Everything else is "not found". */
export function servePages(posters: Pick<Posters, 'get'>): void {
  protocol.handle(SCHEME, async (request) => {
    try {
      const titleId = posterTitle(request.url);
      if (titleId) return await servePoster(titleId, posters, request.signal);
      const file = pageFile(request.url);
      if (!file) throw new Error('Outside the packaged pages');
      const type = TYPES[extname(file)] ?? 'application/octet-stream';
      return new Response(await readFile(file), {
        headers: { 'content-type': type, 'content-security-policy': POLICY, 'x-content-type-options': 'nosniff' },
      });
    } catch {
      return new Response('Not found', { status: 404 });
    }
  });
}

export function openWindow(): BrowserWindow {
  const window = new BrowserWindow({
    width: 1360,
    height: 900,
    minWidth: 640,
    minHeight: 480,
    title: 'MovieFinder',
    backgroundColor: '#181818',
    webPreferences: {
      preload: join(import.meta.dirname, '../preload/preload.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  });
  window.webContents.on('will-navigate', (event) => event.preventDefault());
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.session.setPermissionRequestHandler((_contents, _permission, answer) => answer(false));
  // On Linux, where tests run, the spell checker would download dictionaries from Google.
  window.webContents.session.setSpellCheckerEnabled(false);
  void window.loadURL(HOME);
  return window;
}

export function bringToFront(window: BrowserWindow): void {
  if (window.isMinimized()) window.restore();
  window.show();
  window.focus();
}
