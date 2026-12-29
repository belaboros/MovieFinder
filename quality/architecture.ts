import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { measure, readModules, renderMetrics } from './metrics.ts';

const FOLDER = 'docs/architecture';

function read(root: string, file: string): string {
  const path = join(root, FOLDER, file);
  return existsSync(path) ? readFileSync(path, 'utf8') : '';
}

/** The names in the first column of the table under "Component catalogue". */
function listedModules(page: string): string[] {
  const section = page.split(/^## /m).find((part) => part.startsWith('Component catalogue')) ?? '';
  return [...section.matchAll(/^\| `([^`]+)`/gm)].map((match) => match[1] ?? '');
}

function checkCatalogue(root: string, modules: string[]): string[] {
  const listed = listedModules(read(root, 'components.md'));
  const diagram = read(root, 'diagrams/components.svg');
  return [
    ...modules.filter((name) => !listed.includes(name)).map((name) => `components.md does not list module ${name}`),
    ...listed
      .filter((name) => !modules.includes(name))
      .map((name) => `components.md lists ${name}, which is not a module`),
    ...modules
      .filter((name) => !diagram.includes(`>${name}</text>`))
      .map((name) => `diagrams/components.svg does not show module ${name}`),
  ];
}

function checkDiagramLinks(root: string): string[] {
  const pages = readdirSync(join(root, FOLDER)).filter((file) => file.endsWith('.md'));
  return pages.flatMap((page) =>
    [...read(root, page).matchAll(/!\[[^\]]*\]\((diagrams\/[^)]+)\)/g)]
      .map((match) => match[1] ?? '')
      .filter((diagram) => !existsSync(join(root, FOLDER, diagram)))
      .map((diagram) => `${page} shows ${diagram}, which does not exist`),
  );
}

/** Finds places where docs/architecture no longer matches the code. */
export async function checkArchitecture(root: string): Promise<string[]> {
  const modules = Object.keys(readModules(join(root, 'quality/modules.json')));
  const current = renderMetrics(await measure(root));
  return [
    ...checkCatalogue(root, modules),
    ...(read(root, 'metrics.md') === current ? [] : ['metrics.md is out of date. Run: npm run metrics:write']),
    ...checkDiagramLinks(root),
  ];
}

async function main(): Promise<void> {
  const problems = await checkArchitecture(join(import.meta.dirname, '..'));
  for (const problem of problems) console.error(`✗ ${problem}`);
  if (problems.length) process.exit(1);
  console.log('The architecture documentation matches the code');
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await main();
