import { useCallback, useEffect, useReducer, useState } from 'react';
import type { AppInfo } from '../domain/command.ts';
import { call } from './call.ts';
import { Library } from './Library.tsx';
import { Setup } from './setup/Setup.tsx';
import { Toast } from './Toast.tsx';
import { useEntries } from './use-entries.ts';
import { usePreferences } from './use-preferences.ts';
import { useSync } from './use-sync.ts';
import { applyViewAction, START } from './view-actions.ts';

function useAppVersion(): string {
  const [version, setVersion] = useState('');
  useEffect(() => {
    void call<AppInfo>('get_app_info').then((info) => setVersion(info.version));
  }, []);
  return version;
}

export function App() {
  const [chosen, dispatch] = useReducer(applyViewAction, START);
  const version = useAppVersion();
  const { status, titles, showEntry } = useSync();
  const { toast, setToast, closeToast, changeEntry } = useEntries(showEntry);
  const notSaved = useCallback((error: Error) => setToast({ text: `The change was not saved: ${error.message}` }), [setToast]);
  const [preferences, changePreferences] = usePreferences(notSaved);
  const beginSetup = useCallback(() => {
    window.movieFinder.reportView({ ...START, shown: 0 });
    dispatch({ type: 'set_filters', filters: { mine: true } });
  }, []);
  const endSetup = useCallback(
    () => setToast({ text: 'Your first titles are here. They match your preferences.' }),
    [setToast],
  );

  useEffect(() => window.movieFinder.onViewAction(dispatch), []);

  if (!status || !titles || !preferences) return null;
  const isSetup = !titles.length && status.lastRefresh === null;
  return (
    <>
      {isSetup ? (
        <Setup status={status} preferences={preferences} onChange={changePreferences} onBegin={beginSetup} onEnd={endSetup} />
      ) : (
        <Library
          version={version}
          status={status}
          titles={titles}
          preferences={preferences}
          chosen={chosen}
          onAction={dispatch}
          onChange={changeEntry}
          onPreferences={changePreferences}
        />
      )}
      <Toast message={toast} onClose={closeToast} />
    </>
  );
}
