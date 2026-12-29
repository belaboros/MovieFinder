import { appInfoCommand } from './app-info.ts';

test('returns the name and version it was given', async () => {
  const command = appInfoCommand({ name: 'MovieFinder', version: '0.1.0' });
  expect(command.name).toBe('get_app_info');
  expect(await command.run({})).toEqual({ name: 'MovieFinder', version: '0.1.0' });
});
