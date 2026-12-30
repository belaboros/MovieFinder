import { createHash } from 'node:crypto';
import { gunzipSync, gzipSync } from 'node:zlib';
import { readCatalogueCopy, type CatalogueCopy } from '../domain/cloud.ts';
import { NewerVersion, readMyData, type MyData } from '../domain/my-data.ts';

export const DAMAGED = 'The copy of your data in Google Drive is damaged. Your data on this Mac is safe. You can replace the copy in Preferences';

/** Data that only partly makes sense is not merged, because writing it back would lose the rest. */
export function unpackMyData(content: Buffer): MyData {
  try {
    const { data, isDamaged } = readMyData(content.toString('utf8'));
    if (!isDamaged) return data;
  } catch (error) {
    if (error instanceof NewerVersion) throw error;
  }
  throw new Error(DAMAGED);
}
export const packMyData = (data: MyData) => Buffer.from(JSON.stringify(data, null, 1));

/** Equal for equal data. */
export const keyOf = (data: MyData) => createHash('sha256').update(JSON.stringify(data)).digest('hex');

/** A new Mac has nothing to say. */
export const isEmpty = ({ entries, preferencesChanged, country }: MyData) => !entries.length && !preferencesChanged && !country;

const LARGEST = 200 * 1024 * 1024;
export const unpackCatalogue = (content: Buffer, now: Date) =>
  readCatalogueCopy(gunzipSync(content, { maxOutputLength: LARGEST }).toString('utf8'), now);
export const packCatalogue = (copy: CatalogueCopy) => gzipSync(JSON.stringify(copy));

/** Tells which list is in Drive, without reading it. */
export interface ListKey {
  country: string;
  refreshed: string;
}
export const writeListKey = ({ country, refreshed }: ListKey) => `${country} ${refreshed}`;
export function readListKey(text: string | null): ListKey | null {
  const [country, refreshed] = text?.split(' ') ?? [];
  return country && refreshed ? { country, refreshed } : null;
}
