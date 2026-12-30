import { useCallback, useEffect, useState } from 'react';
import type { Entry } from '../domain/entry.ts';
import type { SyncStatus } from '../domain/sync-status.ts';
import type { ListedTitle } from '../domain/title-list.ts';
import { call } from './call.ts';

export interface MovieData {
  status: SyncStatus | null;
  titles: ListedTitle[] | null;
  /** Shows a change that is already saved. */
  showEntry(id: string, entry: Entry): void;
}

/** The state of the movie data, kept up to date by messages from the main process. A new `dataVersion` reads the list again. */
export function useSync(dataVersion: number | undefined): MovieData {
  const [status, setStatus] = useState<SyncStatus | null>(null);
  const [titles, setTitles] = useState<ListedTitle[] | null>(null);
  const version = status?.listVersion;

  useEffect(() => {
    const stopListening = window.movieFinder.onSyncStatus(setStatus);
    // A message that arrived in the meantime is newer than this answer.
    void call<SyncStatus>('get_sync_status').then((answer) => setStatus((known) => known ?? answer));
    return stopListening;
  }, []);

  useEffect(() => {
    if (version === undefined) return;
    let outdated = false;
    void call<ListedTitle[]>('list_titles').then((list) => {
      if (!outdated) setTitles(list);
    });
    return () => {
      outdated = true;
    };
  }, [version, dataVersion]);

  const showEntry = useCallback((id: string, entry: Entry) => {
    setTitles((list) => list && list.map((title) => (title.id === id ? { ...title, entry } : title)));
  }, []);
  return { status, titles, showEntry };
}
