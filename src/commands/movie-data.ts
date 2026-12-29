import { z } from 'zod';
import type { Sync } from '../domain/services.ts';
import type { TitleRow } from '../domain/title.ts';
import type { AnyCommand } from './registry.ts';

interface Options {
  sync: Sync;
  rows(): TitleRow[];
}

/** The list does not show the long texts, so they are not sent to the window. */
function withoutOverview(row: TitleRow): Omit<TitleRow, 'overview'> {
  const copy: Partial<TitleRow> = { ...row };
  delete copy.overview;
  return copy as Omit<TitleRow, 'overview'>;
}

export function movieDataCommands({ sync, rows }: Options): AnyCommand[] {
  const nothing = z.strictObject({});
  return [
    {
      name: 'start_download',
      description: 'Starts or continues the download of all titles for a country, such as "nl"',
      input: z.strictObject({ country: z.string().regex(/^[a-z]{2}$/) }),
      run: async ({ country }: { country: string }) => {
        sync.start(country);
        return sync.status();
      },
    },
    {
      name: 'refresh_movie_data',
      description: 'Gets the changes since the last refresh, or everything when that was too long ago',
      input: nothing,
      run: async () => {
        sync.refresh();
        return sync.status();
      },
    },
    {
      name: 'get_sync_status',
      description: 'Tells how far the download or refresh is, and how old the movie data is',
      input: nothing,
      run: async () => sync.status(),
    },
    {
      name: 'list_titles',
      description: 'Lists all titles with their scores, sorted by name',
      input: nothing,
      run: async () => rows().map(withoutOverview),
    },
  ];
}
