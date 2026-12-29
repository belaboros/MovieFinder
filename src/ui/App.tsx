import { useEffect, useReducer, useState } from 'react';
import type { AppInfo } from '../domain/command.ts';
import type { SyncStatus } from '../domain/sync-status.ts';
import { findView, type ViewId } from '../domain/views.ts';
import { call } from './call.ts';
import { EmptyView } from './EmptyView.tsx';
import { Preferences } from './Preferences.tsx';
import { Setup } from './setup/Setup.tsx';
import { Sidebar } from './Sidebar.tsx';
import { TitleList } from './TitleList.tsx';
import { useSync, type ListedTitle } from './use-sync.ts';
import { applyViewAction, START } from './view-actions.ts';

function useAppVersion(): string {
  const [version, setVersion] = useState('');
  useEffect(() => {
    void call<AppInfo>('get_app_info').then((info) => setVersion(info.version));
  }, []);
  return version;
}

interface ScreenProps {
  id: ViewId;
  status: SyncStatus;
  titles: ListedTitle[];
}

function Screen({ id, status, titles }: ScreenProps) {
  const view = findView(id);
  if (!view) return null;
  if (id === 'browse') return <TitleList heading={view.heading} status={status} titles={titles} />;
  if (id === 'preferences') return <Preferences heading={view.heading} status={status} />;
  return <EmptyView view={view} />;
}

export function App() {
  const [state, dispatch] = useReducer(applyViewAction, START);
  const version = useAppVersion();
  const { status, titles } = useSync();

  useEffect(() => window.movieFinder.onViewAction(dispatch), []);
  useEffect(() => window.movieFinder.reportView(state), [state]);

  if (!status || !titles) return null;
  if (!titles.length && status.lastRefresh === null) return <Setup status={status} />;
  return (
    <div className="app">
      <Sidebar
        current={state.view}
        version={version}
        status={status}
        onOpen={(id) => dispatch({ type: 'open_view', view: id })}
      />
      <main className="main">
        <Screen id={state.view} status={status} titles={titles} />
      </main>
    </div>
  );
}
