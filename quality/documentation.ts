import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

type Services = Record<string, string>;

function listDocuments(root: string): string[] {
  const docs = readdirSync(join(root, 'docs'), { recursive: true, encoding: 'utf8' })
    .map((file) => `docs/${file.replaceAll('\\', '/')}`)
    .filter((file) => /\.(md|svg|html)$/.test(file))
    .sort();
  return existsSync(join(root, 'README.md')) ? ['README.md', ...docs] : docs;
}

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The documentation is for any user, so it does not name the author of package.json. */
function findAuthor(file: string, text: string, author: string): string[] {
  const name = new RegExp(`\\b${escape(author)}\\b`);
  return text
    .split('\n')
    .flatMap((line, i) => (name.test(line) ? [`${file}:${i + 1} names ${author}. Write "the user" or "the owner"`] : []));
}

/** Keeps the length, so that positions stay right. */
const blank = (text: string) => text.replace(/[^\n]/g, ' ');

/** Headings, code and quoted texts cannot hold a link, so they do not count as a mention. */
const readable = (text: string) =>
  text
    .replace(/^(`{3,}|~{3,})[^\n]*\n[\s\S]*?^\1/gm, blank)
    .replace(/`[^`\n]*`/g, blank)
    .replace(/"[^"\n]*"/g, blank)
    .replace(/^#.*$/gm, blank);

/** The name of a service often differs from its address, so a reader needs the link. */
function findUnlinked(file: string, text: string, services: Services): string[] {
  const prose = readable(text);
  const links = [...prose.matchAll(/\[[^\]]*\]\([^)]*\)/g)].map((link) => [link.index, link.index + link[0].length] as const);
  return Object.entries(services).flatMap(([name, address]) => {
    const at = new RegExp(`\\b${escape(name)}\\b`).exec(prose)?.index;
    if (at === undefined || links.some(([from, to]) => at >= from && at < to)) return [];
    const line = prose.slice(0, at).split('\n').length;
    return [`${file}:${line} mentions ${name} for the first time without a link, for example to ${address}`];
  });
}

/** A stick man, drawn as a circle and a path, stands right before the label of a human user. */
function findBoxedUsers(file: string, text: string): string[] {
  return [...text.matchAll(/<text\b[^>]*>(?:The )?user<\/text>/gi)]
    .filter(({ index }) => !/<circle\b[^>]*\/><path\b[^>]*\/><\/g>\s*$/.test(text.slice(0, index)))
    .map(({ index }) => `${file}:${text.slice(0, index).split('\n').length} shows the user without a stick man`);
}

export function checkDocumentation(root: string): string[] {
  const { author } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as { author: string };
  const services = JSON.parse(readFileSync(join(root, 'quality/services.json'), 'utf8')) as Services;
  return listDocuments(root).flatMap((file) => {
    const text = readFileSync(join(root, file), 'utf8');
    return [
      ...findAuthor(file, text, author),
      ...(file.endsWith('.md') ? findUnlinked(file, text, services) : findBoxedUsers(file, text)),
    ];
  });
}

function main(): void {
  const problems = checkDocumentation(join(import.meta.dirname, '..'));
  for (const problem of problems) console.error(`✗ ${problem}`);
  if (problems.length) process.exit(1);
  console.log('The documentation follows the rules for names, links and diagrams');
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main();
