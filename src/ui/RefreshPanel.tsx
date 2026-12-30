import { useState } from 'react';
import { Button, ProgressBar } from 'react-aria-components';
import type { SyncStatus } from '../domain/sync-status.ts';
import { call } from './call.ts';
import { ConfirmDownload } from './ConfirmDownload.tsx';
import { count, needsKey, sinceRefresh, stepText } from './texts.ts';

const refresh = () => void call('refresh_movie_data');

function DownloadAgain({ status, onClose }: { status: SyncStatus; onClose(): void }) {
  return (
    <ConfirmDownload
      title="Download everything again?"
      action="Download everything"
      status={status}
      onConfirm={refresh}
      onClose={onClose}
    >
      {status.tooOld
        ? 'The last refresh was more than 31 days ago, so MovieFinder cannot get only the changes.'
        : 'The last download did not finish and cannot go on from where it stopped.'}
    </ConfirmDownload>
  );
}

export function RefreshPanel({ status, onOpenKeys }: { status: SyncStatus; onOpenKeys(): void }) {
  const [asking, setAsking] = useState(false);
  if (status.state === 'running') {
    return (
      <div role="status" className="job">
        <strong>{stepText(status.step)}</strong>
        <ProgressBar isIndeterminate aria-label="Movie data" className="bar" />
        <span>{status.read > 0 && `${count(status.read, 'title')} so far. `}You can keep browsing.</span>
      </div>
    );
  }
  return (
    <div className="refresh">
      {status.error && <p role="alert">{status.error.text}</p>}
      {needsKey(status) && (
        <Button className="link" onPress={onOpenKeys}>
          Look at the keys
        </Button>
      )}
      <span>{sinceRefresh(status.lastRefresh, new Date())}</span>
      <Button className="side-button" onPress={() => (status.needsFullDownload ? setAsking(true) : refresh())}>
        {status.canContinue ? 'Continue download' : 'Refresh movie data'}
      </Button>
      {asking && <DownloadAgain status={status} onClose={() => setAsking(false)} />}
    </div>
  );
}
