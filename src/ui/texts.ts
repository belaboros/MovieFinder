import type { Step, SyncStatus } from '../domain/sync-status.ts';

export const count = (n: number, noun: string) => `${n.toLocaleString('en')} ${noun}${n === 1 ? '' : 's'}`;

const startOfDay = (time: Date) => new Date(time.getFullYear(), time.getMonth(), time.getDate()).getTime();

export function sinceRefresh(time: string | null, now: Date): string {
  if (!time) return 'Not downloaded completely yet';
  const days = Math.round((startOfDay(now) - startOfDay(new Date(time))) / (24 * 60 * 60 * 1000));
  if (days <= 0) return 'Refreshed today';
  return days === 1 ? 'Refreshed yesterday' : `Refreshed ${days} days ago`;
}

const STEPS: Record<Step, string> = {
  included: 'Reading titles included with Apple TV',
  store: 'Reading titles to rent or buy',
  changes: 'Reading what changed',
  scores: 'Reading scores',
};
export const stepText = (step: Step | null) => (step ? STEPS[step] : 'Starting');

export const countryName = (code: string) =>
  new Intl.DisplayNames(['en'], { type: 'region' }).of(code.toUpperCase()) ?? code;

/** About how many requests a full download takes, for the store of one country. */
export const FULL_DOWNLOAD = 600;

/** The user has to look at the keys before the job can go on. */
export const needsKey = ({ error }: SyncStatus) => error?.reason === 'key' || error?.reason === 'keychain';
