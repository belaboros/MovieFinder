import { z } from 'zod';
import type { Store, TitleDetails } from '../domain/services.ts';
import type { AnyCommand } from './registry.ts';

const PAGES = {
  mdblist: 'https://mdblist.com/',
  'mdblist-key': 'https://mdblist.com/preferences/',
  'streaming-availability-key': 'https://www.movieofthenight.com/about/api',
  'google-drive-guide': 'https://github.com/belaboros/MovieFinder/blob/main/docs/google-drive.md',
};
type PageName = keyof typeof PAGES;

const SEARCH = {
  imdb: 'https://www.imdb.com/find/?q=',
  rottentomatoes: 'https://www.rottentomatoes.com/search?search=',
};
type Site = keyof typeof SEARCH;

/** The page of the title itself, when a sound address is known. */
function directPage(site: Site, { imdbId, rottenTomatoes }: TitleDetails): string | null {
  if (site === 'imdb') return /^tt\d{1,12}$/.test(imdbId ?? '') ? `https://www.imdb.com/title/${imdbId}/` : null;
  return rottenTomatoes?.startsWith('https://www.rottentomatoes.com/') ? rottenTomatoes : null;
}

/** The window can only name a page or a title. The addresses stay here, so it cannot open anything else. */
export function pageCommands(openInBrowser: (address: string) => Promise<void>, store: Pick<Store, 'title'>): AnyCommand[] {
  return [
    {
      name: 'open_page',
      description: 'Opens the page of a data service in the normal browser',
      input: z.strictObject({ page: z.enum(Object.keys(PAGES) as [PageName, ...PageName[]]) }),
      run: async ({ page }: { page: PageName }) => {
        await openInBrowser(PAGES[page]);
        return null;
      },
    },
    {
      name: 'open_title_page',
      description: 'Opens the page of a title on IMDb or Rotten Tomatoes in the normal browser, or a search for it',
      input: z.strictObject({ id: z.string(), site: z.enum(Object.keys(SEARCH) as [Site, ...Site[]]) }),
      run: async ({ id, site }: { id: string; site: Site }) => {
        const title = store.title(id);
        if (!title) throw new Error('This title is unknown');
        await openInBrowser(directPage(site, title) ?? SEARCH[site] + encodeURIComponent(title.name));
        return null;
      },
    },
  ];
}
