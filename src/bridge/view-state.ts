import { z } from 'zod';
import { STYLE_IDS } from '../domain/styles.ts';
import { VIEWS } from '../domain/views.ts';
import type { ViewState } from './contract.ts';

const year = z.int().nullable();
export const Filters = z.strictObject({
  search: z.string().max(500),
  kind: z.enum(['movie', 'series']).nullable(),
  from: year,
  to: year,
  genres: z.array(z.string().max(50)).max(50),
  styles: z.array(z.enum(STYLE_IDS)),
  hideStore: z.boolean(),
  hideWatched: z.boolean(),
  hideBlacklisted: z.boolean(),
  mine: z.boolean(),
  onlyNew: z.boolean(),
});
export const Order = z.strictObject({ by: z.enum(['score', 'year', 'title']), down: z.boolean() });
export const View = z.enum(VIEWS.map((view) => view.id));

const State = z.object({ view: View, filters: Filters, order: Order, open: z.string().nullable(), shown: z.int() });

/** Messages from the window are not trusted, so their content is checked. */
export function parseViewState(value: unknown): ViewState | undefined {
  return State.safeParse(value).data;
}
