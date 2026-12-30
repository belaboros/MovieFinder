import type { Backup } from '../domain/cloud.ts';
import { cloudCommands, guarded } from './cloud.ts';
import { createRegistry } from './registry.ts';

let usedBy: string | null = null;
const backup = {
  status: () => ({ connection: 'connected', usedBy }),
  connect: vi.fn(async () => {}),
  replace: vi.fn(async () => null),
  changed: vi.fn(),
} as unknown as Backup;
const run = vi.fn(async () => 'done');
const command = (name: string) => ({ name, description: '', input: { safeParse: (data: unknown) => ({ success: true, data }) } as never, run });
const registry = createRegistry([...cloudCommands(backup), ...guarded([command('change_entry'), command('list_titles')], backup)]);

beforeEach(() => {
  usedBy = null;
  vi.clearAllMocks();
});

test('takes a client ID and secret without the spaces around them', async () => {
  const id = '123-abc.apps.googleusercontent.com';
  await registry.invoke('connect_drive', { id: ` ${id}\n`, secret: ' GOCSPX-abcdef ' });
  expect(backup.connect).toHaveBeenCalledWith({ id, secret: 'GOCSPX-abcdef' });
});

test('refuses what is not a client ID, without repeating it', async () => {
  const answer = await registry.invoke('connect_drive', { id: 'SECRET-pasted-here', secret: 'GOCSPX-abcdef' });
  expect(answer).toEqual({ ok: false, error: 'A client ID ends with .apps.googleusercontent.com' });
});

test('RUN-1: changes nothing while another computer uses MovieFinder', async () => {
  usedBy = 'Office Mac';
  expect(await registry.invoke('change_entry', {})).toEqual({ ok: false, error: 'MovieFinder is open on Office Mac' });
  expect(run).not.toHaveBeenCalled();
  expect((await registry.invoke('list_titles', {})).ok).toBe(true);
});

test('tells the backup after a change, and only then', async () => {
  await registry.invoke('list_titles', {});
  expect(backup.changed).not.toHaveBeenCalled();
  await registry.invoke('change_entry', {});
  expect(backup.changed).toHaveBeenCalledOnce();
});

test('replaces only one of the two sides', async () => {
  const approved = { titles: 0, preferences: false, unreadable: false };
  expect((await registry.invoke('replace_copy', { side: 'both', approved })).ok).toBe(false);
  expect(await registry.invoke('replace_copy', { side: 'mac', approved })).toEqual({ ok: true, value: { refused: null } });
});
