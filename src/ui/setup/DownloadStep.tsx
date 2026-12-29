import { Button, ProgressBar } from 'react-aria-components';
import type { SyncStatus } from '../../domain/sync-status.ts';
import { call } from '../call.ts';
import { count, stepText } from '../texts.ts';

export function DownloadStep({ status }: { status: SyncStatus }) {
  return (
    <>
      <p className="intro">This first download gets everything. Later refreshes get only the changes.</p>
      {status.error && status.state === 'stopped' ? (
        <>
          <p role="alert">{status.error.text}</p>
          <div className="actions">
            <Button className="primary" onPress={() => void call('refresh_movie_data')}>
              Continue download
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
