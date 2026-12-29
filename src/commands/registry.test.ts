import { z } from 'zod';
import { appInfoCommand } from './app-info.ts';
import { createRegistry } from './registry.ts';

test('runs a known command', async () => {
  const r = createRegistry([appInfoCommand({ name: 'MovieFinder', version: '0.1.0' })]);
  expect(await r.invoke('get_app_info', {})).toEqual({ ok: true, value: { name: 'MovieFinder', version: '0.1.0' } });
});

test('refuses an unknown command', async () => {
  expect(await createRegistry([]).invoke('nope', {})).toEqual({ ok: false, error: 'Unknown command: nope' });
});

test('refuses wrong input without running the command', async () => {
  const run = vi.fn();
  const r = createRegistry([{ name: 'rate', description: '', input: z.object({ stars: z.number().max(5) }), run }]);
  const result = await r.invoke('rate', { stars: 9 });
  expect(result).toMatchObject({ ok: false, error: expect.stringContaining('stars') });
  expect(run).not.toHaveBeenCalled();
});

test('turns a thrown error into a result', async () => {
  const fail = async () => {
    throw new Error('disk full');
  };
  const r = createRegistry([{ name: 'x', description: '', input: z.object({}), run: fail }]);
  expect(await r.invoke('x', {})).toEqual({ ok: false, error: 'disk full' });
});

test('refuses two commands with the same name', () => {
  const c = appInfoCommand({ name: 'a', version: '1' });
  expect(() => createRegistry([c, c])).toThrow('Duplicate command: get_app_info');
});
