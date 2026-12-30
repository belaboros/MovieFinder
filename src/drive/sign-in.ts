import { createHash, randomBytes } from 'node:crypto';
import { request, ServiceError, type Failure } from '../domain/request.ts';
import type { Secrets } from '../domain/services.ts';
import { waitForBrowser, type Callback } from './callback.ts';
import { GOOGLE, judgeAccess, type GoogleAddresses, type Network } from './client.ts';

/** The part of Google Drive that the user's own Google project gives access to. */
export interface GoogleClient {
  id: string;
  secret: string;
}

export interface SignIn {
  /** Opens the browser and waits until the user has signed in. */
  connect(client: GoogleClient): Promise<{ account: string }>;
  /** Signs in again with the client that is already known. */
  reconnect(): Promise<{ account: string }>;
  cancel(): void;
  account(): Promise<string | null>;
  accessToken(options?: { renew: boolean }): Promise<string>;
  /** Also tells Google. The files stay in Drive. */
  disconnect(): Promise<void>;
}

/** Only the files that MovieFinder made itself. */
const SCOPE = 'https://www.googleapis.com/auth/drive.file';
const PATIENCE = 5 * 60 * 1000;
const RENEW_BEFORE = 60_000;

interface Saved extends GoogleClient {
  refreshToken: string;
  account: string;
}
interface Tokens {
  access_token: string;
  expires_in: number;
  refresh_token?: string;
  scope?: string;
}

interface Options extends Network {
  secrets: Secrets;
  openInBrowser(address: string): Promise<void>;
  now(): Date;
  addresses?: GoogleAddresses | undefined;
  /** How long to wait for the user, in milliseconds. */
  patience?: number;
}

const random = () => randomBytes(32).toString('base64url');
const problem = (text: string) => new ServiceError('drive', 'key', 'sign-in', text);

const isTokens = (value: unknown): value is Tokens => {
  const { access_token: token, expires_in: seconds } = (value ?? {}) as Partial<Tokens>;
  return typeof token === 'string' && typeof seconds === 'number';
};

const REFUSALS: Record<string, string> = {
  invalid_client: 'Google does not know this client ID and secret. Check both',
  unauthorized_client: 'Google does not allow this client ID. Its type must be "Desktop app"',
};

/** Google says in the text why it refuses. The text itself is not passed on, because it may repeat what was sent. */
async function judge(response: Response, detail: string): Promise<Failure | null> {
  if (response.status !== 400 && response.status !== 401) return null;
  const { error } = (await response.json().catch(() => ({}))) as { error?: string };
  const text = REFUSALS[error ?? ''];
  return { reason: 'key', detail, retries: 0, ...(text ? { text } : {}) };
}

