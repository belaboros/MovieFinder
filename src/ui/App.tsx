import { useEffect, useReducer, useState } from 'react';
import type { AppInfo } from '../domain/command.ts';
import { findView } from '../domain/views.ts';
import { EmptyView } from './EmptyView.tsx';
import { Sidebar } from './Sidebar.tsx';
import { applyViewAction, START } from './view-actions.ts';

function useAppVersion(): string {
  const [version, setVersion] = useState('');
  useEffect(() => {
    void window.movieFinder.invoke('get_app_info', {}).then((result) => {
      if (result.ok) setVersion((result.value as AppInfo).version);
    });
  }, []);
  return version;
}

export function App() {
  const [state, dispatch] = useReducer(applyViewAction, START);
  const version = useAppVersion();
  const view = findView(state.view);

  useEffect(() => window.movieFinder.onViewAction(dispatch), []);
  useEffect(() => window.movieFinder.reportView(state), [state]);

  return (
    <div className="app">
      <Sidebar current={state.view} version={version} onOpen={(id) => dispatch({ type: 'open_view', view: id })} />
      <main className="main">{view && <EmptyView view={view} />}</main>
    </div>
  );
}
