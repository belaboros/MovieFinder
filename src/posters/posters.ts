import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const HOST = 'cdn.movieofthenight.com';
const TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/avif'];
const LARGEST = 2 * 1024 * 1024;
const LIMIT = 300 * 1024 * 1024;
const AT_ONCE = 6;
const TRY_AGAIN_AFTER = 10 * 60 * 1000;
const TIMEOUT = 30_000;

export interface Poster {
  type: string;
  data: Uint8Array<ArrayBuffer>;
}

export interface Posters {
  /** The poster from the disk or, the first time, from the network. Nothing when there is none. */
  get(titleId: string): Promise<Poster | null>;
  /** The poster has left the view. It is not downloaded any more, unless that has begun. */
  skip(titleId: string): void;
}

interface Options {
  folder: string;
  addressOf(titleId: string): string | null;
  fetch(address: string, init: RequestInit): Promise<Response>;
  now(): Date;
  /** Another origin than the real one. For tests. */
  origin?: string | undefined;
  /** The most that the folder may hold, in bytes. */
  limit?: number;
}

/** Lets a few run at a time, the newest first. One that is cancelled while it waits never runs. */
function createQueue(places: number) {
  const waiting: (() => void)[] = [];
  let running = 0;
  return async function run<T>(signal: AbortSignal, work: () => Promise<T>): Promise<T | null> {
    if (running >= places) await new Promise<void>((go) => waiting.push(go));
    else running++;
    try {
      return signal.aborted ? null : await work();
    } finally {
      const next = waiting.pop();
      if (next) next();
      else running--;
    }
  };
}

async function readBody(response: Response): Promise<Uint8Array<ArrayBuffer> | null> {
  if (Number(response.headers.get('content-length') ?? 0) > LARGEST) return null;
  const parts: Uint8Array[] = [];
  let size = 0;
  for await (const part of response.body ?? []) {
    size += part.length;
    if (size > LARGEST) return null; // The length in the header is only a promise.
    parts.push(part);
  }
  return size ? new Uint8Array(Buffer.concat(parts)) : null;
}

/** The posters on the disk. Each file starts with its type and a line break. */
function createFolder(folder: string, limit: number) {
  mkdirSync(folder, { recursive: true });
  const pathOf = (titleId: string) => join(folder, createHash('sha256').update(titleId).digest('hex'));
  const sizeOf = (path: string) => statSync(path, { throwIfNoEntry: false })?.size ?? 0;
  let used = readdirSync(folder).reduce((sum, name) => sum + sizeOf(join(folder, name)), 0);

  function makeRoom(): void {
    const files = readdirSync(folder).map((name) => {
      const path = join(folder, name);
      const { size, mtimeMs } = statSync(path);
      return { path, size, mtimeMs };
    });
    used = files.reduce((sum, file) => sum + file.size, 0);
    for (const { path, size } of files.sort((a, b) => a.mtimeMs - b.mtimeMs)) {
      if (used <= limit * 0.9) return;
      rmSync(path, { force: true });
      used -= size;
    }
  }

  return {
    read(titleId: string, time: Date): Poster | null {
      const path = pathOf(titleId);
      try {
        const file = readFileSync(path);
        const end = file.indexOf('\n');
        const type = file.subarray(0, end).toString();
        utimesSync(path, time, time); // The time tells which posters were not used for long.
        return TYPES.includes(type) ? { type, data: new Uint8Array(file.subarray(end + 1)) } : null;
      } catch {
        return null;
      }
    },
    save(titleId: string, { type, data }: Poster, time: Date): void {
      const path = pathOf(titleId);
      writeFileSync(`${path}.new`, Buffer.concat([Buffer.from(`${type}\n`), data]));
      renameSync(`${path}.new`, path);
      utimesSync(path, time, time);
      used += sizeOf(path);
      if (used > limit) makeRoom();
    },
  };
}

/** Downloads posters when they are needed, and keeps them on the disk. */
export function createPosters({ folder, addressOf, fetch, now, origin = `https://${HOST}`, limit = LIMIT }: Options): Posters {
  const files = createFolder(folder, limit);
  const queue = createQueue(AT_ONCE);
  const failed = new Map<string, number>();
  const underWay = new Map<string, Promise<Poster | null>>();
  const wanted = new Map<string, AbortController>();

  function soundAddress(titleId: string): string | null {
    const address = addressOf(titleId);
    return address && URL.canParse(address) && new URL(address).origin === origin ? address : null;
  }

  async function download(address: string): Promise<Poster | null> {
    const response = await fetch(address, { redirect: 'error', signal: AbortSignal.timeout(TIMEOUT) });
    const type = response.headers.get('content-type')?.split(';')[0]?.trim() ?? '';
    if (!response.ok || !TYPES.includes(type)) return null;
    const data = await readBody(response);
    return data && { type, data };
  }

  /** Once started, a download is finished even when its card has left the view. It is probably seen again. */
  async function load(titleId: string, address: string): Promise<Poster | null> {
    const poster = await download(address).catch(() => null);
    if (!poster) {
      failed.set(titleId, now().getTime());
      return null;
    }
    failed.delete(titleId);
    try {
      files.save(titleId, poster, now());
    } catch {
      // For example when the disk is full. The poster can still be shown.
    }
    return poster;
  }

  function loadOnce(titleId: string, address: string): Promise<Poster | null> {
    const known = underWay.get(titleId);
    if (known) return known;
    const loading = load(titleId, address).finally(() => underWay.delete(titleId));
    underWay.set(titleId, loading);
    return loading;
  }

  const failedJustNow = (titleId: string) => now().getTime() - (failed.get(titleId) ?? -Infinity) < TRY_AGAIN_AFTER;

  return {
    async get(titleId) {
      const kept = files.read(titleId, now());
      if (kept) return kept;
      const address = soundAddress(titleId);
      if (!address || failedJustNow(titleId)) return null;
      const control = wanted.get(titleId) ?? new AbortController();
      wanted.set(titleId, control);
      const poster = queue(control.signal, async () => files.read(titleId, now()) ?? loadOnce(titleId, address));
      return poster.finally(() => wanted.get(titleId) === control && wanted.delete(titleId));
    },
    skip(titleId) {
      wanted.get(titleId)?.abort();
      wanted.delete(titleId);
    },
  };
}
