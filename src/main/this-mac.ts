import { execFileSync } from 'node:child_process';
import { hostname } from 'node:os';

export interface ThisMac {
  /** Never changes, so it tells whether a data folder was copied from another Mac. It stays on this Mac. */
  id: string;
  /** For people, for example "Anna's MacBook Air". Short enough for a note on a file in Google Drive: 124 bytes. */
  name: string;
}

function ask(tool: string, ...args: string[]): string {
  try {
    return execFileSync(tool, args, { encoding: 'utf8', timeout: 2000, stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return '';
  }
}

/** The network name is only the last resort: a router can give the Mac another one every day. */
export function thisMac(answer = ask): ThisMac {
  const name = answer('/usr/sbin/scutil', '--get', 'ComputerName') || hostname();
  const [, id] = /"IOPlatformUUID" = "(.+?)"/.exec(answer('/usr/sbin/ioreg', '-rd1', '-c', 'IOPlatformExpertDevice')) ?? [];
  return { id: id ?? name, name: [...name].slice(0, 30).join('') };
}
