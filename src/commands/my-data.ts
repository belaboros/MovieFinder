import { z } from 'zod';
import { changeEntry, type Entry, type EntryChange } from '../domain/entry.ts';
import { GENRES } from '../domain/genres.ts';
import type { Preferences } from '../domain/preferences.ts';
import type { Store } from '../domain/services.ts';
import { STYLE_IDS } from '../domain/styles.ts';
import type { AnyCommand } from './registry.ts';

type MyData = Pick<Store, 'entry' | 'saveEntry' | 'preferences' | 'savePreferences'>;

const id = z.string().min(1).max(64);
const rating = z.literal([1, 2, 3, 4, 5]).nullable();
const change = z.union([
  z.strictObject({ mark: z.enum(['watched', 'watchlist', 'blacklist']), on: z.boolean() }),
  z.strictObject({ rating }),
]);
const entry = z.strictObject({ watched: z.boolean(), rating, onWatchlist: z.boolean(), onBlacklist: z.boolean() });
const minimum = z.strictObject({ on: z.boolean(), min: z.int().min(0).max(100) });
const preferences = z.strictObject({
  genres: z.array(z.enum(GENRES)).max(GENRES.length),
  styles: z.array(z.enum(STYLE_IDS)).max(STYLE_IDS.length),
  scores: z.strictObject({ imdb: minimum, tomatometer: minimum, popcornmeter: minimum, tmdb: minimum, metacritic: minimum }),
  combine: z.enum(['and', 'or']),
});

export function myDataCommands(store: MyData): AnyCommand[] {
  function save(title: string, after: Entry): { before: Entry; after: Entry } {
    const before = store.entry(title);
    store.saveEntry(title, after);
    return { before, after };
  }
  return [
    {
      name: 'change_entry',
      description: 'Sets or removes one mark (watched, watchlist, blacklist) or the rating of a title',
      input: z.strictObject({ id, change }),
      run: async (input: { id: string; change: EntryChange }) => save(input.id, changeEntry(store.entry(input.id), input.change)),
    },
    {
      name: 'restore_entry',
      description: 'Puts back an earlier state of one title, as given by change_entry. This is "Undo"',
      input: z.strictObject({ id, entry }),
      run: async (input: { id: string; entry: Entry }) => save(input.id, input.entry),
    },
    {
      name: 'get_preferences',
      description: 'Returns the genres, styles and scores that the user likes',
      input: z.strictObject({}),
      run: async () => store.preferences(),
    },
    {
      name: 'save_preferences',
      description: 'Replaces the preferences',
      input: preferences,
      run: async (input: Preferences) => {
        store.savePreferences(input);
        return store.preferences();
      },
    },
  ];
}
