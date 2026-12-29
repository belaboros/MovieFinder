import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { createKeychain } from '../../src/secrets/keychain.ts';

const security = (...args: string[]) => execFileSync('/usr/bin/security', args, { encoding: 'utf8' });

test('Security: keys survive in a real Keychain', async () => {
  test.skip(process.platform !== 'darwin', 'Only a Mac has a Keychain');
  // A keychain of its own, so that the user's keys stay untouched.
  const keychain = join(mkdtempSync(join(tmpdir(), 'moviefinder-keychain-')), 'test.keychain-db');
  security('create-keychain', '-p', 'test', keychain);
  try {
    security('unlock-keychain', '-p', 'test', keychain);
    const secrets = createKeychain({ keychain });
    expect(await secrets.read('scores')).toBeNull();
    await secrets.save('scores', 'first-key-1');
    expect(await secrets.read('scores')).toBe('first-key-1');

    security('add-generic-password', '-s', 'MovieFinder-StreamingAvailability', '-a', 'Béla "home"', '-w', 'by-hand-1', keychain);
    await secrets.save('catalogue', 'second-key-2');
    expect(await secrets.read('catalogue')).toBe('second-key-2');
    expect(security('dump-keychain', keychain).match(/"svce"<blob>="MovieFinder-StreamingAvailability"/g)).toHaveLength(1);
  } finally {
    security('delete-keychain', keychain);
  }
});
