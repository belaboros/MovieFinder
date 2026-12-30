import type { ChildProcess } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { expect, type Page } from '@playwright/test';
import type { CloudStatus } from '../../src/domain/cloud.ts';
import type { MyData } from '../../src/domain/my-data.ts';
import { CLIENT, startGoogle, type Google } from '../stand-in/google.ts';
import { KEYS, startStandIn, type StandIn } from '../stand-in/server.ts';
import { fillStore, launchApp, newUserData, standInEnv, type Launched } from './launch.ts';

export const DRIVE_KEY = 'MovieFinder-GoogleDrive';

/** One invented Google and one invented set of services, used by one or more Macs. */
export interface World {
  google: Google;
  service: StandIn;
  macs: Mac[];
  close(): Promise<void>;
}

export async function newWorld(): Promise<World> {
  const [google, service] = await Promise.all([startGoogle(), startStandIn()]);
  const macs: Mac[] = [];
  return {
    google,
    service,
    macs,
    async close() {
      await Promise.all(macs.map((mac) => mac.kill()));
      await Promise.all([google.close(), service.close()]);
    },
  };
}

/** A Mac with its own data folder and Keychain. It keeps them when the app ends. */
export class Mac {
  readonly userData = newUserData();
  running!: Launched;
  private process!: ChildProcess;
  readonly world: World;

  constructor(world: World, { empty = false, keys = true } = {}) {
    this.world = world;
    world.macs.push(this);
    if (!empty) fillStore(this.userData);
    const item = (service: string, key: string) => ({ service, account: 'bela', key });
    const items = [item('MovieFinder-StreamingAvailability', KEYS.catalogue), item('MovieFinder-MDBList', KEYS.scores)];
    writeFileSync(join(this.userData, 'keychain.json'), JSON.stringify({ items: keys ? items : [], calls: [] }));
  }

  get window(): Page {
    return this.running.window;
  }

  async start(options: { keepQuestion?: boolean } = {}): Promise<Page> {
    const env = { ...standInEnv(this.world.service, this.userData), MOVIEFINDER_GOOGLE_URL: this.world.google.addresses.api, MOVIEFINDER_RENEW_MARKER_EVERY: '1000' };
    this.running = await launchApp({ userData: this.userData, env, ...options });
    this.process = this.running.app.process();
    // Instead of the browser: opens the sign-in page and does what the user does there.
    await this.running.app.evaluate(({ shell }) => {
      shell.openExternal = async (address) => void fetch(address);
    });
    return this.window;
  }

  invoke<T>(name: string, input: unknown = {}): Promise<T> {
    return this.window.evaluate(
      async ([command, given]) => {
        const answer = await globalThis.window.movieFinder.invoke(command as string, given);
        if (!answer.ok) throw new Error(answer.error);
        return answer.value as never;
      },
      [name, input],
    );
  }
  status = () => this.invoke<CloudStatus>('get_cloud_status');

  /** Until nothing runs and nothing waits. */
  async rest(): Promise<void> {
    const state = async () => {
      const { connection, running, waiting } = await this.status();
      return { connection, running, ...waiting };
    };
    await expect.poll(state, { intervals: [50, 100, 200] }).toEqual({ connection: 'connected', running: false, myData: false, movieData: false });
  }

  async connect(): Promise<void> {
    await this.invoke('connect_drive', CLIENT);
    await this.rest();
  }

  /** As with Cmd+Q. Resolves when the app has ended. */
  async quit(): Promise<void> {
    const ended = this.ended();
    this.askToQuit();
    await ended;
  }
  askToQuit(): void {
    this.running.app.evaluate(({ app }) => app.quit()).catch(() => {});
  }
  ended(): Promise<void> {
    const child = this.process;
    return new Promise((done) => (child.exitCode === null && child.signalCode === null ? child.once('exit', () => done()) : done()));
  }
  /** As in a crash. */
  async kill(): Promise<void> {
    if (!this.process) return;
    const ended = this.ended();
    this.process.kill('SIGKILL');
    await ended;
  }
}

export function myDataIn(google: Google): MyData {
  return JSON.parse(google.file('my-data.json')!.content.toString()) as MyData;
}
export const entriesIn = (google: Google) =>
  Object.fromEntries(myDataIn(google).entries.map(({ id, watched, rating, onWatchlist, onBlacklist }) => [id, { watched, rating, onWatchlist, onBlacklist }]));
export const catalogueIn = (google: Google): string => gunzipSync(google.file('catalogue.json.gz')!.content).toString();

/** What another Mac would have written. */
export function changeInDrive(google: Google, change: (data: MyData) => void): void {
  const file = google.file('my-data.json')!;
  const data = myDataIn(google);
  change(data);
  file.content = Buffer.from(JSON.stringify(data));
  file.revision++;
}
