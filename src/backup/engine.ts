import { randomUUID } from 'node:crypto';
import type { Backup, CloudState, CloudStatus, DriveFiles, InUseMarker, Loss, Marker, Side, SignIn, Versions } from '../domain/cloud.ts';
import { isAhead, later, mergeMyData, NewerVersion, replaceMyData, type MyData } from '../domain/my-data.ts';
import { describeProblem, ServiceError, type Reason } from '../domain/request.ts';
import type { Store, Sync } from '../domain/services.ts';
import { isEmpty, keyOf, packCatalogue, packMyData, readListKey, unpackCatalogue, unpackMyData, writeListKey } from './content.ts';
import { isApproved, lossOf, NOTHING } from './loss.ts';

const MINE = 'my-data.json';
const LIST = 'catalogue.json.gz';

interface Options {
  signIn: SignIn;
  files: DriveFiles;
  createMarker(options: { me: { computer: string; name: string }; onLost(to: Marker): void }): InUseMarker;
  computerName: string;
  store: Pick<Store, 'state' | 'saveState' | 'myData' | 'setMyData' | 'exportCatalogue'>;
  sync: Pick<Sync, 'adopt'>;
  now(): Date;
  onStatus(status: CloudStatus): void;
  log(line: string): void;
  /** How long to wait after a problem with the network, in milliseconds. */
  retryEvery?: number;
}

/** These problems can end by themselves, so MovieFinder tries again. */
const PASSING: Reason[] = ['offline', 'busy', 'limit'];

const NO_DATA: Omit<MyData, 'preferences'> = { version: 1, country: null, countryChanged: null, preferencesChanged: null, entries: [] };

