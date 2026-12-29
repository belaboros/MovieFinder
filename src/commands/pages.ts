import { z } from 'zod';
import type { AnyCommand } from './registry.ts';

const PAGES = {
  mdblist: 'https://mdblist.com/',
  'mdblist-key': 'https://mdblist.com/preferences/',
  'streaming-availability-key': 'https://www.movieofthenight.com/about/api',
};
type PageName = keyof typeof PAGES;

/** The window can only name a page. The addresses stay here, so it cannot open anything else. */
export function pageCommands(openInBrowser: (address: string) => Promise<void>): AnyCommand[] {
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
  ];
}
