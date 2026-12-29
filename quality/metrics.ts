import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';
import { cruise, type ICruiseResult, type IDependency } from 'dependency-cruiser';
import { ESLint, type Linter } from 'eslint';
import sonarjs from 'eslint-plugin-sonarjs';
import tseslint from 'typescript-eslint';
import LIMITS from './limits.json' with { type: 'json' };

export type Modules = Record<string, { mayUse: string[]; purpose: string }>;
type Edge = [from: string, to: string];

export interface ModuleMetrics {
  name: string;
  afferent: number;
  efferent: number;
  instability: number;
}
export interface FunctionMetrics {
  file: string;
  line: number;
  name: string;
  cyclomatic: number;
  cognitive: number;
}
export interface Metrics {
  modules: ModuleMetrics[];
  moduleEdges: Edge[];
  fileEdges: Edge[];
  functions: FunctionMetrics[];
  /** Code that the checks could not see, so it is not allowed. */
  blindSpots: string[];
}

export const METRICS_FILE = 'docs/architecture/metrics.md';
const TESTS = /\.test\.tsx?$/;

export const readModules = (file: string): Modules => JSON.parse(readFileSync(file, 'utf8')) as Modules;

const moduleOf = (file: string) => /^src\/([^/]+)\//.exec(file)?.[1];

// --- Dependencies ---------------------------------------------------------------------------------

interface Dependencies {
  fileEdges: Edge[];
  detours: string[];
}

/** Libraries and built-in modules are fine. Project files outside src/ are not. */
const isDetour = ({ resolved, couldNotResolve }: IDependency) =>
  !resolved.startsWith('src/') &&
  !resolved.includes('node_modules/') &&
  // Some libraries hide their files from this tool, but a missing project file starts with a dot.
  (!couldNotResolve || resolved.startsWith('.'));

async function readDependencies(root: string): Promise<Dependencies> {
  const { output } = await cruise(['src'], {
    baseDir: root,
    exclude: { path: '\\.test\\.tsx?$' },
    doNotFollow: { path: 'node_modules' },
    tsPreCompilationDeps: true,
  });
  const uses = (output as ICruiseResult).modules
    .filter(({ source }) => source.startsWith('src/'))
    .flatMap(({ source, dependencies }) => dependencies.filter((to) => !to.coreModule).map((to) => ({ source, to })));
  return {
    fileEdges: uses
      .filter(({ to }) => to.resolved.startsWith('src/'))
      .map(({ source, to }): Edge => [source, to.resolved])
      .sort((a, b) => a.join().localeCompare(b.join())),
    detours: uses
      .filter(({ to }) => isDetour(to))
      .map(({ source, to }) => `${source} uses ${to.resolved}, which is outside src`),
  };
}

function toModuleEdges(fileEdges: Edge[]): Edge[] {
  const names = new Set<string>();
  for (const [from, to] of fileEdges) {
    const [a, b] = [moduleOf(from), moduleOf(to)];
    if (a && b && a !== b) names.add(`${a} ${b}`);
  }
  return [...names].sort().map((pair) => pair.split(' ') as Edge);
}

function measureModule(name: string, edges: Edge[]): ModuleMetrics {
  const efferent = edges.filter(([from]) => from === name).length;
  const afferent = edges.filter(([, to]) => to === name).length;
  const all = efferent + afferent;
  return { name, afferent, efferent, instability: all ? efferent / all : 0 };
}

// --- Complexity -----------------------------------------------------------------------------------

/** Both rules report every function above 0, so their messages carry the numbers. */
const MEASURE: Linter.Config = {
  files: ['**/*.{ts,tsx}'],
  languageOptions: { parser: tseslint.parser as Linter.Parser },
  linterOptions: { noInlineConfig: true },
  plugins: { sonarjs: sonarjs as unknown as ESLint.Plugin },
  rules: {
    complexity: ['error', 0],
    'sonarjs/cognitive-complexity': ['error', 0],
    'no-restricted-syntax': [
      'error',
      { selector: "MemberExpression[object.type='MetaProperty'][property.name=/^glob/]", message: 'import.meta.glob' },
      {
        selector: "NewExpression[callee.name='URL'] MemberExpression[object.type='MetaProperty'][property.name='url']",
        message: 'new URL with import.meta.url',
      },
    ],
  },
};

