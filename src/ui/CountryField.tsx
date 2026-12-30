import { useCallback, useEffect, useState } from 'react';
import type { Country } from '../domain/services.ts';
import { call } from './call.ts';

// Kept until the app closes, because every answer takes one of the free requests.
let known: Promise<Country[]> | undefined;
function readCountries(): Promise<Country[]> {
  known ??= call<Country[]>('list_countries').catch((error: unknown) => {
    known = undefined;
    throw error;
  });
  return known;
}

function useCountries() {
  const [countries, setCountries] = useState<Country[]>([]);
  const [error, setError] = useState('');
  const load = useCallback(() => {
    readCountries().then(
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

export function CountryField({ label, value, onChange }: { label: string; value: string; onChange(code: string): void }) {
  const { countries, error, load } = useCountries();
  return (
    <>
      <label className="field">
        {label}
        <select value={value} onChange={(event) => onChange(event.target.value)}>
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
          <button className="link" onClick={load}>
            Try again
          </button>
        </p>
      )}
    </>
  );
}
