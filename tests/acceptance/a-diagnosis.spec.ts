/* eslint-disable */
// @ts-nocheck
// Temporary: finds out why the End key does not reach the end on a Mac at GitHub.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { openStore } from '../../src/store/database.ts';
import { KEYS, startStandIn, type StandIn } from '../stand-in/server.ts';
import { fillStore, launchApp, newUserData, standInEnv, type Launched } from './launch.ts';

const DAY = 24 * 60 * 60 * 1000;
let service: StandIn;
let running: Launched;
let userData: string;
const NAMES = { catalogue: 'MovieFinder-StreamingAvailability', scores: 'MovieFinder-MDBList' };

test.beforeEach(async () => {
  service = await startStandIn();
  userData = newUserData();
});
test.afterEach(async () => {
  await running.app.close();
  await service.close();
});

function putKeys(keys: Partial<typeof KEYS>): void {
  const items = Object.entries(keys).map(([id, key]) => ({ service: NAMES[id as keyof typeof NAMES], account: 'bela', key }));
  writeFileSync(join(userData, 'keychain.json'), JSON.stringify({ items, calls: [] }));
}
async function launch(): Promise<Page> {
  running = await launchApp({ userData, env: standInEnv(service, userData) });
  return running.window;
}
async function type(window: Page, name: string, key: string) {
  const row = window.getByRole('region', { name });
  await row.getByLabel(`${name} key`).fill(key);
  await row.getByRole('button', { name: 'Connect' }).click();
  return row;
}
const startDownload = (page: Page) =>
  page.evaluate(() => window.movieFinder.invoke('start_download', { country: 'nl' }));
const pages = () => service.requests.filter((r) => r.path.startsWith('/shows'));
const holdStore = () => service.hold('/shows/search/filters', (r) => r.query.catalogs === 'apple.rent,apple.buy');
const card = (window: Page, name: string) => window.getByRole('article', { name });
const next = (window: Page) => window.getByRole('button', { name: 'Continue' }).click();
const total = (window: Page) => window.getByRole('status', { name: 'Number of titles' });
/** The keyboard focus must be able to reach everything, and nothing may be cut off. */
const cutOff = (window: Page) =>
  window.evaluate(() => {
    const parts = [...document.querySelectorAll('.main, .side, .service, .browse, .grid')];
    return parts.filter((p) => p.scrollWidth > p.clientWidth || p.getBoundingClientRect().right > innerWidth).map((p) => p.className);
  });

for (const n of [1, 2, 3, 4, 5, 6, 7, 8]) test(`diagnosis ${n}`, async () => {
  putKeys(KEYS);
  fillStore(userData, 500);
  const window = await launch();
  await window.evaluate(() => { const L: unknown[] = ((globalThis as any).L = []); const m = document.querySelector('main')!; const t0 = performance.now(); const at = () => Math.round(performance.now() - t0);
    const d = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollTop')!;
    Object.defineProperty(m, 'scrollTop', { get() { return d.get!.call(this); }, set(v) { L.push(['set', at(), d.get!.call(this), v]); d.set!.call(this, v); } });
    for (const n of ['keydown', 'focusin', 'focusout', 'scrollend']) document.addEventListener(n, (e) => L.push([n, at(), (e.target as Element).id || (e.target as Element).nodeName, Math.round(d.get!.call(m)), (e as KeyboardEvent).key, e.defaultPrevented]), true);
    let y = -1, h = -1, top = -1; const tick = () => { const g = document.querySelector('.grid'); const now = [Math.round(d.get.call(m)), m.scrollHeight, g?.offsetTop]; if (now[0] !== y || now[1] !== h || now[2] !== top) { if (L.length < 150) L.push(['at', at(), ...now]); [y, h, top] = now; } requestAnimationFrame(tick); }; tick();
    window.addEventListener('blur', () => L.push(['windowblur', at()])); window.addEventListener('focus', () => L.push(['windowfocus', at()])); });
  for (const id of ['901', '902']) {
    service.change('new', { id, name: `Added ${id}`, kind: 'movie', year: 2026, options: ['rent'], tmdbId: Number(id) });
  }
  const release = service.hold('/changes');
  await window.getByRole('button', { name: 'Refresh movie data' }).click();
  await expect(window.getByText('You can keep browsing.')).toBeVisible();
  await window.getByLabel('Sort by').selectOption('Title');
  await card(window, 'Saved title 00001').getByRole('button', { name: /Show details/ }).press('End');
  await window.waitForTimeout(2500);
  const r = await window.evaluate(() => { const m = document.querySelector('main')!; return [innerWidth, innerHeight, m.scrollTop, m.scrollHeight - m.clientHeight, document.hasFocus(), document.activeElement?.id || document.activeElement?.tagName, JSON.stringify((globalThis as any).L)]; });
  console.log('DIAG', ...r);
  release();
});
