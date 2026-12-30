import type { LeavingState } from '../bridge/contract.ts';
import { createLeaving, type Leaving } from './leaving.ts';

let waits: boolean;
let uploads: { done(): void; fail(): void }[];
let told: (LeavingState | null)[];
const quit = vi.fn();
let leaving: Leaving;
let goodbye: Promise<void>;

beforeEach(() => {
  vi.useFakeTimers();
  quit.mockClear();
  waits = true;
  uploads = [];
  told = [];
  goodbye = Promise.resolve();
  leaving = createLeaving({
    needsUpload: () => waits,
    upload: () =>
      new Promise((resolve) => {
        uploads.push({ done: () => ((waits = false), resolve()), fail: () => resolve() });
      }),
    error: () => 'Google Drive has no space left',
    tell(state) {
      told.push(state);
      if (state) leaving.answer('seen');
    },
    sayGoodbye: () => goodbye,
    quit,
  });
});
afterEach(() => void vi.useRealTimers());
const pass = (ms = 0) => vi.advanceTimersByTimeAsync(ms);
const steps = () => told.map((state) => state?.step ?? null);

test('UJ-2: ends after the upload', async () => {
  expect(leaving.request()).toBe(false);
  await pass(1000);
  expect(quit).not.toHaveBeenCalled();
  uploads[0]!.done();
  await pass();
  expect(quit).toHaveBeenCalledOnce();
  expect(steps()).toEqual(['uploading']);
  expect(leaving.request()).toBe(true);
});

test('ends at once when there is nothing to upload', async () => {
  waits = false;
  leaving.request();
  await pass();
  expect(quit).toHaveBeenCalledOnce();
  expect(told).toEqual([]);
});

test('a slow upload can be left, and the marker cannot hold the exit', async () => {
  goodbye = new Promise(() => {});
  leaving.request();
  await pass(5000);
  expect(steps()).toEqual(['uploading', 'slow']);
  leaving.answer('leave');
  await pass(3000);
  expect(quit).toHaveBeenCalledOnce();
});

test('after "Cancel", the finished upload does not end the app', async () => {
  leaving.request();
  leaving.answer('stay');
  uploads[0]!.done();
  await pass(20_000);
  expect(quit).not.toHaveBeenCalled();
  expect(told.at(-1)).toBeNull();
  leaving.request();
  await pass();
  expect(quit).toHaveBeenCalledOnce();
});

test('says why the upload failed, and tries again', async () => {
  leaving.request();
  uploads[0]!.fail();
  await pass();
  expect(told.at(-1)).toEqual({ step: 'failed', error: 'Google Drive has no space left' });
  await pass(20_000);
  expect(quit).not.toHaveBeenCalled();
  leaving.answer('again');
  uploads[1]!.done();
  await pass();
  expect(quit).toHaveBeenCalledOnce();
});

test('ends also when the window does not answer', async () => {
  leaving = createLeaving({ needsUpload: () => true, upload: () => new Promise(() => {}), error: () => null, tell: () => {}, sayGoodbye: async () => {}, quit });
  leaving.request();
  await pass(15_000); // It got a second chance after 5 seconds.
  expect(quit).toHaveBeenCalledOnce();
});

test('does not hold the shutdown of the Mac', () => {
  leaving.force();
  expect(leaving.request()).toBe(true);
});

test('ends also when a window that answered before stops working', async () => {
  let works = true;
  const tell = vi.fn(() => works && frail.answer('seen'));
  const frail: Leaving = createLeaving({ needsUpload: () => true, upload: async () => {}, error: () => null, tell, sayGoodbye: async () => {}, quit });
  frail.request();
  await pass(60_000);
  expect(quit).not.toHaveBeenCalled(); // The window asks "Try again?".
  works = false;
  frail.request();
  await pass(10_000);
  expect(quit).toHaveBeenCalledOnce();
});

test('uploads again at exit after a shutdown that did not happen', async () => {
  leaving.force();
  expect(leaving.request()).toBe(true);
  await pass(60_000);
  expect(leaving.request()).toBe(false);
  expect(steps()).toEqual(['uploading']);
});

test('an upload that fails before the window has answered is still shown', async () => {
  const tell = vi.fn();
  const early = createLeaving({ needsUpload: () => true, upload: async () => {}, error: () => 'full', tell, sayGoodbye: async () => {}, quit });
  early.request();
  await pass(100);
  expect(tell).toHaveBeenLastCalledWith({ step: 'failed', error: 'full' });
  early.answer('seen');
  await pass(60_000);
  expect(quit).not.toHaveBeenCalled();
  early.answer('leave');
  await pass();
  expect(quit).toHaveBeenCalledOnce();
});
