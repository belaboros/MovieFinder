import { mkdtempSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createLog } from './log.ts';

test('adds lines with their time, and never grows beyond its limit', () => {
  const file = join(mkdtempSync(join(tmpdir(), 'moviefinder-log-')), 'moviefinder.log');
  const log = createLog(file, 2000);
  for (let i = 0; i < 100; i++) log(`line ${i}\nwith a break`);
  expect(statSync(file).size).toBeLessThanOrEqual(2000);
  const lines = readFileSync(file, 'utf8').trim().split('\n');
  expect(lines.at(-1)).toMatch(/^\d{4}-\d\d-\d\dT[\d:.]+Z line 99 with a break$/);
  expect(lines[0]).toMatch(/^\d{4}-/);
});

test('a log that cannot be written does not stop the app', () => {
  expect(() => createLog('/nowhere/at/all.log')('text')).not.toThrow();
});