export function createBackup(options: Options): Backup {
  const { signIn, files, store, sync, now, onStatus, log, retryEvery = 60_000 } = options;
  let connection: CloudStatus['connection'] = 'none';
  let account: string | null = null;
  let signingIn = false;
  let working = 0;
  let usedBy: string | null = null;
  let isClaimed = false;
  let dataVersion = 1;
  let error: string | null = null;
  let retry: NodeJS.Timeout | undefined;
  let hasLeft = false;

  const cloud = () => store.state().cloud;
  const saveCloud = (change: Partial<CloudState>) => store.saveState({ cloud: { ...cloud(), ...change } });

  /** A copied data folder, for example on a new Mac, must not pass for the old Mac. */
  function computer(): string {
    const { computer: known, computerName } = cloud();
    if (known && computerName === options.computerName) return known;
    const fresh = randomUUID();
    saveCloud({ computer: fresh, computerName: options.computerName });
    return fresh;
  }
  let marker: InUseMarker | undefined;
  const inUse = () => (marker ??= options.createMarker({ me: { computer: computer(), name: options.computerName }, onLost: giveWay }));

  function isMyDataWaiting(): boolean {
    const mine = store.myData();
    return !isEmpty(mine) && keyOf(mine) !== cloud().sentMyData;
  }
  /** Only a newer list for the chosen country is worth an upload. */
  function isListWaiting(): boolean {
    const { listCountry, lastRefresh, incomplete } = store.state();
    if (!lastRefresh || incomplete || listCountry !== store.myData().country) return false;
    const sent = readListKey(cloud().sentMovieData);
    if (sent?.country !== listCountry) return true;
    // A list from the future was made by a Mac with a wrong clock.
    return isAhead(sent.refreshed, now()) ? !isAhead(lastRefresh, now()) : lastRefresh > sent.refreshed;
  }

  function status(): CloudStatus {
    return {
      connection,
      account,
      signingIn,
      running: working > 0,
      lastSynchronized: cloud().lastSynchronized,
      waiting: { myData: isMyDataWaiting(), movieData: isListWaiting() },
      usedBy,
      countryElsewhere: store.state().countryElsewhere?.country ?? null,
      dataVersion,
      error,
    };
  }
  /** Work that still runs at the exit must not touch the store, which is closed by then. */
  const tell = () => void (hasLeft || onStatus(status()));

  function giveWay(to: Marker): void {
    usedBy = to.name;
    isClaimed = false;
    log('Another computer uses MovieFinder now');
    tell();
  }

  function remember(problem: unknown): void {
    if (!(problem instanceof ServiceError)) {
      error = (problem as Error).message;
      return log(`Google Drive: ${error}`);
    }
    error = problem.message;
    log(`${error} [${problem.detail}]`);
    if (PASSING.includes(problem.reason)) {
      if (problem.reason === 'offline') connection = 'offline';
      clearTimeout(retry);
      if (!hasLeft) retry = setTimeout(() => void start(), retryEvery).unref();
    } else if (problem.message === describeProblem('drive', 'key')) connection = 'expired';
    // Without this, a Mac that was connected would look as if it had never been.
    else if (problem.reason === 'keychain' && cloud().lastSynchronized) connection = 'expired';
  }

  /** One after the other, so that two pieces of work never see half of each other's changes. */
  let last: Promise<unknown> = Promise.resolve();
  function inTurn<T>(work: () => Promise<T>): Promise<T> {
    hasLeft = false;
    working++;
    tell();
    const result = last.then(work).finally(() => {
      working--;
      tell();
    });
    last = result.catch(() => {});
    return result;
  }
  const quietly = (work: () => Promise<void>) => inTurn(() => work().catch(remember));

  async function readMine(): Promise<{ data: MyData; version: string } | null> {
    const file = await files.read(MINE);
    return file && { data: unpackMyData(file.content), version: file.version };
  }

  async function pullMyData(versions: Versions): Promise<void> {
    const { seen } = cloud();
    if (versions[MINE] === undefined) return saveCloud({ sentMyData: null });
    if (versions[MINE] === seen[MINE]) return;
    const file = await readMine();
    if (!file) return;
    const merged = mergeMyData(store.myData(), file.data, now());
    if (merged.changesMine) {
      store.setMyData(merged.data);
      dataVersion++;
    }
    saveCloud({ seen: { ...seen, [MINE]: file.version }, sentMyData: merged.changesOther ? null : keyOf(store.myData()) });
  }

  /** Returns false when the list is of use, but cannot be taken over now. */
  function takeOverList(content: Buffer): boolean {
    const copy = unpackCatalogue(content, now());
    saveCloud({ sentMovieData: writeListKey(copy) });
    const { listCountry, lastRefresh } = store.state();
    const isUseful = copy.country === store.myData().country && (copy.country !== listCountry || copy.refreshed > (lastRefresh ?? ''));
    return !isUseful || sync.adopt(copy);
  }

  async function pullList(versions: Versions): Promise<void> {
    const { seen } = cloud();
    if (versions[LIST] === undefined) return saveCloud({ sentMovieData: null });
    const file = versions[LIST] === seen[LIST] ? null : await files.read(LIST);
    if (!file) return;
    try {
      if (!takeOverList(file.content)) return;
    } catch (problem) {
      if (problem instanceof NewerVersion) throw problem;
      log(`The movie data in Google Drive cannot be read and will be replaced: ${(problem as Error).message}`);
      saveCloud({ sentMovieData: null });
    }
    saveCloud({ seen: { ...cloud().seen, [LIST]: file.version } });
  }

  async function writeMine(data: MyData): Promise<void> {
    const { version } = await files.write(MINE, packMyData(data));
    // The key belongs to what was sent. A change that came in the meantime still waits.
    saveCloud({ seen: { ...cloud().seen, [MINE]: version }, sentMyData: keyOf(data) });
  }

  async function push(): Promise<void> {
    const copy = isListWaiting() ? store.exportCatalogue() : null;
    if (copy) {
      const { version } = await files.write(LIST, packCatalogue(copy));
      saveCloud({ seen: { ...cloud().seen, [LIST]: version }, sentMovieData: writeListKey(copy) });
      await pullMyData(await files.versions()); // That took a while.
    }
    if (isMyDataWaiting()) await writeMine(store.myData());
  }

  function hasSucceeded(): void {
    clearTimeout(retry);
    connection = 'connected';
    error = null;
    saveCloud({ lastSynchronized: now().toISOString() });
  }

  async function pullAndPush(): Promise<void> {
    if (usedBy !== null) return;
    const versions = await files.versions();
    await pullMyData(versions);
    await pullList(versions);
    await push();
    hasSucceeded();
  }

  async function claimAndSynchronize(): Promise<void> {
    if (!isClaimed) {
      const other = await inUse().claim();
      usedBy = other?.name ?? null;
      isClaimed = !other;
    }
    await pullAndPush();
  }

  async function start(): Promise<void> {
    clearTimeout(retry);
    await quietly(async () => {
      account = await signIn.account();
      if (account === null) return;
      connection = 'connected';
      tell();
      await claimAndSynchronize();
    });
  }

  /** Another computer may be in charge by now. Merging per title is safe all the same, and nothing stays behind. */
  async function finish(): Promise<void> {
    if (usedBy === null) await claimAndSynchronize();
    if (usedBy === null) return;
    await pullMyData(await files.versions());
    if (isMyDataWaiting()) await writeMine(store.myData());
    hasSucceeded();
  }

  const synchronize = () => (connection === 'none' ? Promise.resolve() : quietly(claimAndSynchronize));

  /** A damaged file counts as a loss that nobody can measure. */
  async function readForComparison(): Promise<MyData | 'unreadable'> {
    try {
      return (await readMine())?.data ?? { ...NO_DATA, preferences: store.myData().preferences };
    } catch (problem) {
      if (problem instanceof ServiceError || problem instanceof NewerVersion) throw problem;
      return 'unreadable';
    }
  }

  async function compare(): Promise<Record<Side, Loss>> {
    const [mine, other] = [store.myData(), await readForComparison()];
    if (other === 'unreadable') return { drive: { ...NOTHING, unreadable: true }, mac: NOTHING };
    return { drive: lossOf(other, mine), mac: lossOf(mine, other) };
  }

  async function replace(side: Side, approved: Loss): Promise<Loss | null> {
    const other = await readForComparison();
    const mine = store.myData();
    const isUnreadable = other === 'unreadable';
    if (isUnreadable && side === 'mac') throw new Error('The copy in Google Drive is damaged, so it cannot be used');
    const loss = isUnreadable ? { ...NOTHING, unreadable: true } : side === 'drive' ? lossOf(other, mine) : lossOf(mine, other);
    if (!isApproved(loss, approved)) return loss;
    if (side === 'mac') await replaceMine(replaceMyData(mine, other as MyData, now()));
    else await replaceOther(isUnreadable ? mine : replaceMyData(other, mine, now()));
    return null;
  }

  /** The Mac changes only after Google has confirmed. Otherwise a later synchronization would still do what has failed. */
  async function replaceOther(data: MyData): Promise<void> {
    await writeMine(data);
    store.setMyData(mergeMyData(store.myData(), data, now()).data);
    dataVersion++;
    hasSucceeded();
  }

  /** Done as soon as the Mac has changed. The new times can be uploaded later. */
  async function replaceMine(data: MyData): Promise<void> {
    store.setMyData(data, { keepOld: true });
    dataVersion++;
    await writeMine(store.myData()).then(hasSucceeded, remember);
  }

  return {
    status,
    start,
    synchronize,
    finish: () => (connection === 'none' ? Promise.resolve() : quietly(finish)),
    async connect(client) {
      signingIn = true;
      error = null;
      tell();
      try {
        await (client ? signIn.connect(client) : signIn.reconnect());
        connection = 'connected';
      } catch (problem) {
        error = (problem as Error).message;
      } finally {
        signingIn = false;
        tell();
      }
      if (error === null) await start();
    },
    cancelConnect: () => signIn.cancel(),
    disconnect: () =>
      inTurn(async () => {
        clearTimeout(retry);
        await marker?.release().catch(() => {});
        await signIn.disconnect();
        [connection, account, usedBy, isClaimed, error] = ['none', null, null, false, null];
        store.saveState({ cloud: { ...cloud(), seen: {}, sentMyData: null, sentMovieData: null, lastSynchronized: null } });
      }),
    compare: () => inTurn(compare),
    replace: (side, approved) => inTurn(() => replace(side, approved)),
    takeOver: () =>
      quietly(async () => {
        usedBy = null; // Also when Google cannot be reached. The next attempt then asks again.
        await inUse().takeOver();
        isClaimed = true;
        await pullAndPush();
      }),
    keepCountry() {
      const { countryElsewhere } = store.state();
      if (countryElsewhere) store.saveState({ countryElsewhere: null, countryChanged: later(countryElsewhere.changed, now()) });
      tell();
    },
    changed: tell,
    async leave() {
      hasLeft = true;
      clearTimeout(retry);
      if (isClaimed) await marker?.release().catch((problem: Error) => log(`The marker could not be removed: ${problem.message}`));
      marker?.stop();
    },
  };
}
