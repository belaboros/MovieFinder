import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { checkArchitecture } from './architecture.ts';
import { measure, renderMetrics } from './metrics.ts';

async function project(change: Record<string, string> = {}): Promise<string> {
  const root = mkdtempSync(join(tmpdir(), 'architecture-'));
  const write = (file: string, text: string) => {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    writeFileSync(join(root, file), text);
  };
  write('src/a/a.ts', 'export const a = 1;\n');
  write('quality/modules.json', '{ "a": { "mayUse": [], "purpose": "test" } }');
  const files: Record<string, string> = {
    'metrics.md': renderMetrics(await measure(root)),
    'components.md': '![Parts](diagrams/components.svg)\n\n## Component catalogue\n\n| Module | Purpose |\n|---|---|\n| `a` | test |\n\n## Planned\n\n| `later` | x |\n',
    'diagrams/components.svg': '<svg><text>a</text></svg>',
    ...change,
  };
  for (const [file, text] of Object.entries(files)) write(`docs/architecture/${file}`, text);
  return root;
}
const catalogue = (...names: string[]) =>
  `## Component catalogue\n\n| Module |\n|---|\n${names.map((name) => `| \`${name}\` |`).join('\n')}\n`;

test('accepts documentation that matches the code', async () => {
  expect(await checkArchitecture(await project())).toEqual([]);
});

test('reports a module that the catalogue leaves out, and the reverse', async () => {
  expect(await checkArchitecture(await project({ 'components.md': catalogue('old') }))).toEqual([
    'components.md does not list module a',
    'components.md lists old, which is not a module',
  ]);
});

test('reports metrics that are out of date', async () => {
  expect(await checkArchitecture(await project({ 'metrics.md': 'old' }))).toEqual([
    'metrics.md is out of date. Run: npm run metrics:write',
  ]);
});

test('reports a link to a missing diagram', async () => {
  expect(await checkArchitecture(await project({ 'README.md': '![Context](diagrams/context.svg)' }))).toEqual([
    'README.md shows diagrams/context.svg, which does not exist',
  ]);
});

test('reports a module that the component diagram leaves out', async () => {
  expect(await checkArchitecture(await project({ 'diagrams/components.svg': '<svg><text>b</text></svg>' }))).toEqual([
    'diagrams/components.svg does not show module a',
  ]);
});
