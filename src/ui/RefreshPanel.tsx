import { useState } from 'react';
import { Button, Dialog, Heading, Modal, ProgressBar } from 'react-aria-components';
import type { SyncStatus } from '../domain/sync-status.ts';
import { call } from './call.ts';
import { count, sinceRefresh, stepText } from './texts.ts';

const FULL_DOWNLOAD = 600;
const refresh = () => void call('refresh_movie_data');

function DownloadAgain({ status, onClose }: { status: SyncStatus; onClose(): void }) {
  return (
    <Modal isOpen onOpenChange={onClose} isDismissable className="modal">
      <Dialog role="alertdialog">
        <Heading slot="title">Download everything again?</Heading>
        <p>
          The last refresh was more than 31 days ago, so MovieFinder cannot get only the changes. A full download needs about{' '}
          {FULL_DOWNLOAD} requests. You have {status.requestsLeft.toLocaleString('en')} of 1,000 left this month.
        </p>
        {status.requestsLeft < FULL_DOWNLOAD && <p>That may not be enough. The download would then continue next month.</p>}
        <div className="actions">
          <Button
            className="primary"
            autoFocus
            onPress={() => {
              refresh();
              onClose();
            }}
          >
            Download everything
          </Button>
          <Button className="secondary" onPress={onClose}>
            Cancel
          </Button>
        </div>
      </Dialog>
    </Modal>
  );
}

export function RefreshPanel({ status }: { status: SyncStatus }) {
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
      <span>{sinceRefresh(status.lastRefresh, new Date())}</span>
      <Button className="side-button" onPress={() => (status.tooOld ? setAsking(true) : refresh())}>
        {status.incomplete ? 'Continue download' : 'Refresh movie data'}
      </Button>
      {asking && <DownloadAgain status={status} onClose={() => setAsking(false)} />}
    </div>
  );
}
