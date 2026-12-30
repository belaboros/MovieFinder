import { createHash } from 'node:crypto';
import type { DriveFiles, FileName, Notes, SignIn } from '../domain/cloud.ts';
import { request, ServiceError } from '../domain/request.ts';
import { GOOGLE, judgeAccess, type GoogleAddresses, type Network } from './client.ts';

interface DriveFile {
  id: string;
  appProperties?: Record<string, string>;
  headRevisionId?: string;
  md5Checksum?: string;
  size?: string;
  trashed?: boolean;
}

interface Options extends Network {
  signIn: Pick<SignIn, 'accessToken'>;
  now(): Date;
  addresses?: GoogleAddresses | undefined;
}

const FOLDER = 'application/vnd.google-apps.folder';
const FIELDS = 'id,appProperties,headRevisionId,md5Checksum,size,trashed';
/** Google takes at most 5 MB in one step. */
const ONE_STEP = 4 * 1024 * 1024;
const LONG = 5 * 60 * 1000;
const TYPES: Record<FileName, string> = {
  'my-data.json': 'application/json',
  'catalogue.json.gz': 'application/gzip',
  'in-use.json': 'application/json',
};

type Call = { method?: string; path: string; query?: Record<string, string>; body?: Buffer | string; type?: string; timeout?: number };

const hasEnded = (error: unknown) => error instanceof ServiceError && error.reason === 'key' && error.detail.endsWith('401');

export function createDriveFiles({ signIn, now, fetch, wait, addresses = GOOGLE }: Options): DriveFiles {
  async function send<T>(call: Call, read: (response: Response) => Promise<T>, renew = false): Promise<T> {
    const { method = 'GET', path, query = {}, body = null, type = 'application/json', timeout } = call;
    const url = new URL(`${addresses.api}${path}?${new URLSearchParams(query)}`);
    const headers = { authorization: `Bearer ${await signIn.accessToken({ renew })}`, 'content-type': type };
    const init = { method, headers, body: body as BodyInit | null };
    try {
      return await request({ service: 'drive', url, init, fetch, wait, read, judge: judgeAccess, ...(timeout ? { timeout } : {}) });
    } catch (error) {
      // Google can end the access earlier than it said. A new one shows whether the sign-in itself still counts.
      if (renew || !hasEnded(error)) throw error;
      return send(call, read, true);
    }
  }
  const asFile = async (response: Response) => (await response.json()) as DriveFile;

  /** The oldest first, so that every Mac chooses the same one when two were made at the same time. */
  async function find(role: string): Promise<DriveFile | undefined> {
    const query = { q: 'trashed = false', orderBy: 'createdTime', pageSize: '100', fields: `files(${FIELDS})` };
    const { files } = await send({ path: '/drive/v3/files', query }, async (response) => (await response.json()) as { files: DriveFile[] });
    known = new Map([...files].reverse().map((file) => [file.appProperties?.role ?? '', file]));
    return known.get(role);
  }
  let known = new Map<string, DriveFile>();

  function create(role: string, fields: object): Promise<DriveFile> {
    const body = JSON.stringify({ ...fields, appProperties: { role } });
    return send({ method: 'POST', path: '/drive/v3/files', query: { fields: FIELDS }, body }, asFile);
  }

  async function findOrCreate(name: FileName): Promise<DriveFile> {
    const file = await find(name);
    if (file) return file;
    const folder = known.get('folder') ?? (await create('folder', { name: 'MovieFinder', mimeType: FOLDER }));
    return create(name, { name, mimeType: TYPES[name], parents: [folder.id] });
  }

  /** Saves the search for a file that was found before. It may have been put in the bin since then. */
  async function withFile<T>(name: FileName, work: (id: string) => Promise<{ file: DriveFile; result: T }>): Promise<T> {
    const id = known.get(name)?.id;
    if (id) {
      known.delete(name); // After a problem, the next attempt searches again.
      const { file, result } = await work(id);
      known.set(name, file);
      if (!file.trashed) return result;
    }
    return (await work((await findOrCreate(name)).id)).result;
  }

  async function upload(id: string, content: Buffer, type: string): Promise<DriveFile> {
    const path = `/upload/drive/v3/files/${id}`;
    if (content.length <= ONE_STEP) {
      return send({ method: 'PATCH', path, query: { uploadType: 'media', fields: FIELDS }, body: content, type, timeout: LONG }, asFile);
    }
    const start = { method: 'PATCH', path, query: { uploadType: 'resumable', fields: FIELDS }, body: '{}' };
    const place = await send(start, async (response) => response.headers.get('location') ?? '');
    if (!place.startsWith(`${addresses.api}/`)) throw new ServiceError('drive', 'data', 'no place for the upload');
    const init = { method: 'PUT', headers: { 'content-type': type }, body: content as BodyInit };
    return request({ service: 'drive', url: new URL(place), init, fetch, wait, read: asFile, judge: judgeAccess, timeout: LONG });
  }

  const versionOf = (file: DriveFile | undefined) => (Number(file?.size ?? 0) > 0 ? file?.headRevisionId : undefined);

  const asNotes = async (response: Response): Promise<{ file: DriveFile; result: Notes }> => {
    const file = await asFile(response);
    const time = Date.parse(response.headers.get('date') ?? '');
    return { file, result: { notes: file.appProperties ?? {}, time: Number.isNaN(time) ? now() : new Date(time) } };
  };

  return {
    async versions() {
      await find('');
      const found = (Object.keys(TYPES) as FileName[]).map((name) => [name, versionOf(known.get(name))]);
      return Object.fromEntries(found.filter(([, version]) => version !== undefined)) as Awaited<ReturnType<DriveFiles['versions']>>;
    },
    async read(name) {
      const file = await find(name);
      const version = versionOf(file);
      if (!file || version === undefined) return null;
      const read = async (response: Response) => Buffer.from(await response.arrayBuffer());
      return { content: await send({ path: `/drive/v3/files/${file.id}`, query: { alt: 'media' }, timeout: LONG }, read), version };
    },
    async write(name, content) {
      const file = await withFile(name, async (id) => {
        const sent = await upload(id, content, TYPES[name]);
        return { file: sent, result: sent };
      });
      const version = versionOf(file);
      if (file.md5Checksum !== createHash('md5').update(content).digest('hex') || version === undefined) {
        throw new ServiceError('drive', 'data', 'the checksum of the uploaded file differs');
      }
      return { version };
    },
    notes: (name) => withFile(name, (id) => send({ path: `/drive/v3/files/${id}`, query: { fields: FIELDS } }, asNotes)),
    note(name, notes) {
      const body = JSON.stringify({ appProperties: notes });
      return withFile(name, (id) => send({ method: 'PATCH', path: `/drive/v3/files/${id}`, query: { fields: FIELDS }, body }, asNotes));
    },
  };
}
