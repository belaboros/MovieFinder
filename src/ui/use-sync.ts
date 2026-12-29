import { useEffect, useState } from 'react';
import type { SyncStatus } from '../domain/sync-status.ts';
import type { TitleRow } from '../domain/title.ts';
import { call } from './call.ts';

export type ListedTitle = Omit<TitleRow, 'overview'>;

/** The state of the movie data, kept up to date by messages from the main process. */
export function useSync(): { status: SyncStatus | null; titles: ListedTitle[] | null } {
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
  }, [version]);

  return { status, titles };
}
