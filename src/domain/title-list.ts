import type { Entry } from './entry.ts';
import type { TitleRow } from './title.ts';

/** What the window knows about each title. Long texts and outside addresses are left out. */
export type ListedTitle = Omit<TitleRow, 'overview' | 'poster'> & { entry: Entry; hasPoster: boolean };
