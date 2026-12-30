import { isInUse, type Marker } from '../domain/cloud.ts';
import type { DriveFiles, Notes } from './files.ts';

export interface InUseMarker {
  /** Marks this computer as the one that uses MovieFinder, or tells which other one does. */
  claim(): Promise<Marker | null>;
  takeOver(): Promise<void>;
  /** This computer no longer uses MovieFinder. */
  release(): Promise<void>;
  /** Stops renewing, without telling Google. */
  stop(): void;
}

interface Options {
  files: Pick<DriveFiles, 'notes' | 'note'>;
  me: { computer: string; name: string };
  onLost(to: Marker): void;
  log(line: string): void;
  /** In milliseconds. */
  renewEvery?: number;
}

const FILE = 'in-use.json';
const LONGEST_NAME = 100; // Google allows 124 bytes for a note with its name.

function toMarker({ notes: { computer, name = 'another computer', renewed } }: Notes): Marker | null {
  return computer && renewed ? { computer, name, renewed } : null;
}

/** Kept in the notes of a file, because a new content each minute would leave thousands of old versions. */
export function createMarker({ files, me, onLost, log, renewEvery = 60_000 }: Options): InUseMarker {
  const name = Buffer.from(me.name).subarray(0, LONGEST_NAME).toString('utf8').replace(/\uFFFD$/, '');
  let timer: NodeJS.Timeout | undefined;

  function stop(): void {
    clearInterval(timer);
    timer = undefined;
  }

  /** Google's clock counts, because those of two Macs can differ. */
  const sign = (time: Date) => files.note(FILE, { computer: me.computer, name, renewed: time.toISOString() });

  async function renew(): Promise<void> {
    const notes = await files.notes(FILE);
    if (!timer) return;
    const marker = toMarker(notes);
    if (!marker || !isInUse(marker, me.computer, notes.time)) return void (await sign(notes.time));
    stop();
    onLost(marker);
  }

  function keepRenewing(): void {
    stop();
    timer = setInterval(() => void renew().catch((error: Error) => log(`The marker could not be renewed: ${error.message}`)), renewEvery);
    timer.unref();
  }

  return {
    async claim() {
      const notes = await files.notes(FILE);
      const marker = toMarker(notes);
      if (isInUse(marker, me.computer, notes.time)) return marker;
      await sign(notes.time);
      keepRenewing();
      return null;
    },
    async takeOver() {
      const { time } = await files.notes(FILE);
      await sign(time);
      keepRenewing();
    },
    async release() {
      if (!timer) return;
      stop();
      const marker = toMarker(await files.notes(FILE));
      if (marker?.computer === me.computer) await files.note(FILE, { computer: null, name: null, renewed: null });
    },
    stop,
  };
}
