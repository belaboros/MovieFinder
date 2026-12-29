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

test('rejects files that no module owns and file types that it cannot measure', async () => {
  expect(await violations('stray-file')).toEqual([
    'src/helper.ts is not in a module folder',
    'src/ui/old.js has a file type that cannot be measured',
  ]);
});

test('rejects a detour through a file outside src', async () => {
  expect(await violations('detour')).toEqual(['src/ui/u.ts uses tools/z.ts, which is outside src']);
});

test('rejects imports that the dependency check cannot see', async () => {
  expect(await violations('hidden-import')).toEqual([
    'src/ui/u.ts:2 uses import.meta.glob, which hides a dependency',
    'src/ui/u.ts:3 uses new URL with import.meta.url, which hides a dependency',
  ]);
});

test('counts circles and unstable dependencies on the page', async () => {
  expect(renderMetrics(await measure(fixture('circle')))).toContain('| Circular dependencies | 1 | 0 |');
  expect(renderMetrics(await measure(fixture('unstable')))).toContain('| Modules that depend on a less stable one | 1 | 0 |');
});

test('writes the numbers for each module', async () => {
  const text = renderMetrics(await measure(fixture('unstable')));
  expect(text).toContain('| `a` | 2 | 1 | 0.33 |');
  expect(text).toContain('| Highest cyclomatic complexity of a function | 1 | 10 |');
});
