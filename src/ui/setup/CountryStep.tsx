import { useCallback, useEffect, useState } from 'react';
import { Button } from 'react-aria-components';
import type { Country } from '../../domain/services.ts';
import { call } from '../call.ts';
import { FULL_DOWNLOAD } from '../texts.ts';

function useCountries() {
  const [countries, setCountries] = useState<Country[]>([]);
  const [error, setError] = useState('');
  const load = useCallback(() => {
    call<Country[]>('list_countries').then(
      (list) => {
        setCountries(list);
        setError('');
      },
      (problem: Error) => setError(problem.message),
    );
  }, []);
  useEffect(load, [load]);
  return { countries, error, load };
}

export function CountryStep({ requestsLeft, onBack }: { requestsLeft: number; onBack(): void }) {
  const { countries, error, load } = useCountries();
  const [country, setCountry] = useState('');
  return (
    <>
      <p className="intro">MovieFinder lists what Apple TV offers in your country, including titles to rent or buy.</p>
      <label className="field">
        Home country
        <select value={country} onChange={(event) => setCountry(event.target.value)}>
          <option value="" disabled>
            {countries.length || error ? 'Choose your country' : 'Loading the countries'}
          </option>
          {countries.map(({ code, name }) => (
            <option key={code} value={code}>
              {name}
            </option>
          ))}
        </select>
      </label>
      {error && (
        <p role="alert">
          {error}{' '}
          <Button className="link" onPress={load}>
            Try again
          </Button>
        </p>
      )}
      <section className="service" aria-label="Apple TV">
        <h2>Apple TV</h2>
        <p>Subscription titles, and titles to rent or buy. Other services are planned for later.</p>
      </section>
      {requestsLeft < FULL_DOWNLOAD && (
        <p className="notice">
          The download needs about {FULL_DOWNLOAD} requests, and you have {requestsLeft} left this month. It would continue
          next month.
        </p>
      )}
      <div className="actions">
        <Button className="secondary" onPress={onBack}>
          Back
        </Button>
        <Button className="primary" isDisabled={!country} onPress={() => void call('start_download', { country })}>
          Download movie data
        </Button>
      </div>
    </>
  );
}
