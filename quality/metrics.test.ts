import { join } from 'node:path';
import { findViolations, measure, readModules, renderMetrics } from './metrics.ts';

const fixture = (name: string) => join(import.meta.dirname, 'fixtures', name);
async function violations(name: string): Promise<string[]> {
  const root = fixture(name);
  return findViolations(await measure(root), readModules(join(root, 'modules.json')));
}

test('accepts clean code and leaves out tests', async () => {
  expect(await violations('clean')).toEqual([]);
});

test('rejects a cyclomatic complexity of 11, even with a disabling comment', async () => {
  expect(await violations('cyclomatic-11')).toEqual([
    "src/a/a.ts:2 Function 'pick' has a cyclomatic complexity of 11 > 10",
  ]);
});

test('rejects a cognitive complexity of 16', async () => {
  expect(await violations('cognitive-16')).toEqual([
    "src/a/a.ts:1 Function 'nested' has a cognitive complexity of 16 > 15",
  ]);
});

test('rejects modules that depend on each other in a circle', async () => {
  expect(await violations('circle')).toEqual(['Circle between modules: a → b → a']);
});

test('rejects files of one module that depend on each other in a circle', async () => {
  expect(await violations('file-circle')).toEqual(['Circle between files: src/a/one.ts → src/a/two.ts → src/a/one.ts']);
});

test('rejects a stable module that depends on a less stable one', async () => {
  expect(await violations('unstable')).toEqual(['a (0.33) depends on b (0.50), which is less stable']);
});

test('rejects a dependency that the module list does not allow', async () => {
  expect(await violations('forbidden')).toEqual(['ui may not use commands']);
});

test('rejects a folder without an entry in the module list, and the reverse', async () => {
  expect(await violations('unlisted')).toEqual([
    'Module b is missing from modules.json',
    'Module gone is in modules.json but has no code',
  ]);
});

test('writes the numbers for each module', async () => {
  const text = renderMetrics(await measure(fixture('unstable')));
  expect(text).toContain('| `a` | 2 | 1 | 0.33 |');
  expect(text).toContain('| Highest cyclomatic complexity of a function | 1 | 10 |');
});
