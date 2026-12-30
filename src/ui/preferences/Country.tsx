import { useState } from 'react';
import type { SyncStatus } from '../../domain/sync-status.ts';
import { call } from '../call.ts';
import { ConfirmDownload } from '../ConfirmDownload.tsx';
import { CountryField } from '../CountryField.tsx';
import { countryName } from '../texts.ts';

const start = (country: string) => void call('start_download', { country });

function ChangeCountry({ status, onClose }: { status: SyncStatus; onClose(): void }) {
  const [chosen, setChosen] = useState(status.country ?? '');
  const [asking, setAsking] = useState(false);
  const isRunning = status.state === 'running'; // Only one job at a time.
  return (
    <>
      <CountryField label="Home country" value={chosen} onChange={setChosen} />
      <div className="actions">
        <button className="primary" disabled={isRunning || chosen === status.country} onClick={() => setAsking(true)}>
          Change to this country
        </button>
        <button className="secondary" onClick={onClose}>
          Cancel
        </button>
      </div>
      {isRunning && <p>The country can be changed when the refresh has finished.</p>}
      {asking && !isRunning && (
        <ConfirmDownload
          title={`Change to ${countryName(chosen)}?`}
          action="Change country"
          status={status}
          onConfirm={() => {
            start(chosen);
            onClose();
          }}
          onClose={() => setAsking(false)}
        >
          MovieFinder has to download the titles for {countryName(chosen)}. Your lists, ratings and preferences stay. You can
          keep browsing the old titles until then.
        </ConfirmDownload>
      )}
    </>
  );
}

/** A download for another country has started. Going back costs nothing, because the old titles are still there. */
function OtherCountry({ from, to, isRunning }: { from: string; to: string; isRunning: boolean }) {
  return (
    <>
      <p>
        {isRunning
          ? `Downloading the titles for ${countryName(to)}. Until then, you see the titles for ${countryName(from)}.`
          : `The titles for ${countryName(to)} are not complete yet. You see the titles for ${countryName(from)}.`}
      </p>
      {!isRunning && (
        <button className="secondary" onClick={() => start(from)}>
          Keep {countryName(from)}
        </button>
      )}
    </>
  );
}

export function CountrySetting({ status }: { status: SyncStatus }) {
  const [changing, setChanging] = useState(false);
  const { country, loadingCountry } = status;
  const isRunning = status.state === 'running';
  function content() {
    if (country && loadingCountry) return <OtherCountry from={country} to={loadingCountry} isRunning={isRunning} />;
    if (changing) return <ChangeCountry status={status} onClose={() => setChanging(false)} />;
    return (
      <>
        <p>{country && countryName(country)}</p>
        <button className="link" disabled={isRunning} onClick={() => setChanging(true)}>
          Change country
        </button>
      </>
    );
  }
  return (
    <section className="service" aria-label="Home country">
      <h2>Home country</h2>
      {content()}
    </section>
  );
}
