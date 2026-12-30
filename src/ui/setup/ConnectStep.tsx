import { useState } from 'react';
import { Button } from 'react-aria-components';
import type { SyncStatus } from '../../domain/sync-status.ts';
import { ServiceRows } from '../ServiceRows.tsx';
import { countryName } from '../texts.ts';

/** What came from Google Drive, so that nothing has to be downloaded or chosen again. */
function Restored({ country }: { country: string }) {
  return (
    <p className="notice" role="status">
      Your lists, preferences and the titles for {countryName(country)} came back from Google Drive.
    </p>
  );
}

export function ConnectStep({ status, onNext }: { status: SyncStatus; onNext(): void }) {
  const [ready, setReady] = useState(false);
  return (
    <>
      <p className="intro">
        MovieFinder gets its data from two services. Each one needs a free key of your own, which stays in the Keychain of
        this Mac. If you used MovieFinder on another Mac, connect Google Drive first.
      </p>
      <ServiceRows onReady={setReady} />
      {status.country && <Restored country={status.country} />}
      <div className="actions">
        <Button className="primary" isDisabled={!ready} onPress={onNext}>
          Continue
        </Button>
      </div>
    </>
  );
}
