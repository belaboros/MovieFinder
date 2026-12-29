import type { ServiceId } from './request.ts';
import type { Job, Step } from './sync-status.ts';
import type { Kind, Title, TitleRow, TitleScores } from './title.ts';

/** One page of an answer. `next` is the position of the following page. */
export interface Page<T> {
  items: T[];
  /** Titles that could not be read. */
  skipped: number;
  next: string | null;
}

export interface Country {
  code: string;
  name: string;
}

export interface Catalogue {
  checkKey(): Promise<void>;
  countries(): Promise<Country[]>;
  titles(country: string, offer: 'included' | 'store', cursor: string | null): Promise<Page<Title>>;
  changes(country: string, type: 'new' | 'removed', from: Date, cursor: string | null): Promise<Page<Title>>;
}

export const LARGEST_BATCH = 200;
export interface ScoreService {
  checkKey(): Promise<void>;
  /** At most `LARGEST_BATCH` titles of one kind. */
  scores(kind: Kind, tmdbIds: number[]): Promise<TitleScores[]>;
}

export interface Secrets {
  read(service: ServiceId): Promise<string | null>;
  save(service: ServiceId, key: string): Promise<void>;
}

/** Where the movie data stands. It survives an exit or a crash. */
export interface SyncState {
  country: string | null;
  job: Job | null;
  step: Step | null;
  /** Which part of the job is running, and the saved position in it. */
  phase: number;
  cursor: string | null;
  jobStarted: string | null;
  lastRefresh: string | null;
  incomplete: boolean;
  read: number;
  skipped: number;
  newTitles: number;
}

export interface Store {
  state(): SyncState;
  saveState(change: Partial<SyncState>): void;
  /** Keeps titles aside, and saves the position in the same transaction. */
  savePage(titles: Title[], change: Partial<SyncState>): void;
  /** Makes the titles that were kept aside visible, all at once. "replace" also marks the others as gone. */
  publish(mode: 'add' | 'replace', options: { markNew: boolean; state?: Partial<SyncState> }): { added: number };
  /** Forgets what an earlier job had kept aside, and starts with the given position. */
  startJob(state: Partial<SyncState>): void;
  tmdbIds(kind: Kind, from: 'staging' | 'titles'): number[];
  saveScores(scores: TitleScores[]): void;
  removeExpiredScores(): number;
  hasScores(): boolean;
  rows(): TitleRow[];
  countRequest(service: ServiceId): void;
  requestsThisMonth(service: ServiceId): number;
  saveKeywordCounts(counts: Record<string, number>): void;
  close(): void;
}
