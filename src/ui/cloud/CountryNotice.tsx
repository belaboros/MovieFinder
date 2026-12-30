import { useState } from 'react';
import type { SyncStatus } from '../../domain/sync-status.ts';
import { call } from '../call.ts';
import { ConfirmDownload } from '../ConfirmDownload.tsx';
import { countryName } from '../texts.ts';
import { useCloud } from './use-cloud.ts';

/** Another Mac has chosen another country. Its titles cost many requests, so the user decides. */
export function CountryNotice({ status }: { status: SyncStatus }) {
  const [isAsking, setAsking] = useState(false);
  const other = useCloud()?.countryElsewhere;
  if (!other || !status.country) return null;
  const name = countryName(other);
  return (
    <p className="notice">
      You chose {name} on another Mac.{' '}
      <button className="link" onClick={() => setAsking(true)}>
        Download the titles for {name}
      </button>{' '}
      or{' '}
      <button className="link" onClick={() => void call('keep_country')}>
        keep {countryName(status.country)}
      </button>
      {isAsking && (
        <ConfirmDownload
          title={`Download the titles for ${name}?`}
          action="Download"
          status={status}
          onConfirm={() => void call('start_download', { country: other })}
          onClose={() => setAsking(false)}
        >
          Your lists stay as they are.
        </ConfirmDownload>
      )}
    </p>
  );
}
