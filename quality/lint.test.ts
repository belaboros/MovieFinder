import { join } from 'node:path';
import { ESLint } from 'eslint';

const eslint = new ESLint({ cwd: join(import.meta.dirname, '..') });

/** The code is checked as if it stood in this file. */
async function rulesBroken(filePath: string, code: string): Promise<(string | null)[]> {
  const [result] = await eslint.lintText(code, { filePath });
  return (result?.messages ?? []).map((message) => message.ruleId);
}

test('rejects a scrolling key that does not wait until the page rests', async () => {
  const press = (key: string) => `export const press = (at: { press(key: string): Promise<void> }) => at.press('${key}');\n`;
  expect(await rulesBroken('tests/acceptance/browse.spec.ts', press('End'))).toEqual(['no-restricted-syntax']);
  expect(await rulesBroken('tests/acceptance/browse.spec.ts', press('Enter'))).toEqual([]);
});

test('rejects data that nobody has checked, and work that nobody waits for', async () => {
  const file = 'src/domain/my-data.ts';
  expect(await rulesBroken(file, 'export const read = (text: string): { id: string } => JSON.parse(text);\n')).toEqual([
    '@typescript-eslint/no-unsafe-return',
  ]);
  expect(await rulesBroken(file, 'export function go(work: () => Promise<void>) {\n  work();\n}\n')).toEqual([
    '@typescript-eslint/no-floating-promises',
  ]);
}, 20_000);

test('rejects an address from a request that can stop the app', async () => {
  const code = "export const at = (request: { url?: string }) => new URL(request.url ?? '/', 'http://127.0.0.1');\n";
  expect(await rulesBroken('src/drive/callback.ts', code)).toEqual(['no-restricted-syntax']);
});
