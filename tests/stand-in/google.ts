import { createHash, randomUUID } from 'node:crypto';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';

/** An invented Google: the sign-in page, the tokens and Drive, as far as MovieFinder uses them. */
export const CLIENT = { id: 'invented-client.apps.googleusercontent.com', secret: 'GOCSPX-invented' };
export const ACCOUNT = 'bela@example.com';
const SCOPE = 'https://www.googleapis.com/auth/drive.file';
const EXPECTED = { client_id: CLIENT.id, response_type: 'code', code_challenge_method: 'S256', scope: SCOPE, access_type: 'offline' };

export interface StoredFile {
  id: string;
  name: string;
  mimeType: string;
  parents: string[];
  appProperties: Record<string, string>;
  content: Buffer;
  revision: number;
  createdTime: string;
  modifiedTime: string;
  trashed: boolean;
}

interface Rule {
  /** Such as "PATCH /upload". */
  request: string;
  status: number;
  reason?: string;
  times: number;
  after: number;
  /** Cuts the connection instead. */
  cutOff: boolean;
}

export interface Google {
  addresses: { signIn: string; accounts: string; api: string };
  files: StoredFile[];
  /** Such as "GET /drive/v3/files". */
  requests: string[];
  /** What the user does on Google's page. */
  user: { answer: 'agree' | 'deny' | 'no-access' | 'leave' };
  /** Does what a browser does with the sign-in page. */
  browse(address: string): Promise<string>;
  fail(rule: Partial<Rule> & Pick<Rule, 'request'>): void;
  hold(request: string): () => void;
  /** The user has removed MovieFinder's access. */
  endSignIns(): void;
  /** Access tokens given out so far are no longer accepted. */
  endAccess(): void;
  file(name: string): StoredFile | undefined;
  /** Moves the clock of Google, in milliseconds. */
  clock: { ahead: number };
  close(): Promise<void>;
}

async function bodyOf(request: IncomingMessage): Promise<Buffer> {
  const parts: Buffer[] = [];
  for await (const part of request) parts.push(part as Buffer);
  return Buffer.concat(parts);
}

const hash = (text: string) => createHash('sha256').update(text).digest('base64url');

