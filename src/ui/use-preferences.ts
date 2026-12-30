import { useCallback, useEffect, useState } from 'react';
import type { Preferences } from '../domain/preferences.ts';
import { call } from './call.ts';

export type ChangePreferences = (change: Partial<Preferences>) => void;

const read = () => call<Preferences>('get_preferences');

/** Every change is shown at once and saved. When that fails, the saved preferences come back. */
export function usePreferences(onError: (error: Error) => void, dataVersion: number | undefined): [Preferences | null, ChangePreferences] {
  const [preferences, setPreferences] = useState<Preferences | null>(null);
  useEffect(() => {
    void read().then(setPreferences);
  }, [dataVersion]);
  const change = useCallback<ChangePreferences>(
    (given) => {
      if (!preferences) return;
      const next = { ...preferences, ...given };
      setPreferences(next);
      call('save_preferences', next).catch(async (error: Error) => {
        onError(error);
        setPreferences(await read());
      });
    },
    [preferences, onError],
  );
  return [preferences, change];
}
