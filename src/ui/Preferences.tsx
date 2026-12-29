import type { SyncStatus } from '../domain/sync-status.ts';
import { ServiceRows } from './ServiceRows.tsx';
import { countryName } from './texts.ts';

export function Preferences({ heading, status }: { heading: string; status: SyncStatus }) {
  return (
    <div className="setup">
      <h1>{heading}</h1>
      <ServiceRows />
      <section className="service" aria-label="Home country">
        <h2>Home country</h2>
        <p>{status.country && countryName(status.country)}. Changing it comes in the next version.</p>
      </section>
    </div>
  );
}
