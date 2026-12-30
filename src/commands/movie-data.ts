import { z } from 'zod';
import type { Store, Sync } from '../domain/services.ts';
import type { AnyCommand } from './registry.ts';

interface Options {
  sync: Sync;
  store: Pick<Store, 'list' | 'title'>;
  posters: { skip(titleId: string): void };
}

export function movieDataCommands({ sync, store, posters }: Options): AnyCommand[] {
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
      name: 'renew_scores',
      description: 'Gets the scores and styles again, without a question to the catalogue',
      input: nothing,
      run: async () => {
        sync.renewScores();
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
      run: async () => store.list(),
    },
    {
      name: 'get_title',
      description: 'Returns the description of one title',
      input: z.strictObject({ id: z.string() }),
      run: async ({ id }: { id: string }) => {
        const title = store.title(id);
        if (!title) throw new Error('This title is unknown');
        return { overview: title.overview };
      },
    },
    {
      name: 'skip_poster',
      description: 'Tells that the poster of a title has left the view, so that it need not be downloaded',
      input: z.strictObject({ id: z.string() }),
      run: async ({ id }: { id: string }) => {
        posters.skip(id);
        return null;
      },
    },
  ];
}
