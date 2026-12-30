import { z } from 'zod';
import type { Backup, GoogleClient, Loss, Side } from '../domain/cloud.ts';
import { cleanKey } from '../domain/title.ts';
import type { AnyCommand } from './registry.ts';

const nothing = z.strictObject({});
const loss = z.strictObject({ titles: z.int().min(0), preferences: z.boolean(), unreadable: z.boolean() });

function readClient(id: string, secret: string): GoogleClient {
  if (!id.trim().endsWith('.apps.googleusercontent.com')) throw new Error('A client ID ends with .apps.googleusercontent.com');
  return { id: cleanKey(id), secret: cleanKey(secret) };
}

export function cloudCommands(backup: Backup): AnyCommand[] {
  return [
    {
      name: 'get_cloud_status',
      description: 'Tells whether Google Drive is connected, and what is not uploaded yet',
      input: nothing,
      run: async () => backup.status(),
    },
    {
      name: 'connect_drive',
      description: "Opens the browser to sign in to Google with the client ID and secret of the user's own Google project",
      input: z.strictObject({ id: z.string().max(300), secret: z.string().max(300) }),
      run: async ({ id, secret }: GoogleClient) => {
        await backup.connect(readClient(id, secret));
        return backup.status();
      },
    },
    {
      name: 'reconnect_drive',
      description: 'Signs in to Google again, with the client ID and secret that are already saved',
      input: nothing,
      run: async () => {
        await backup.connect(null);
        return backup.status();
      },
    },
    {
      name: 'cancel_connect',
      description: 'Stops waiting for the sign-in in the browser',
      input: nothing,
      run: async () => {
        backup.cancelConnect();
        return null;
      },
    },
    {
      name: 'disconnect_drive',
      description: 'Ends the connection to Google Drive. The files stay there',
      input: nothing,
      run: async () => {
        await backup.disconnect();
        return backup.status();
      },
    },
    {
      name: 'synchronize',
      description: 'Gets what is newer in Google Drive, and uploads what is newer on this Mac',
      input: nothing,
      run: async () => {
        await backup.synchronize();
        return backup.status();
      },
    },
    {
      name: 'compare_copies',
      description: 'Tells what each side, Google Drive and this Mac, would lose if the other replaced it',
      input: nothing,
      run: () => backup.compare(),
    },
    {
      name: 'replace_copy',
      description: 'Makes my data on one side equal to the other. Returns the loss, and does nothing, when it is more than approved',
      input: z.strictObject({ side: z.enum(['drive', 'mac']), approved: loss }),
      run: async ({ side, approved }: { side: Side; approved: Loss }) => ({ refused: await backup.replace(side, approved) }),
    },
    {
      name: 'take_over',
      description: 'Uses MovieFinder on this computer instead of another one',
      input: nothing,
      run: async () => {
        await backup.takeOver();
        return backup.status();
      },
    },
    {
      name: 'keep_country',
      description: 'Keeps the country of this Mac, although another one was chosen on another Mac',
      input: nothing,
      run: async () => {
        backup.keepCountry();
        return backup.status();
      },
    },
  ];
}

const CHANGES = ['change_entry', 'restore_entry', 'save_preferences', 'start_download', 'refresh_movie_data', 'renew_scores'];

/** Nothing can be changed while another computer uses MovieFinder, until the user takes over. */
export function guarded(commands: AnyCommand[], backup: Pick<Backup, 'status' | 'changed'>): AnyCommand[] {
  const guard = (command: AnyCommand): AnyCommand => ({
    ...command,
    async run(input) {
      const { usedBy } = backup.status();
      if (usedBy !== null) throw new Error(`MovieFinder is open on ${usedBy}`);
      const result = await command.run(input);
      backup.changed();
      return result;
    },
  });
  return commands.map((command) => (CHANGES.includes(command.name) ? guard(command) : command));
}