function toFunction(file: string, message: Linter.LintMessage): FunctionMetrics {
  const [, name = 'Code', value = '0'] = /^(.*?) has a complexity of (\d+)/.exec(message.message) ?? [];
  return { file, line: message.line, name, cyclomatic: Number(value), cognitive: 0 };
}

function addCognitive(functions: FunctionMetrics[], file: string, message: Linter.LintMessage): void {
  const cognitive = Number(/from (\d+) to/.exec(message.message)?.[1]);
  if (!Number.isFinite(cognitive)) throw new Error(`${file}: unexpected message "${message.message}"`);
  const owner = functions.filter((f) => f.line === message.line).find((f) => f.cognitive === 0);
  if (owner) owner.cognitive = cognitive;
  else functions.push({ file, line: message.line, name: 'Function', cyclomatic: 0, cognitive });
}

function toFunctions(file: string, messages: Linter.LintMessage[]): FunctionMetrics[] {
  const broken = messages.find((message) => message.fatal);
  if (broken) throw new Error(`${file}: ${broken.message}`);
  const functions = messages.filter((m) => m.ruleId === 'complexity').map((m) => toFunction(file, m));
  for (const message of messages.filter((m) => m.ruleId === 'sonarjs/cognitive-complexity')) {
    addCognitive(functions, file, message);
  }
  return functions;
}

interface Measured {
  functions: FunctionMetrics[];
  hidden: string[];
}

async function measureFiles(root: string, files: string[]): Promise<Measured> {
  const eslint = new ESLint({ cwd: root, overrideConfigFile: true, overrideConfig: MEASURE });
  const lint = async (file: string) => {
    const [result] = await eslint.lintText(readFileSync(join(root, file), 'utf8'), { filePath: file });
    const messages = result?.messages ?? [];
    const hidden = messages.filter((m) => m.ruleId === 'no-restricted-syntax');
    return {
      functions: toFunctions(file, messages),
      hidden: hidden.map((m) => `${file}:${m.line} uses ${m.message}, which hides a dependency`),
    };
  };
  const results = await Promise.all(files.map(lint));
  return { functions: results.flatMap((r) => r.functions), hidden: results.flatMap((r) => r.hidden) };
}

// --- Measure and judge ----------------------------------------------------------------------------

