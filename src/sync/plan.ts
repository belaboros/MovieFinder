import type { SyncState } from '../domain/services.ts';
import type { Step } from '../domain/sync-status.ts';

/** A job is a list of phases. The number of the running phase is saved, so the job can continue later. */
export type Phase =
  | { do: 'titles'; step: Step; offer: 'included' | 'store' }
  | { do: 'changes'; step: Step; type: 'new' | 'removed' }
  | { do: 'scores'; step: Step; of: ('staging' | 'titles')[] }
  | { do: 'publish'; step: Step; mode: 'add' | 'replace'; markNew: boolean; last: boolean }
  | { do: 'end'; step: Step };

const readIncluded: Phase = { do: 'titles', step: 'included', offer: 'included' };
const readStore: Phase = { do: 'titles', step: 'store', offer: 'store' };
const readScores: Phase = { do: 'scores', step: 'scores', of: ['staging'] };
/** Also asks for titles that are visible already, in case their scores could not be read before. */
const readAllScores: Phase = { do: 'scores', step: 'scores', of: ['titles', 'staging'] };

/** Shows the included titles as soon as possible, because a full download takes a while. */
const FIRST_DOWNLOAD: Phase[] = [
  readIncluded,
  readScores,
  { do: 'publish', step: 'included', mode: 'add', markNew: false, last: false },
  readStore,
  readAllScores,
  { do: 'publish', step: 'store', mode: 'add', markNew: false, last: true },
];

/** Keeps the old list visible until the new one is complete. */
const DOWNLOAD_AGAIN: Phase[] = [
  readIncluded,
  readStore,
  readScores,
  { do: 'publish', step: 'store', mode: 'replace', markNew: true, last: true },
];

const REFRESH: Phase[] = [
  { do: 'changes', step: 'changes', type: 'new' },
  { do: 'changes', step: 'changes', type: 'removed' },
  readAllScores,
  { do: 'publish', step: 'changes', mode: 'add', markNew: true, last: true },
];

const ONLY_SCORES: Phase[] = [
  { do: 'scores', step: 'scores', of: ['titles'] },
  { do: 'end', step: 'scores' },
];

export function planFor(state: SyncState): Phase[] {
  if (state.job === 'refresh') return REFRESH;
  if (state.job === 'scores') return ONLY_SCORES;
  return state.replace ? DOWNLOAD_AGAIN : FIRST_DOWNLOAD;
}

const DAY = 24 * 60 * 60 * 1000;
const LOOKS_BACK = 31 * DAY; // The catalogue lists changes of the last 31 days only.

export const isTooOld = (time: string | null, now: Date) =>
  time !== null && now.getTime() - Date.parse(time) > LOOKS_BACK;

/** One day of overlap, so that nothing between two refreshes is missed. */
export function changesFrom(lastRefresh: string, now: Date): Date {
  const longAgo = now.getTime() - LOOKS_BACK + 60_000;
  const from = Date.parse(lastRefresh) - DAY;
  return new Date(from > now.getTime() ? longAgo : Math.max(from, longAgo)); // A time in the future says nothing.
}

/** More than 5% unreadable titles means that the service changed its format. */
export function tooManySkipped({ read, skipped }: Pick<SyncState, 'read' | 'skipped'>, atTheEnd: boolean): boolean {
  const all = read + skipped;
  return (atTheEnd || all >= 100) && skipped > all * 0.05;
}

/** An empty or much smaller list is a fault of the service, not news. Another country may well have a smaller one. */
export function looksWrong({ staging, titles }: { staging: number; titles: number }, read: number, mayShrink: boolean) {
  return read === 0 || (!mayShrink && staging < titles / 2);
}
