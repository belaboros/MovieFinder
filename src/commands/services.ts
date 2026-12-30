import { z } from 'zod';
import type { ServiceId } from '../domain/request.ts';
import type { Country, Secrets, ServiceCheck } from '../domain/services.ts';
import { cleanKey } from '../domain/title.ts';
import type { AnyCommand } from './registry.ts';

interface Options {
  secrets: Pick<Secrets, 'read' | 'save'>;
  /** Fails when the service does not accept the key. */
  checkKey(service: ServiceId, key: string): Promise<void>;
  countries(): Promise<Country[]>;
}

export function serviceCommands({ secrets, checkKey, countries }: Options): AnyCommand[] {
  async function check(service: ServiceId): Promise<ServiceCheck> {
    let found = false;
    try {
      const key = await secrets.read(service);
      if (key === null) return { found, connected: false, error: null };
      found = true;
      await checkKey(service, key);
      return { found, connected: true, error: null };
    } catch (error) {
      return { found, connected: false, error: (error as Error).message };
    }
  }

  return [
    {
      name: 'check_services',
      description: 'Tells for each data service whether there is a key and whether the service accepts it',
      input: z.strictObject({}),
      run: async () => {
        const [catalogue, scores] = await Promise.all([check('catalogue'), check('scores')]);
        return { catalogue, scores };
      },
    },
    {
      name: 'save_key',
      description: 'Tests the key of a data service and saves it in the Keychain when it works',
      input: z.strictObject({ service: z.enum(['catalogue', 'scores']), key: z.string().max(1000) }),
      run: async (input: { service: ServiceId; key: string }) => {
        try {
          const key = cleanKey(input.key);
          await checkKey(input.service, key);
          await secrets.save(input.service, key);
          return { found: true, connected: true, error: null };
        } catch (error) {
          const found = (await secrets.read(input.service).catch(() => null)) !== null;
          return { found, connected: false, error: (error as Error).message };
        }
      },
    },
    {
      name: 'list_countries',
      description: 'Lists the countries for which the catalogue covers Apple TV',
      input: z.strictObject({}),
      run: countries,
    },
  ];
}
