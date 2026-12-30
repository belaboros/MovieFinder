import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import type { AppInfo } from '../domain/command.ts';
import type { SyncStatus } from '../domain/sync-status.ts';
import { call } from './call.ts';
import { CloudProvider, useCloudStatus } from './cloud/use-cloud.ts';
import { ExitDialog } from './cloud/ExitDialog.tsx';
import { InUse } from './cloud/InUse.tsx';
import { StartDialog } from './cloud/StartDialog.tsx';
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

/** What the app asks by itself. */
function Questions({ status, isSetup }: { status: SyncStatus; isSetup: boolean }) {
  return (
    <>
      <StartDialog status={status} isSetup={isSetup} />
      <InUse />
      <ExitDialog />
    </>
  );
}

export function App() {
  const [chosen, dispatch] = useReducer(applyViewAction, START);
  const version = useAppVersion();
  const [isConnecting, setConnecting] = useState(false);
  const cloud = useCloudStatus();
  const { status, titles, showEntry } = useSync(cloud?.dataVersion);
  const { toast, setToast, closeToast, changeEntry } = useEntries(showEntry);
  const notSaved = useCallback((error: Error) => setToast({ text: `The change was not saved: ${error.message}` }), [setToast]);
  const [preferences, changePreferences] = usePreferences(notSaved, cloud?.dataVersion);
  const beginSetup = useCallback(() => {
    window.movieFinder.reportView({ ...START, shown: 0 });
    dispatch({ type: 'set_filters', filters: { mine: true } });
  }, []);
  const wasRestored = useRef(false);
  const endSetup = useCallback(
    () => setToast({ text: wasRestored.current ? 'Welcome back. Your lists and preferences are here.' : 'Your first titles are here. They match your preferences.' }),
    [setToast],
  );
  const restore = useCallback(() => {
    wasRestored.current = true;
    dispatch({ type: 'set_filters', filters: { mine: false } });
  }, []);

  useEffect(() => window.movieFinder.onViewAction(dispatch), []);

  if (!status || !titles || !preferences) return null;
  const isSetup = isConnecting || (!titles.length && status.lastRefresh === null);
  return (
    <CloudProvider value={cloud}>
      {isSetup ? (
        <Setup status={status} preferences={preferences} onChange={changePreferences} onBegin={beginSetup} onEnd={endSetup} onRestored={restore} onConnecting={setConnecting} />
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
      <Questions status={status} isSetup={isSetup} />
    </CloudProvider>
  );
}