export async function startGoogle({ port = 0 } = {}): Promise<Google> {
  const files: StoredFile[] = [];
  const requests: string[] = [];
  const rules: Rule[] = [];
  const holds: { request: string; until: Promise<void> }[] = [];
  const user: Google['user'] = { answer: 'agree' };
  const clock = { ahead: 0 };
  const codes = new Map<string, { challenge: string; redirect: string; scope: string }>();
  const lasting = new Set<string>();
  const access = new Set<string>();
  const uploads = new Map<string, string>();
  const time = () => new Date(Date.now() + clock.ahead).toISOString();

  function send(response: ServerResponse, status: number, answer: unknown, headers = {}): void {
    response.writeHead(status, { 'content-type': 'application/json', date: new Date(Date.now() + clock.ahead).toUTCString(), ...headers });
    response.end(answer === undefined ? undefined : JSON.stringify(answer));
  }

  function signInPage(url: URL, response: ServerResponse): void {
    const q = Object.fromEntries(url.searchParams);
    const { redirect_uri: redirect = '', state = '', code_challenge: challenge = '' } = q;
    const isSound = Object.entries(EXPECTED).every(([key, value]) => q[key] === value) && /^http:\/\/127\.0\.0\.1:\d+$/.test(redirect);
    if (!isSound) return send(response, 400, { error: 'invalid_request' });
    if (user.answer === 'leave') return send(response, 200, {});
    const target = new URL(redirect);
    target.searchParams.set('state', state);
    if (user.answer === 'deny') target.searchParams.set('error', 'access_denied');
    else {
      const code = `code-${randomUUID()}`;
      codes.set(code, { challenge, redirect, scope: user.answer === 'agree' ? SCOPE : 'openid' });
      target.searchParams.set('code', code);
    }
    response.writeHead(302, { location: target.toString() }).end();
  }

  function newAccess(): { access_token: string; expires_in: number } {
    const token = `access-${randomUUID()}`;
    access.add(token);
    return { access_token: token, expires_in: 3599 };
  }

  function giveTokens(fields: Record<string, string>, response: ServerResponse): void {
    if (fields.client_id !== CLIENT.id || fields.client_secret !== CLIENT.secret) {
      return send(response, 401, { error: 'invalid_client', error_description: `The client ${fields.client_id} was not found` });
    }
    if (fields.grant_type === 'refresh_token') {
      if (!lasting.has(fields.refresh_token!)) return send(response, 400, { error: 'invalid_grant' });
      return send(response, 200, { ...newAccess(), scope: SCOPE });
    }
    const known = codes.get(fields.code!);
    codes.delete(fields.code!);
    if (!known || hash(fields.code_verifier!) !== known.challenge || fields.redirect_uri !== known.redirect) {
      return send(response, 400, { error: 'invalid_grant' });
    }
    const refresh = `refresh-${randomUUID()}`;
    lasting.add(refresh);
    send(response, 200, { ...newAccess(), refresh_token: refresh, scope: known.scope });
  }

  const describe = ({ content, revision, ...file }: StoredFile) => ({
    ...file,
    headRevisionId: `${file.id}-${revision}`,
    size: String(content.length),
    md5Checksum: createHash('md5').update(content).digest('hex'),
  });

  function create(fields: Partial<StoredFile>, response: ServerResponse): void {
    const file: StoredFile = {
      id: randomUUID(),
      name: fields.name ?? 'Untitled',
      mimeType: fields.mimeType ?? 'application/octet-stream',
      parents: fields.parents ?? ['root'],
      appProperties: fields.appProperties ?? {},
      content: Buffer.alloc(0),
      revision: 1,
      createdTime: time(),
      modifiedTime: time(),
      trashed: false,
    };
    files.push(file);
    send(response, 200, describe(file));
  }

  function setContent(file: StoredFile, content: Buffer, response: ServerResponse): void {
    file.content = content;
    file.revision++;
    file.modifiedTime = time();
    send(response, 200, describe(file));
  }

  function change(file: StoredFile, body: Buffer, response: ServerResponse): void {
    const { appProperties, ...rest } = JSON.parse(body.toString()) as Partial<StoredFile>;
    Object.assign(file, rest, { modifiedTime: time() });
    for (const [key, value] of Object.entries(appProperties ?? {})) {
      if (value === null) delete file.appProperties[key];
      else file.appProperties[key] = value;
    }
    send(response, 200, describe(file));
  }

  function withFile(file: StoredFile, request: IncomingMessage, url: URL, body: Buffer, response: ServerResponse): void {
    const type = url.searchParams.get('uploadType');
    if (request.method === 'GET' && url.searchParams.get('alt') !== 'media') return send(response, 200, describe(file));
    if (request.method === 'GET') {
      response.writeHead(200, { 'content-type': file.mimeType, date: new Date(Date.now() + clock.ahead).toUTCString() });
      return void response.end(file.content);
    }
    if (type === 'media') return setContent(file, body, response);
    if (type !== 'resumable') return change(file, body, response);
    const id = randomUUID();
    uploads.set(id, file.id);
    send(response, 200, undefined, { location: `${addresses.api}/upload/drive/v3/files/${file.id}?upload_id=${id}` });
  }

  function list(response: ServerResponse): void {
    const found = files.filter(({ trashed }) => !trashed).sort((a, b) => a.createdTime.localeCompare(b.createdTime));
    send(response, 200, { files: found.map(describe) });
  }

  async function drive(request: IncomingMessage, url: URL, response: ServerResponse): Promise<void> {
    const body = await bodyOf(request);
    const upload = uploads.get(url.searchParams.get('upload_id') ?? '');
    if (upload) return setContent(files.find(({ id }) => id === upload)!, body, response);
    if (!access.has((request.headers.authorization ?? '').replace('Bearer ', ''))) {
      return send(response, 401, { error: { errors: [{ reason: 'authError' }] } });
    }
    if (url.pathname === '/drive/v3/about') return send(response, 200, { user: { emailAddress: ACCOUNT } });
    if (url.pathname === '/drive/v3/files') return request.method === 'POST' ? create(JSON.parse(body.toString()), response) : list(response);
    const file = files.find(({ id }) => url.pathname.endsWith(`/files/${id}`));
    if (!file) return send(response, 404, { error: { errors: [{ reason: 'notFound' }] } });
    withFile(file, request, url, body, response);
  }

  function breakRule(line: string, response: ServerResponse): boolean {
    const rule = rules.find((r) => line.startsWith(r.request) && r.times > 0 && r.after-- <= 0);
    if (!rule) return false;
    rule.times--;
    if (rule.cutOff) response.destroy();
    else send(response, rule.status, { error: { errors: [{ reason: rule.reason ?? 'backendError' }] } });
    return true;
  }

  const server = createServer(async (request, response) => {
    const url = new URL(request.url ?? '/', 'http://127.0.0.1');
    const line = `${request.method} ${url.pathname}`;
    requests.push(line);
    await holds.find((hold) => line.startsWith(hold.request))?.until;
    if (breakRule(line, response)) return;
    if (url.pathname === '/sign-in') return signInPage(url, response);
    if (url.pathname === '/token') return giveTokens(Object.fromEntries(new URLSearchParams((await bodyOf(request)).toString())), response);
    if (url.pathname === '/revoke') {
      lasting.delete(new URLSearchParams((await bodyOf(request)).toString()).get('token') ?? '');
      return send(response, 200, {});
    }
    // An app that is killed in a test cuts its request off.
    await drive(request, url, response).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== 'ECONNRESET') throw error;
    });
  });
  await new Promise<void>((done) => server.listen(port, '127.0.0.1', done));
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const addresses = { signIn: `${origin}/sign-in`, accounts: origin, api: origin };

  return {
    addresses,
    files,
    requests,
    user,
    clock,
    browse: async (address) => (await fetch(address)).text(),
    fail: (rule) => void rules.push({ status: 503, times: 1, after: 0, cutOff: false, ...rule }),
    hold(request) {
      let release = () => {};
      const hold = { request, until: new Promise<void>((done) => (release = done)) };
      holds.push(hold);
      return () => {
        holds.splice(holds.indexOf(hold), 1);
        release();
      };
    },
    endSignIns: () => (lasting.clear(), access.clear()),
    endAccess: () => access.clear(),
    file: (name) => files.find((file) => file.name === name && !file.trashed),
    close: () => new Promise((done) => (server.closeAllConnections(), server.close(() => done()))),
  };
}