export function createSignIn({ secrets, openInBrowser, now, fetch, wait, addresses = GOOGLE, patience = PATIENCE }: Options): SignIn {
  let access: { token: string; until: number } | null = null;
  let renewing: Promise<string> | null = null;
  let cancelRunning = () => {};

  async function post(path: string, fields: Record<string, string>): Promise<unknown> {
    const init = { method: 'POST', body: new URLSearchParams(fields) };
    return request({ service: 'drive', url: new URL(addresses.accounts + path), init, fetch, wait, judge });
  }

  async function tokens(fields: Record<string, string>): Promise<Tokens> {
    const answer = await post('/token', fields);
    if (!isTokens(answer)) throw new ServiceError('drive', 'data', 'an answer without a token');
    access = { token: answer.access_token, until: now().getTime() + answer.expires_in * 1000 };
    return answer;
  }

  async function saved(): Promise<Saved | null> {
    const text = await secrets.read('drive').catch((error: Error) => {
      throw new ServiceError('drive', 'keychain', error.message);
    });
    if (text === null) return null;
    try {
      return JSON.parse(Buffer.from(text, 'base64url').toString('utf8'));
    } catch {
      return null; // Somebody else's item. A new sign-in replaces it.
    }
  }

  async function readAccount(token: string): Promise<string> {
    const url = new URL(`${addresses.api}/drive/v3/about?fields=user(emailAddress)`);
    const answer = await request({ service: 'drive', url, init: { headers: { authorization: `Bearer ${token}` } }, fetch, wait, judge: judgeAccess });
    return String((answer as { user?: { emailAddress?: string } }).user?.emailAddress ?? 'Google');
  }

  function signInPage(client: GoogleClient, redirect: string, state: string, verifier: string): string {
    const url = new URL(addresses.signIn);
    url.search = new URLSearchParams({
      client_id: client.id,
      redirect_uri: redirect,
      response_type: 'code',
      scope: SCOPE,
      state,
      code_challenge: createHash('sha256').update(verifier).digest('base64url'),
      code_challenge_method: 'S256',
      access_type: 'offline',
      prompt: 'consent', // Google gives a lasting sign-in only after the user has agreed.
    }).toString();
    return url.toString();
  }

  /** Ends when the browser comes back, when the user cancels, or after a while. */
  async function codeFrom(callback: Callback): Promise<string> {
    let timer: NodeJS.Timeout | undefined;
    const given = new Promise<never>((_, fail) => {
      cancelRunning = () => fail(problem('The sign-in was cancelled'));
      timer = setTimeout(() => fail(problem('Nobody signed in within 5 minutes. Try again')), patience);
    });
    try {
      const answer = await Promise.race([callback.answer, given]);
      if ('code' in answer) return answer.code;
      throw problem(answer.error === 'access_denied' ? 'Google was not allowed to give access' : 'Google did not finish the sign-in');
    } finally {
      clearTimeout(timer);
      cancelRunning = () => {};
      callback.close();
    }
  }

  async function connect(client: GoogleClient): Promise<{ account: string }> {
    cancelRunning();
    const [state, verifier] = [random(), random()];
    const callback = await waitForBrowser(state);
    const code = codeFrom(callback);
    const opened = openInBrowser(signInPage(client, callback.address, state, verifier)).catch(() => {
      cancelRunning();
      throw problem('The browser could not be opened');
    });
    await Promise.all([opened, code]);
    const before = access;
    try {
      const answer = await tokens({
        client_id: client.id,
        client_secret: client.secret,
        code: await code,
        code_verifier: verifier,
        grant_type: 'authorization_code',
        redirect_uri: callback.address,
      });
      if (!answer.scope?.split(' ').includes(SCOPE)) throw problem('MovieFinder needs access to its own files in Google Drive. Tick that box on Google\'s page');
      if (!answer.refresh_token) throw new ServiceError('drive', 'data', 'no lasting sign-in');
      const account = await readAccount(answer.access_token);
      const all: Saved = { id: client.id, secret: client.secret, refreshToken: answer.refresh_token, account };
      await secrets.save('drive', Buffer.from(JSON.stringify(all)).toString('base64url'));
      return { account };
    } catch (error) {
      access = before; // An earlier sign-in still works.
      throw error;
    }
  }

  async function renew(): Promise<string> {
    const known = await saved();
    if (!known) throw problem('Google Drive is not connected');
    const { access_token: token } = await tokens({
      client_id: known.id,
      client_secret: known.secret,
      refresh_token: known.refreshToken,
      grant_type: 'refresh_token',
    });
    return token;
  }

  return {
    connect,
    async reconnect() {
      const known = await saved();
      if (!known) throw problem('Google Drive is not connected');
      return connect(known);
    },
    cancel: () => cancelRunning(),
    account: async () => (await saved())?.account ?? null,
    async accessToken({ renew: isNeeded } = { renew: false }) {
      if (!isNeeded && access && access.until - RENEW_BEFORE > now().getTime()) return access.token;
      renewing ??= renew().finally(() => (renewing = null));
      return renewing;
    },
    async disconnect() {
      cancelRunning();
      const known = await saved().catch(() => null);
      access = null;
      await secrets.remove('drive');
      // Without a network, the sign-in is still gone from this Mac.
      if (known) await post('/revoke', { token: known.refreshToken }).catch(() => {});
    },
  };
}
