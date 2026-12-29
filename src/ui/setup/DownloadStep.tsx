import { Button, ProgressBar } from 'react-aria-components';
import type { SyncStatus } from '../../domain/sync-status.ts';
import { call } from '../call.ts';
import { ServiceRows } from '../ServiceRows.tsx';
import { count, FULL_DOWNLOAD, needsKey, stepText } from '../texts.ts';

export function DownloadStep({ status }: { status: SyncStatus }) {
  return (
    <>
      <p className="intro">This first download gets everything. Later refreshes get only the changes.</p>
      {status.error && status.state === 'stopped' ? (
        <>
          <p role="alert">{status.error.text}</p>
          {needsKey(status) && <ServiceRows />}
          {status.needsFullDownload && (
            <p className="intro">
              The download has to start from the beginning. It needs about {FULL_DOWNLOAD} requests, and you have{' '}
              {status.requestsLeft} left this month.
            </p>
          )}
          <div className="actions">
            <Button className="primary" onPress={() => void call('refresh_movie_data')}>
              {status.needsFullDownload ? 'Start again' : 'Continue download'}
            </Button>
          </div>
        </>
      ) : (
        <div role="status" className="progress">
          <ProgressBar isIndeterminate aria-label="Download" className="bar" />
          <strong>{stepText(status.step)}</strong>
          <span>{count(status.read, 'title')} so far</span>
        </div>
      )}
    </>
  );
}
