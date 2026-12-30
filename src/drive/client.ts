import type { Failure, Request } from '../domain/request.ts';

/** Where Google is. Tests replace this with an invented Google. */
export interface GoogleAddresses {
  signIn: string;
  accounts: string;
  api: string;
}
export const GOOGLE: GoogleAddresses = {
  signIn: 'https://accounts.google.com/o/oauth2/v2/auth',
  accounts: 'https://oauth2.googleapis.com',
  api: 'https://www.googleapis.com',
};

export type Network = Pick<Request, 'fetch' | 'wait'>;

/** For Drive's own answers. */
export async function judgeAccess(response: Response, detail: string): Promise<Failure | null> {
  if (response.status !== 403) return null;
  const answer = (await response.json().catch(() => ({}))) as { error?: { errors?: { reason?: string }[] } };
  const why = answer.error?.errors?.[0]?.reason ?? '';
  if (/rateLimitExceeded/i.test(why)) return { reason: 'limit', detail, retries: 3 };
  if (why === 'storageQuotaExceeded') return { reason: 'full', detail, retries: 0 };
  if (why === 'accessNotConfigured') return { reason: 'key', detail, retries: 0, text: 'The Google Drive API is not switched on in your Google project' };
  return { reason: 'key', detail: `${detail}: ${/^\w+$/.test(why) ? why : 'unknown reason'}`, retries: 0 };
}
