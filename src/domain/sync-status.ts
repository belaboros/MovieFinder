import type { Reason, ServiceId } from './request.ts';

/** "scores": the list came from Google Drive, and only the scores are missing. */
export type Job = 'download' | 'refresh' | 'scores';
export type Step = 'included' | 'store' | 'changes' | 'scores';

/** What the window shows about the movie data. */
export interface SyncStatus {
  /** "empty": nothing downloaded yet. "stopped": the last job ended early, see `error`. */
  state: 'empty' | 'running' | 'ready' | 'stopped';
  /** The country of the visible list. */
  country: string | null;
  /** A download for another country has started and is not finished. */
  loadingCountry: string | null;
  job: Job | null;
  step: Step | null;
  read: number;
  lastRefresh: string | null;
  /** The last refresh is too old, so everything has to be downloaded again. */
  tooOld: boolean;
  /** There is a saved position from which a download can go on. */
  canContinue: boolean;
  /** The next refresh has to download everything from the beginning. */
  needsFullDownload: boolean;
  requestsLeft: number;
  incomplete: boolean;
  scoresExpired: boolean;
  /** Some or all scores could not be read in the last job. */
  scoresMissing: boolean;
  newTitles: number;
  /** Changes whenever the list of titles changed, so that the window reads it again. */
  listVersion: number;
  error: { reason: Reason; service: ServiceId; text: string } | null;
}
