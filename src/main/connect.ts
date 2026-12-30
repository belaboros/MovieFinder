import { hostname } from 'node:os';
import { join } from 'node:path';
import { createBackup } from '../backup/engine.ts';
import { createCatalogue } from '../catalogue/client.ts';
import { cloudCommands, guarded } from '../commands/cloud.ts';
import { movieDataCommands } from '../commands/movie-data.ts';
import { myDataCommands } from '../commands/my-data.ts';
import { pageCommands } from '../commands/pages.ts';
import type { AnyCommand } from '../commands/registry.ts';
import { serviceCommands } from '../commands/services.ts';
import type { Backup, CloudStatus } from '../domain/cloud.ts';
import { ServiceError, type ServiceId, type ServiceName } from '../domain/request.ts';
import type { Secrets, Sync } from '../domain/services.ts';
import type { SyncStatus } from '../domain/sync-status.ts';
import type { GoogleAddresses } from '../drive/client.ts';
import { createDriveFiles } from '../drive/files.ts';
import { createMarker } from '../drive/marker.ts';
import { createSignIn } from '../drive/sign-in.ts';
import { createPosters, type Posters } from '../posters/posters.ts';
import { createScores } from '../scores/client.ts';
import { createKeychain } from '../secrets/keychain.ts';
import { openStore } from '../store/database.ts';
import { createSync } from '../sync/engine.ts';
import { createLog } from './log.ts';

/** Where the services are. Left out in normal use, so that the real ones are used. */
export interface Addresses {
  catalogueUrl?: string | undefined;
  scoresUrl?: string | undefined;
  securityTool?: string | undefined;
  posterOrigin?: string | undefined;
  google?: GoogleAddresses | undefined;
  /** How often to renew the in-use marker, in milliseconds. */
  renewMarkerEvery?: number | undefined;
}

interface Options {
  folder: string;
  addresses: Addresses;
  onStatus(status: SyncStatus): void;
  onCloudStatus(status: CloudStatus): void;
  openInBrowser(address: string): Promise<void>;
}

/** Asks the Keychain once per key, not once per request. */
function remembering(secrets: Secrets): Secrets {
  const known = new Map<ServiceName, string>();
  return {
    async read(service) {
      const key = known.get(service) ?? (await secrets.read(service));
      if (key !== null) known.set(service, key);
      return key;
    },
    async save(service, key) {
      await secrets.save(service, key);
      known.set(service, key);
    },
    async remove(service) {
      await secrets.remove(service);
      known.delete(service);
    },
  };
}

export interface Connected {
  commands: AnyCommand[];
  sync: Sync;
  backup: Backup;
  posters: Posters;
  /** Saves what is still waiting. To be called when the app ends. */
  close(): void;
}

/** The part of the address that a Mac adds to its own name. */
const computerName = () => hostname().replace(/\.(local|lan|home)$/i, '').replaceAll('-', ' ');

export function connect({ folder, addresses, onStatus, onCloudStatus, openInBrowser }: Options): Connected {
  const now = () => new Date();
  const log = createLog(join(folder, 'moviefinder.log'));
  const store = openStore(join(folder, 'moviefinder.db'), now, log);
  const secrets = remembering(createKeychain({ tool: addresses.securityTool }));

  const shared = { fetch, wait: (ms: number) => new Promise<void>((done) => setTimeout(done, ms)) };

  function clients(keyOf: (service: ServiceId) => Promise<string>) {
    const catalogue = createCatalogue({
      ...shared,
      key: () => keyOf('catalogue'),
      onRequest: () => store.countRequest('catalogue'),
      baseUrl: addresses.catalogueUrl,
    });
    const scores = createScores({
      ...shared,
      key: () => keyOf('scores'),
      onRequest: () => store.countRequest('scores'),
      onKeywords: (counts) => store.saveKeywordCounts(counts),
      onProblem: log,
      baseUrl: addresses.scoresUrl,
    });
    return { catalogue, scores };
  }

  async function savedKey(service: ServiceId): Promise<string> {
    const key = await secrets.read(service).catch((error: Error) => {
      throw new ServiceError(service, 'keychain', error.message);
    });
    if (key === null) throw new ServiceError(service, 'keychain', 'there is no key');
    return key;
  }

  const services = clients(savedKey);
  const sync = createSync({
    ...services,
    store,
    now,
    log,
    onStatus(status) {
      onStatus(status);
      if (status.state !== 'running') backup.changed();
    },
  });
  const google = { ...shared, now, addresses: addresses.google };
  const signIn = createSignIn({ ...google, secrets, openInBrowser });
  const files = createDriveFiles({ ...google, signIn });
  const backup = createBackup({
    signIn,
    files,
    store,
    sync,
    now,
    log,
    onStatus: onCloudStatus,
    computerName: computerName(),
    createMarker: (options) => createMarker({ ...options, files, log, renewEvery: addresses.renewMarkerEvery }),
  });
  const posters = createPosters({
    folder: join(folder, 'posters'),
    addressOf: (id) => store.title(id)?.poster ?? null,
    fetch,
    now,
    origin: addresses.posterOrigin,
  });
  /** These requests count as well, so the window gets the new number of free requests. */
  const counted = <T>(answer: Promise<T>) => answer.finally(() => onStatus(sync.status()));
  const commands = [
    ...serviceCommands({
      secrets,
      checkKey: (service, key) => counted(clients(async () => key)[service].checkKey()),
      countries: () => counted(services.catalogue.countries()),
    }),
    ...cloudCommands(backup),
    ...guarded(movieDataCommands({ sync, store, posters }), backup),
    ...guarded(myDataCommands(store), backup),
    ...pageCommands(openInBrowser, store),
  ];
  return { commands, sync, backup, posters, close: () => store.close() };
}
