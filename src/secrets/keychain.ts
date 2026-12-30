import { execFile } from 'node:child_process';
import { userInfo } from 'node:os';
import type { ServiceName } from '../domain/request.ts';
import type { Secrets } from '../domain/services.ts';
import { cleanKey } from '../domain/title.ts';

const NAMES: Record<ServiceName, string> = {
  catalogue: 'MovieFinder-StreamingAvailability',
  scores: 'MovieFinder-MDBList',
  drive: 'MovieFinder-GoogleDrive',
};
const NOT_FOUND = 44;

interface Options {
  tool?: string | undefined;
  /** Another keychain file than the user's own. For tests. */
  keychain?: string;
}

interface Outcome {
  code: number;
  output: string;
}

const quote = (text: string) => `"${text.replace(/["\\]/g, '\\$&')}"`;

/** The tool shows an account name as text, or as hexadecimal bytes when it has unusual characters. */
function accountIn(attributes: string): string | null {
  const [, bytes, text] = /"acct"<blob>=(?:0x([0-9A-F]+)|"(.*)")/.exec(attributes) ?? [];
  if (bytes) return Buffer.from(bytes, 'hex').toString('utf8');
  return text?.replace(/\\(["\\])/g, '$1') ?? null;
}

/** Keeps the keys in the macOS Keychain, through the Mac's own `security` tool. */
export function createKeychain({ tool = '/usr/bin/security', keychain }: Options = {}): Secrets {
  function run(args: string[], input = ''): Promise<Outcome> {
    return new Promise((done) => {
      const child = execFile(tool, args, (error, output) => {
        done({ code: error ? Number(error.code) || 1 : 0, output });
      });
      child.stdin?.on('error', () => {}); // The tool ended without reading. Its exit code tells why.
      child.stdin?.end(input);
    });
  }

  async function find(service: ServiceName, ...what: string[]): Promise<string | null> {
    const where = keychain ? [keychain] : [];
    const { code, output } = await run(['find-generic-password', '-s', NAMES[service], ...what, ...where]);
    if (code === NOT_FOUND) return null;
    if (code !== 0) throw new Error('macOS did not allow MovieFinder to read the key');
    return output;
  }

  async function read(service: ServiceName): Promise<string | null> {
    return (await find(service, '-w'))?.trim() ?? null;
  }

  return {
    read,
    async save(service, text) {
      const key = cleanKey(text);
      const account = accountIn((await find(service)) ?? '') ?? userInfo().username;
      const words = ['-U', '-s', NAMES[service], '-a', account, '-w', key, ...(keychain ? [keychain] : [])];
      // With -i, the tool reads its command from the input, which other programs cannot see.
      await run(['-i'], `add-generic-password ${words.map(quote).join(' ')}\n`);
      if ((await read(service)) !== key) throw new Error('macOS did not allow MovieFinder to save the key');
    },
    async remove(service) {
      const { code } = await run(['delete-generic-password', '-s', NAMES[service], ...(keychain ? [keychain] : [])]);
      if (code !== 0 && code !== NOT_FOUND) throw new Error('macOS did not allow MovieFinder to remove the key');
    },
  };
}
