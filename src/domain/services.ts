import type { CatalogueCopy, CloudState } from './cloud.ts';
import type { Entry } from './entry.ts';
import type { MyData } from './my-data.ts';
import type { Preferences } from './preferences.ts';
import type { Reason, ServiceId, ServiceName } from './request.ts';
import type { Job, Step, SyncStatus } from './sync-status.ts';
import type { ListedTitle } from './title-list.ts';
import type { Kind, Title, TitleScores } from './title.ts';

/** One page of an answer. `next` is the position of the following page. */
export interface Page<T> {
  items: T[];
  /** What could not be read, with the id when that is known. */
  skipped: { id: string | null; problem: string }[];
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

/** Whether a service can be used. It never contains the key itself. */
export interface ServiceCheck {
  found: boolean;
  connected: boolean;
  error: string | null;
}

export const LARGEST_BATCH = 200;
export interface ScoreService {
  checkKey(): Promise<void>;
  /** At most `LARGEST_BATCH` titles of one kind. */
  scores(kind: Kind, tmdbIds: number[]): Promise<TitleScores[]>;
}

export interface Secrets {
  read(service: ServiceName): Promise<string | null>;
  save(service: ServiceName, key: string): Promise<void>;
  remove(service: ServiceName): Promise<void>;
}

/** Where the movie data stands. It survives an exit or a crash. */
export interface SyncState {
  country: string | null;
  /** When the country was chosen. The store keeps it. */
  countryChanged: string | null;
  /** The country that another Mac has chosen later. */
  countryElsewhere: { country: string; changed: string | null } | null;
  cloud: CloudState;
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
  /** Pages read by this job. */
  pages: number;
  /** `read` and `skipped` when the phase began, in case it has to start again. */
  phaseStart: { read: number; skipped: number };
  /** The service refused a position, so the phase was started again. That happens once per job. */
  restarted: boolean;
  newTitles: number;
  /** The country of the visible list. A download for another country may be running. */
  listCountry: string | null;
  /** The finished download replaces the old list, instead of adding to it. */
  replace: boolean;
  /** Why the last job ended early, and when. */
  stopped: { reason: Reason; service: ServiceId; at: string } | null;
}

/** Nothing to go on with. */
export const NO_JOB = { job: null, step: null, phase: 0, cursor: null } satisfies Partial<SyncState>;

export interface TitleDetails {
  name: string;
  overview: string;
  poster: string | null;
  imdbId: string | null;
  rottenTomatoes: string | null;
}

export interface Store {
  state(): SyncState;
  saveState(change: Partial<SyncState>): void;
  /** Keeps titles aside, and saves the position in the same transaction. */
  savePage(titles: Title[], change: Partial<SyncState>, unreadable?: string[]): void;
  /** Makes the titles that were kept aside visible, all at once. "replace" also marks the others as gone, except the unreadable ones. */
  publish(mode: 'add' | 'replace', options: { markNew: boolean; state?: Partial<SyncState> }): { added: number };
  /** Forgets what an earlier job had kept aside, and starts with the given position. */
  startJob(state: Partial<SyncState>): void;
  counts(): { staging: number; titles: number };
  tmdbIds(kind: Kind, from: 'staging' | 'titles'): number[];
  saveScores(scores: TitleScores[]): void;
  removeExpiredScores(): number;
  hasScores(): boolean;
  /** All titles on offer in alphabetical order, and those that are gone but on one of the user's lists. */
  list(): ListedTitle[];
  title(id: string): TitleDetails | null;
  entry(id: string): Entry;
  /** Throws for an unknown title. */
  saveEntry(id: string, entry: Entry): void;
  preferences(): Preferences;
  savePreferences(preferences: Preferences): void;
  myData(): MyData;
  /** Takes over my data from elsewhere, with its times. "keepOld" first writes the old data to a file of its own. */
  setMyData(data: MyData, options?: { keepOld: boolean }): void;
  /** Nothing while there is no complete list. */
  exportCatalogue(): CatalogueCopy | null;
  /** Replaces the list, all at once. The scores are missing afterwards. */
  importCatalogue(copy: CatalogueCopy): void;
  countRequest(service: ServiceId): void;
  requestsThisMonth(service: ServiceId): number;
  saveKeywordCounts(counts: Record<string, number>): void;
  close(): void;
}

/** Runs downloads and refreshes. There is never more than one at a time. */
export interface Sync {
  status(): SyncStatus;
  /** Downloads everything for a country, or continues when that was interrupted. */
  start(country: string): void;
  /** Gets only the changes. Downloads everything when there is no complete or recent list. */
  refresh(): void;
  /** Continues an interrupted download. Does nothing when there is none, or when no requests are left. */
  resume(): void;
  /** Shows a list that was downloaded elsewhere, and gets only the scores. Refuses while something runs. */
  adopt(copy: CatalogueCopy): boolean;
  /** Gets only the scores of the visible list again. */
  renewScores(): void;
  /** Removes scores that are too old to keep. */
  tidyUp(): void;
  /** Resolves when nothing is running. */
  idle(): Promise<void>;
  /** Ends the running job after the current request. It can be continued later. */
  stop(): Promise<void>;
}
