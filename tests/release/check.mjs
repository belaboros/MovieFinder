// Checks a packaged application: node tests/release/check.mjs dist/mac-arm64/MovieFinder.app
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { extractFile, listPackage } from '@electron/asar';
import { FuseState, FuseV1Options, getCurrentFuseWire } from '@electron/fuses';

const app = resolve(process.argv[2] ?? 'dist/mac-arm64/MovieFinder.app');
const { version } = JSON.parse(readFileSync(join(import.meta.dirname, '../../package.json'), 'utf8'));
const archive = join(app, 'Contents/Resources/app.asar');
let failed = false;

async function check(name, run) {
  try {
    const problem = await run();
    if (problem) throw new Error(problem);
    console.log(`✓ ${name}`);
  } catch (error) {
    failed = true;
    console.error(`✗ ${name}: ${error.message}`);
  }
}

await check('the signature is complete', () => {
  execFileSync('codesign', ['--verify', '--deep', '--strict', app], { stdio: 'pipe' });
});

await check('the app starts and draws its first screen', () => {
  const output = execFileSync(join(app, 'Contents/MacOS/MovieFinder'), ['--smoke-test'], {
    encoding: 'utf8',
    timeout: 40_000,
  });
  return output.includes(`smoke-test ok ${version}`) ? '' : `unexpected output "${output.trim()}"`;
});

const FUSES = {
  RunAsNode: FuseState.DISABLE,
  EnableNodeOptionsEnvironmentVariable: FuseState.DISABLE,
  EnableNodeCliInspectArguments: FuseState.DISABLE,
  EnableEmbeddedAsarIntegrityValidation: FuseState.ENABLE,
  OnlyLoadAppFromAsar: FuseState.ENABLE,
};
await check('Node options and debugging are off, and the app code is protected', async () => {
  const fuses = await getCurrentFuseWire(app);
  const wrong = Object.keys(FUSES).filter((name) => fuses[FuseV1Options[name]] !== FUSES[name]);
  return wrong.length ? `wrong setting: ${wrong.join(', ')}` : '';
});

await check('the test server is not included', () => {
  const scripts = listPackage(archive, { isPack: false }).filter((file) => /\.c?js$/.test(file));
  if (scripts.length < 3) return `only ${scripts.length} scripts found`;
  const found = scripts.filter((file) =>
    /test-server|MOVIEFINDER_TEST/.test(extractFile(archive, file.replace(/^[\\/]/, '')).toString('utf8')),
  );
  return found.join(', ');
});

process.exit(failed ? 1 : 0);
