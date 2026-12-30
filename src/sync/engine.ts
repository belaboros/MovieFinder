import { describeProblem, ServiceError, type Reason } from '../domain/request.ts';
import { LARGEST_BATCH, type Catalogue, type Page, type ScoreService, type Store, type Sync, type SyncState } from '../domain/services.ts';
import type { SyncStatus } from '../domain/sync-status.ts';
import type { Kind, Title } from '../domain/title.ts';
import { changesFrom, isTooOld, looksWrong, planFor, tooManySkipped, type Phase } from './plan.ts';

export const REQUESTS_PER_MONTH = 1000;

interface Options {
  catalogue: Catalogue;
  scores: ScoreService;
  store: Store;
  now(): Date;
  onStatus(status: SyncStatus): void;
  log(line: string): void;
}

type ReadingPhase = Phase & { do: 'titles' | 'changes' };

/** After these problems, a download may go on by itself. The others need the user, or cost requests without a result. */
const PASSES_BY_ITSELF: Reason[] = ['offline', 'busy', 'limit'];
const NO_JOB: Partial<SyncState> = { job: null, step: null, phase: 0, cursor: null };

export function createSync({ catalogue, scores, store, now, onStatus, log }: Options): Sync {
  let running: Promise<void> | null = null;
  let stopping = false;
  let listVersion = 1;

  const isForAnotherCountry = ({ country, listCountry }: SyncState) => listCountry !== null && listCountry !== country;
  const canContinue = (state: SyncState) => state.job === 'download' && !isTooOld(state.jobStarted, now());

  function describeState(state: SyncState): SyncStatus['state'] {
    if (running) return 'running';
    if (state.job || (state.stopped && state.stopped.service === 'catalogue')) return 'stopped';
    return state.lastRefresh ? 'ready' : 'empty';
  }

  function describeCountry(state: SyncState): Pick<SyncStatus, 'country' | 'loadingCountry'> {
    const loading = state.job === 'download' && isForAnotherCountry(state);
    return { country: state.listCountry ?? state.country, loadingCountry: loading ? state.country : null };
  }

  function status(): SyncStatus {
    const state = store.state();
    const { job, step, read, lastRefresh, incomplete, newTitles, stopped } = state;
    const tooOld = isTooOld(lastRefresh, now());
    return {
      state: describeState(state),
      ...describeCountry(state),
      job: running ? job : null,
      step: running ? step : null,
      read,
      lastRefresh,
      tooOld,
      canContinue: canContinue(state),
      needsFullDownload: !canContinue(state) && (lastRefresh === null || tooOld),
      requestsLeft: Math.max(0, REQUESTS_PER_MONTH - store.requestsThisMonth('catalogue')),
      incomplete,
      scoresExpired: lastRefresh !== null && !store.hasScores(),
      scoresMissing: !running && stopped?.service === 'scores',
      newTitles,
      listVersion,
      error: stopped && { reason: stopped.reason, service: stopped.service, text: describeProblem(stopped.service, stopped.reason) },
    };
  }
  const tell = () => onStatus(status());

  function remember(error: ServiceError): void {
    const { job, step, phase, pages } = store.state();
    log(`${error.message} [${error.detail}] during ${job}, step ${step} (phase ${phase}), after ${pages} pages`);
    store.saveState({ stopped: { reason: error.reason, service: error.service, at: now().toISOString() } });
  }

  function readPage(phase: ReadingPhase, state: SyncState): Promise<Page<Title>> {
    const country = state.country ?? '';
    if (phase.do === 'titles') return catalogue.titles(country, phase.offer, state.cursor);
    return catalogue.changes(country, phase.type, changesFrom(state.lastRefresh ?? '', now()), state.cursor);
  }

  function checkPosition(page: Page<Title>, { cursor, pages }: SyncState): void {
    if (page.next !== null && page.next === cursor) throw new ServiceError('catalogue', 'data', 'the same position came twice');
    if (pages >= REQUESTS_PER_MONTH) throw new ServiceError('catalogue', 'data', 'the list does not end');
  }

  /** Returns true when the phase is finished. */
  async function readTitles(phase: ReadingPhase): Promise<boolean> {
    const state = store.state();
    const page = await readPage(phase, state);
    checkPosition(page, state);
    for (const { id, problem } of page.skipped) log(`Title ${id ?? 'without id'} could not be read: ${problem}`);
    const count = { read: state.read + page.items.length, skipped: state.skipped + page.skipped.length };
    if (tooManySkipped(count, false)) throw new ServiceError('catalogue', 'data', `${count.skipped} titles could not be read`);
    const finished = page.next === null;
    const position = finished ? { phase: state.phase + 1, cursor: null } : { cursor: page.next };
    const unreadable = page.skipped.flatMap(({ id }) => (id === null ? [] : [id]));
    store.savePage(page.items, { ...count, ...position, pages: state.pages + 1 }, unreadable);
    return finished;
  }

  function batches(from: ('staging' | 'titles')[]): { kind: Kind; ids: number[] }[] {
    return (['movie', 'series'] as const).flatMap((kind) => {
      const ids = [...new Set(from.flatMap((table) => store.tmdbIds(kind, table)))];
      const starts = Array.from({ length: Math.ceil(ids.length / LARGEST_BATCH) }, (_, i) => i * LARGEST_BATCH);
      return starts.map((start) => ({ kind, ids: ids.slice(start, start + LARGEST_BATCH) }));
    });
  }

  /** Without scores the titles are still useful, so a problem with the scores does not stop a job. */
  async function readScores(phase: Phase & { do: 'scores' }): Promise<boolean> {
    const { cursor, stopped } = store.state();
    const keyProblem = stopped?.service === 'scores' && ['key', 'keychain'].includes(stopped.reason);
    if (keyProblem) return true;
    const number = Number(cursor ?? 0);
    const batch = batches(phase.of)[number];
    if (!batch) {
      if (stopped?.service === 'scores') store.saveState({ stopped: null });
      return true;
    }
    try {
      store.saveScores(await scores.scores(batch.kind, batch.ids));
    } catch (error) {
      if (!(error instanceof ServiceError)) throw error;
      remember(error);
      return true;
    }
    store.saveState({ cursor: String(number + 1) });
    return false;
  }

  function checkResult({ mode, last }: Phase & { do: 'publish' }): void {
    const state = store.state();
    const { job, read, skipped } = state;
    const mayShrink = mode === 'add' || isForAnotherCountry(state);
    const problem =
      (tooManySkipped({ read, skipped }, true) && `${skipped} of ${read + skipped} titles could not be read`) ||
      (last && job === 'download' && looksWrong(store.counts(), read, mayShrink) && `only ${store.counts().staging} titles arrived`);
    if (!problem) return;
    const error = new ServiceError('catalogue', 'data', problem);
    remember(error);
    store.saveState(NO_JOB); // Going on from here would only end here again.
    throw error;
  }

  function publish(phase: Phase & { do: 'publish' }): boolean {
    checkResult(phase);
    const state = store.state();
    const { job, read, skipped, pages, jobStarted, country } = state;
    const { mode, last } = phase;
    const markNew = phase.markNew && !isForAnotherCountry(state); // Otherwise most titles would be new.
    const finished = { ...NO_JOB, lastRefresh: jobStarted, incomplete: false };
    const stored = store.counts().staging;
    const { added } = store.publish(mode, { markNew, state: { listCountry: country, ...(last ? finished : {}) } });
    store.saveState({ newTitles: markNew ? added : 0 });
    if (last) log(`Finished the ${job}: ${read} titles on ${pages} pages, ${stored} different ones, ${added} added, ${skipped} titles could not be read`);
    listVersion++;
    return true;
  }

  function end(): boolean {
    store.saveState(NO_JOB);
    listVersion++;
    return true;
  }

  function runPart(phase: Phase): Promise<boolean> | boolean {
    if (phase.do === 'publish') return publish(phase);
    if (phase.do === 'end') return end();
    return phase.do === 'scores' ? readScores(phase) : readTitles(phase);
  }

  /** Tries a refused position once more. If it is still refused, the phase starts again, once per job. */
  function recover(error: unknown, refusals: number): void {
    if (!(error instanceof ServiceError) || error.reason !== 'cursor') throw error;
    if (refusals < 2) return;
    const { restarted, phaseStart } = store.state();
    if (restarted) throw error;
    log(`The position was refused, so this step starts again [${error.detail}]`);
    store.saveState({ ...phaseStart, cursor: null, restarted: true });
  }

  async function runPhase(phase: Phase): Promise<void> {
    let refusals = 0;
    for (let finished = false; !finished && !stopping; ) {
      try {
        finished = await runPart(phase);
        refusals = 0;
      } catch (error) {
        recover(error, ++refusals);
      }
      if (!finished) tell();
    }
  }

  function enter(phase: Phase, index: number): void {
    const { cursor, read, skipped } = store.state();
    store.saveState({ step: phase.step, phase: index, ...(cursor === null ? { phaseStart: { read, skipped } } : {}) });
    tell();
  }

  async function runJob(): Promise<void> {
    const plan = planFor(store.state());
    for (let index = store.state().phase; index < plan.length && !stopping; index++) {
      const phase = plan[index]!;
      enter(phase, index);
      await runPhase(phase);
      if (!stopping && store.state().job) store.saveState({ phase: index + 1, cursor: null });
    }
  }

  /** Keeps the position of a download, whatever happened. Only a refresh starts over, because it is short. */
  function giveUp(error: unknown): void {
    if (stopping || !store.state().job) return;
    if (error instanceof ServiceError) remember(error);
    else remember(new ServiceError('catalogue', 'internal', error instanceof Error ? error.message : String(error)));
    if (store.state().job === 'refresh') store.saveState(NO_JOB);
  }

  function run(): void {
    if (running) return;
    stopping = false;
    running = runJob()
      .catch(giveUp)
      // For example when the disk is full. The next start continues from the last saved page.
      .catch((error: Error) => log(`The problem could not be saved: ${error.message}`))
      .finally(() => {
        running = null;
        if (!stopping) tell();
      });
    tell();
  }

  function begin(change: Partial<SyncState>): void {
    log(`Starting: ${change.job} for ${change.country ?? store.state().country}`);
    store.startJob({
      step: null,
      phase: 0,
      cursor: null,
      read: 0,
      skipped: 0,
      pages: 0,
      restarted: false,
      newTitles: 0,
      stopped: null,
      jobStarted: now().toISOString(),
      ...change,
    });
    run();
  }

  function goOn(change: Partial<SyncState> = {}): void {
    const { country, job, phase, pages } = store.state();
    log(`Continuing the ${job} for ${country} at phase ${phase}, after ${pages} pages`);
    store.saveState({ stopped: null, ...change });
    run();
  }

  /** The old list is still there, so going back to it needs no download. */
  function keepList(country: string): void {
    log(`Going back to the list for ${country}`);
    store.saveState({ ...NO_JOB, country, stopped: null });
    tell();
  }

  function start(country: string): void {
    const state = store.state();
    if (running) return;
    // The user asked for it, so a refused position may be given one more chance.
    if (canContinue(state) && state.country === country) return goOn({ restarted: false });
    if (isForAnotherCountry(state) && state.listCountry === country) return keepList(country);
    download(country);
  }

  function download(country: string): void {
    const hasList = store.counts().titles > 0;
    begin({ country, job: 'download', replace: hasList, incomplete: store.state().incomplete || !hasList });
  }

  function renewScores(): void {
    const { listCountry, job, newTitles } = store.state();
    if (!running && listCountry && (!job || job === 'scores')) begin({ job: 'scores', newTitles });
  }

  function mayGoOn({ stopped }: SyncState): boolean {
    if (!stopped || stopped.service === 'scores') return true;
    if (stopped.reason !== 'limit') return PASSES_BY_ITSELF.includes(stopped.reason);
    return !stopped.at.startsWith(now().toISOString().slice(0, 7)); // The free requests are counted per month.
  }

  return {
    status,
    start,
    refresh() {
      const state = store.state();
      if (running || !state.country) return;
      if (canContinue(state)) return start(state.country);
      const country = state.listCountry ?? state.country;
      if (!state.lastRefresh || isTooOld(state.lastRefresh, now())) download(country);
      else begin({ country, job: 'refresh', replace: false });
    },
    resume() {
      const state = store.state();
      if (!running && state.job === 'scores') return goOn();
      if (running || state.job !== 'download' || !state.country || !mayGoOn(state)) return;
      if (canContinue(state)) goOn();
      else start(state.country);
    },
    adopt(copy) {
      if (running) return false;
      store.importCatalogue(copy);
      listVersion++;
      renewScores();
      return true;
    },
    renewScores,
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