function listFiles(root: string): string[] {
  return readdirSync(join(root, 'src'), { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name !== '.DS_Store')
    .map((entry) => relative(root, join(entry.parentPath, entry.name)).replaceAll('\\', '/'))
    .sort();
}

function findStrays(files: string[]): string[] {
  return [
    ...files
      .filter((file) => !moduleOf(file) && !file.endsWith('.d.ts'))
      .map((file) => `${file} is not in a module folder`),
    ...files
      .filter((file) => !/\.(tsx?|css|html)$/.test(file))
      .map((file) => `${file} has a file type that cannot be measured`),
  ];
}

export async function measure(root: string): Promise<Metrics> {
  const all = listFiles(root);
  const files = all.filter((file) => /\.tsx?$/.test(file) && !TESTS.test(file) && !file.endsWith('.d.ts'));
  const { fileEdges, detours } = await readDependencies(root);
  const moduleEdges = toModuleEdges(fileEdges);
  const names = [...new Set(files.map(moduleOf))].filter((name) => name !== undefined).sort();
  const { functions, hidden } = await measureFiles(root, files);
  return {
    modules: names.map((name) => measureModule(name, moduleEdges)),
    moduleEdges,
    fileEdges,
    functions,
    blindSpots: [...findStrays(all), ...detours, ...hidden],
  };
}

/** Returns each circle once, starting with its first name in the alphabet. */
function findCircles(edges: Edge[]): string[] {
  const next = Map.groupBy(edges, ([from]) => from);
  const circles: string[] = [];
  const walk = (start: string, path: string[]) => {
    for (const [, to] of next.get(path.at(-1) ?? start) ?? []) {
      if (to === start) circles.push([...path, start].join(' → '));
      else if (to > start && !path.includes(to)) walk(start, [...path, to]);
    }
  };
  for (const start of [...next.keys()].sort()) walk(start, [start]);
  return circles;
}

function complexityViolations(functions: FunctionMetrics[]): string[] {
  return functions.flatMap(({ file, line, name, cyclomatic, cognitive }) => {
    const found = [];
    const where = `${file}:${line} ${name} has a`;
    if (cyclomatic > LIMITS.cyclomatic) found.push(`${where} cyclomatic complexity of ${cyclomatic} > ${LIMITS.cyclomatic}`);
    if (cognitive > LIMITS.cognitive) found.push(`${where} cognitive complexity of ${cognitive} > ${LIMITS.cognitive}`);
    return found;
  });
}

function stabilityViolations({ modules, moduleEdges }: Metrics): string[] {
  const instability = new Map(modules.map((module) => [module.name, module.instability]));
  const show = (name: string) => `${name} (${(instability.get(name) ?? 0).toFixed(2)})`;
  return moduleEdges
    .filter(([from, to]) => (instability.get(from) ?? 0) < (instability.get(to) ?? 0))
    .map(([from, to]) => `${show(from)} depends on ${show(to)}, which is less stable`);
}

function listViolations({ modules, moduleEdges }: Metrics, allowed: Modules): string[] {
  const names = modules.map((module) => module.name);
  return [
    ...names.filter((name) => !allowed[name]).map((name) => `Module ${name} is missing from modules.json`),
    ...Object.keys(allowed)
      .filter((name) => !names.includes(name))
      .map((name) => `Module ${name} is in modules.json but has no code`),
    ...moduleEdges
      .filter(([from, to]) => allowed[from] && !allowed[from].mayUse.includes(to))
      .map(([from, to]) => `${from} may not use ${to}`),
  ];
}

function circleViolations({ moduleEdges, fileEdges }: Metrics): string[] {
  const inside = fileEdges.filter(([from, to]) => moduleOf(from) === moduleOf(to));
  return [
    ...findCircles(moduleEdges).map((circle) => `Circle between modules: ${circle}`),
    ...findCircles(inside).map((circle) => `Circle between files: ${circle}`),
  ];
}

export function findViolations(metrics: Metrics, allowed: Modules): string[] {
  return [
    ...metrics.blindSpots,
    ...complexityViolations(metrics.functions),
    ...circleViolations(metrics),
    ...stabilityViolations(metrics),
    ...listViolations(metrics, allowed),
  ];
}

// --- Report ---------------------------------------------------------------------------------------

const highest = (values: number[]) => Math.max(0, ...values);

export function renderMetrics(metrics: Metrics): string {
  const { modules, functions } = metrics;
  const top = [...functions]
    .sort((a, b) => b.cognitive - a.cognitive || b.cyclomatic - a.cyclomatic || a.file.localeCompare(b.file) || a.line - b.line)
    .slice(0, 10);
  return `# Code quality metrics

This page is generated by \`npm run metrics:write\`. A pull request is rejected when the page is out of date or a limit is exceeded.

## Limits

| Metric | Now | Limit |
|---|---:|---:|
| Highest cyclomatic complexity of a function | ${highest(functions.map((f) => f.cyclomatic))} | ${LIMITS.cyclomatic} |
| Highest cognitive complexity of a function | ${highest(functions.map((f) => f.cognitive))} | ${LIMITS.cognitive} |
| Circular dependencies | ${circleViolations(metrics).length} | 0 |
| Modules that depend on a less stable one | ${stabilityViolations(metrics).length} | 0 |

- **Cyclomatic complexity** counts the paths through a function.
- **Cognitive complexity** estimates how hard a function is to read. Nested conditions count more.

## Modules

| Module | Afferent coupling | Efferent coupling | Instability |
|---|---:|---:|---:|
${modules.map((m) => `| \`${m.name}\` | ${m.afferent} | ${m.efferent} | ${m.instability.toFixed(2)} |`).join('\n')}

- **Afferent coupling** is the number of modules that depend on this one.
- **Efferent coupling** is the number of modules that this one depends on.
- **Instability** is efferent ÷ (afferent + efferent). A module near 0 is hard to change, because others rely on it. A module near 1 is easy to change.

## Most complex functions

| Function | File | Cyclomatic | Cognitive |
|---|---|---:|---:|
${top.map((f) => `| ${f.name} | \`${f.file}\` | ${f.cyclomatic} | ${f.cognitive} |`).join('\n')}
`;
}

async function main(): Promise<void> {
  const root = join(import.meta.dirname, '..');
  const metrics = await measure(root);
  if (process.argv.includes('--write')) {
    writeFileSync(join(root, METRICS_FILE), renderMetrics(metrics));
    return;
  }
  const problems = findViolations(metrics, readModules(join(root, 'quality/modules.json')));
  for (const problem of problems) console.error(`✗ ${problem}`);
  if (problems.length) process.exit(1);
  console.log(`Quality limits met: ${metrics.functions.length} functions in ${metrics.modules.length} modules`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await main();
