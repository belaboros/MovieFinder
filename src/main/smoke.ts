export const SMOKE_OPTION = '--smoke-test';

interface SmokeTest {
  firstScreen: Promise<void>;
  version: string;
  print(text: string): void;
  exit(code: number): void;
  limit?: number;
}

/** Shows whether a packaged application can start. Playwright cannot open it, because its protections are on. */
export async function runSmokeTest({ firstScreen, version, print, exit, limit = 20_000 }: SmokeTest): Promise<void> {
  const late = new Promise<'late'>((done) => setTimeout(() => done('late'), limit));
  if ((await Promise.race([firstScreen, late])) === 'late') {
    print(`smoke-test failed: no screen after ${limit / 1000} s`);
    exit(1);
    return;
  }
  print(`smoke-test ok ${version}`);
  exit(0);
}
