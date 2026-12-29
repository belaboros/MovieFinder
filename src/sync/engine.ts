import { ServiceError, type Reason } from '../domain/request.ts';
import { LARGEST_BATCH, type Catalogue, type Page, type ScoreService, type Store, type Sync, type SyncState } from '../domain/services.ts';
import type { SyncStatus } from '../domain/sync-status.ts';
import type { Kind, Title } from '../domain/title.ts';
import { changesFrom, isTooOld, planFor, tooManySkipped, type Phase } from './plan.ts';

export const REQUESTS_PER_MONTH = 1000;

interface Options {
  catalogue: Catalogue;
  scores: ScoreService;
  store: Store;
  now(): Date;
  onStatus(status: SyncStatus): void;
  log(line: string): void;
}

/** Without scores the titles are still useful, so these problems do not stop a job. */
const GO_ON_WITHOUT_SCORES: Reason[] = ['key', 'limit', 'data'];

export function createSync({ catalogue, scores, store, now, onStatus, log }: Options): Sync {
  let running: Promise<void> | null = null;
  let stopping = false;
  let listVersion = 1;

  function describeState(state: SyncState): SyncStatus['state'] {
    if (running) return 'running';
    if (state.job) return 'stopped';
    if (state.stopped && state.stopped.service === 'catalogue') return 'stopped';
    return state.lastRefresh ? 'ready' : 'empty';
  }

  function status(): SyncStatus {
    const state = store.state();
    const { country, job, step, read, lastRefresh, incomplete, newTitles, stopped } = state;
    return {
      state: describeState(state),
      country,
      job: running ? job : null,
      step: running ? step : null,
      read,
      lastRefresh,
      tooOld: isTooOld(lastRefresh, now()),
      requestsLeft: Math.max(0, REQUESTS_PER_MONTH - store.requestsThisMonth('catalogue')),
      incomplete,
      scoresExpired: lastRefresh !== null && !store.hasScores(),
      newTitles,
      listVersion,
      error: stopped && { reason: stopped.reason, service: stopped.service, text: new ServiceError(stopped.service, stopped.reason).message },
    };
  }
  const tell = () => onStatus(status());

  function remember(error: ServiceError): void {
    log(error.message);
    store.saveState({ stopped: { reason: error.reason, service: error.service, at: now().toISOString() } });
  }

  function readPage(phase: Phase & { do: 'titles' | 'changes' }, state: SyncState): Promise<Page<Title>> {
    const country = state.country ?? '';
    if (phase.do === 'titles') return catalogue.titles(country, phase.offer, state.cursor);
    return catalogue.changes(country, phase.type, changesFrom(state.lastRefresh ?? '', now()), state.cursor);
  }

  /** Returns true when the phase is finished. */
  async function readTitles(phase: Phase & { do: 'titles' | 'changes' }): Promise<boolean> {
    const state = store.state();
    const page = await readPage(phase, state);
    const count = { read: state.read + page.items.length, skipped: state.skipped + page.skipped };
    if (tooManySkipped(count, false)) throw new ServiceError('catalogue', 'data');
    store.savePage(page.items, { ...count, cursor: page.next });
    return page.next === null;
  }

  function batches(from: ('staging' | 'titles')[]): { kind: Kind; ids: number[] }[] {
    return (['movie', 'series'] as const).flatMap((kind) => {
      const ids = [...new Set(from.flatMap((table) => store.tmdbIds(kind, table)))];
      const starts = Array.from({ length: Math.ceil(ids.length / LARGEST_BATCH) }, (_, i) => i * LARGEST_BATCH);
      return starts.map((start) => ({ kind, ids: ids.slice(start, start + LARGEST_BATCH) }));
    });
  }

  async function readScores(phase: Phase & { do: 'scores' }): Promise<boolean> {
    const { cursor, stopped } = store.state();
    if (stopped?.service === 'scores') return true; // It failed earlier in this job.
    const number = Number(cursor ?? 0);
    const batch = batches(phase.of)[number];
    if (!batch) return true;
    try {
      store.saveScores(await scores.scores(batch.kind, batch.ids));
    } catch (error) {
      if (!(error instanceof ServiceError) || !GO_ON_WITHOUT_SCORES.includes(error.reason)) throw error;
      remember(error);
      return true;
    }
    store.saveState({ cursor: String(number + 1) });
    return false;
  }

  function publish({ mode, markNew, last }: Phase & { do: 'publish' }): boolean {
    const { read, skipped, jobStarted } = store.state();
    if (tooManySkipped({ read, skipped }, true)) throw new ServiceError('catalogue', 'data');
    if (last && skipped) log(`${skipped} titles could not be read`);
    const finished = { job: null, step: null, phase: 0, cursor: null, lastRefresh: jobStarted, incomplete: false };
    const { added } = store.publish(mode, { markNew, state: last ? finished : {} });
    store.saveState({ newTitles: markNew ? added : 0 });
    listVersion++;
    return true;
  }

  function runPart(phase: Phase): Promise<boolean> | boolean {
    if (phase.do === 'publish') return publish(phase);
    return phase.do === 'scores' ? readScores(phase) : readTitles(phase);
  }

  async function runPhase(phase: Phase): Promise<void> {
    let positionRefused = false;
    for (let finished = false; !finished && !stopping; ) {
      try {
        finished = await runPart(phase);
      } catch (error) {
        const again = error instanceof ServiceError && error.reason === 'cursor' && !positionRefused;
        if (!again) throw error;
        positionRefused = true;
        store.saveState({ cursor: null });
      }
      if (!finished) tell();
    }
  }

  async function runJob(): Promise<void> {
    const plan = planFor(store.state());
    for (let index = store.state().phase; index < plan.length && !stopping; index++) {
      const phase = plan[index]!;
      store.saveState({ step: phase.step, phase: index });
      tell();
      await runPhase(phase);
      if (!stopping && store.state().job) store.saveState({ phase: index + 1, cursor: null });
    }
  }

  function giveUp(error: unknown): void {
    if (stopping) return;
    if (!(error instanceof ServiceError)) {
      log(`Unexpected problem: ${error instanceof Error ? error.message : String(error)}`);
      remember(new ServiceError('catalogue', 'data'));
    } else remember(error);
    // An interrupted download can go on later. Unreadable data and refreshes start from the beginning.
    const { job, stopped } = store.state();
    if (job === 'refresh' || stopped?.reason === 'data') store.saveState({ job: null, step: null, phase: 0, cursor: null });
  }

  function run(): void {
    if (running) return;
    stopping = false;
    running = runJob()
      .catch(giveUp)
      .finally(() => {
        running = null;
        if (!stopping) tell();
      });
    tell();
  }

  function begin(change: Partial<SyncState>): void {
    const jobStarted = now().toISOString();
    store.startJob({ step: null, phase: 0, cursor: null, read: 0, skipped: 0, newTitles: 0, stopped: null, jobStarted, ...change });
    run();
  }

  const canContinue = (state: SyncState) => state.job === 'download' && !isTooOld(state.jobStarted, now());

  function goOn(): void {
    store.saveState({ stopped: null });
    run();
  }

  function start(country: string): void {
    const state = store.state();
    if (running) return;
    if (canContinue(state) && state.country === country) return goOn();
    const hasList = store.rows().length > 0;
    begin({ country, job: 'download', replace: hasList, incomplete: state.incomplete || !hasList });
  }

  function isOutOfRequests({ stopped }: SyncState): boolean {
    const thisMonth = now().toISOString().slice(0, 7);
    return stopped?.reason === 'limit' && stopped.service === 'catalogue' && stopped.at.startsWith(thisMonth);
  }

  return {
    status,
    start,
    refresh() {
      const state = store.state();
      if (running || !state.country) return;
      if (!state.lastRefresh || state.job === 'download' || isTooOld(state.lastRefresh, now())) start(state.country);
      else begin({ job: 'refresh', replace: false });
    },
    resume() {
      const state = store.state();
      if (running || state.job !== 'download' || !state.country || isOutOfRequests(state)) return;
      start(state.country);
    },
    tidyUp() {
      if (store.removeExpiredScores() === 0) return;
      listVersion++;
      tell();
    },
    idle: async () => void (await running),
    async stop() {
      stopping = true;
      await running;
    },
  };
}
