/** Answer to every command, whether it came from the window or from the test server. */
export type Result = { ok: true; value: unknown } | { ok: false; error: string };

export interface AppInfo {
  name: string;
  version: string;
}
