import { runSmokeTest } from './smoke.ts';

test('prints the version and ends well when the first screen is drawn', async () => {
  const print = vi.fn();
  const exit = vi.fn();
  await runSmokeTest({ firstScreen: Promise.resolve(), version: '0.1.0', print, exit });
  expect(print).toHaveBeenCalledWith('smoke-test ok 0.1.0');
  expect(exit).toHaveBeenCalledWith(0);
});

test('fails when no screen appears in time', async () => {
  const print = vi.fn();
  const exit = vi.fn();
  await runSmokeTest({ firstScreen: new Promise(() => {}), version: '0.1.0', print, exit, limit: 10 });
  expect(print).toHaveBeenCalledWith('smoke-test failed: no screen after 0.01 s');
  expect(exit).toHaveBeenCalledWith(1);
});
