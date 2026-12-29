import type { Entry } from './entry.ts';
import type { Preferences } from './preferences.ts';

export interface SavedEntry extends Entry {
  id: string;
  /** When it was changed last. The newest change wins when two copies differ. */
  changed: string;
}

/** Everything that cannot be downloaded again. */
export interface MyData {
  version: 1;
  country: string | null;
  preferences: Preferences;
  preferencesChanged: string | null;
  entries: SavedEntry[];
}
