import { useCallback, useEffect, useState } from 'react';
import type { Preferences } from '../domain/preferences.ts';
import { call } from './call.ts';

export type ChangePreferences = (change: Partial<Preferences>) => void;

/** Every change is shown at once and saved. */
export function usePreferences(onError: (error: Error) => void): [Preferences | null, ChangePreferences] {
  const [preferences, setPreferences] = useState<Preferences | null>(null);
  useEffect(() => {
    void call<Preferences>('get_preferences').then(setPreferences);
  }, []);
  const change = useCallback<ChangePreferences>(
    (given) => {
      if (!preferences) return;
      const next = { ...preferences, ...given };
      setPreferences(next);
      call('save_preferences', next).catch(onError);
    },
    [preferences, onError],
  );
  return [preferences, change];
}
