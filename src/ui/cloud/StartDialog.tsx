import { useEffect, useRef, useState } from 'react';
import type { SyncStatus } from '../../domain/sync-status.ts';
import { call } from '../call.ts';
import { ConfirmDownload } from '../ConfirmDownload.tsx';
import { Question } from '../Question.tsx';
import { sinceRefresh } from '../texts.ts';

const refresh = () => void call('refresh_movie_data');

/** Not while a job runs, and not after a problem that the side bar explains. */
const mayAsk = ({ state, lastRefresh, error }: SyncStatus) => state !== 'running' && lastRefresh !== null && error === null;

/** Asked once, when the app starts with a list (DATA-7). */
export function StartDialog({ status, isSetup }: { status: SyncStatus; isSetup: boolean }) {
  const [isOpen, setOpen] = useState(false);
  const asks = useRef(!isSetup && mayAsk(status));
  // Opened after the first render, so that closing it gives the keyboard back to the list.
  useEffect(() => setOpen(asks.current), []);
  const onClose = () => setOpen(false);
  if (!isOpen || !mayAsk(status)) return null;
  const age = `${sinceRefresh(status.lastRefresh, new Date())}.`;
  if (status.needsFullDownload) {
    return (
      <ConfirmDownload title="Refresh the movie data?" action="Download everything" status={status} onConfirm={refresh} onClose={onClose}>
        {age} That is more than 31 days, so MovieFinder cannot get only the changes.
      </ConfirmDownload>
    );
  }
  const choices = [
    { label: 'Refresh', onPress: () => (refresh(), onClose()) },
    { label: 'Not now', onPress: onClose },
  ];
  return (
    <Question title="Refresh the movie data?" choices={choices} onClose={onClose}>
      <p>
        {age} {status.scoresExpired && 'The scores and styles have expired. '}You can keep browsing meanwhile.
      </p>
    </Question>
  );
}
