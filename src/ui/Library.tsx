import { useCallback, useEffect, useMemo, useRef } from 'react';
import type { ViewAction } from '../bridge/contract.ts';
import { browse, NO_FILTERS, prepare, sizes } from '../domain/browse.ts';
import type { Preferences } from '../domain/preferences.ts';
import type { SyncStatus } from '../domain/sync-status.ts';
import type { ListedTitle } from '../domain/title-list.ts';
import { findView } from '../domain/views.ts';
import { Browse } from './browse/Browse.tsx';
import { Details } from './browse/Details.tsx';
import { focusCard, isFocusLost } from './browse/focus.ts';
import { useBrowse, useYears } from './browse/use-browse.ts';
import { PreferencesView } from './preferences/Preferences.tsx';
import { Sidebar } from './Sidebar.tsx';
import type { ChangeEntry } from './use-entries.ts';
import type { ChangePreferences } from './use-preferences.ts';
import type { Chosen } from './view-actions.ts';

interface Props {
  version: string;
  status: SyncStatus;
  titles: ListedTitle[];
  preferences: Preferences;
  chosen: Chosen;
  onAction(action: ViewAction): void;
  onChange: ChangeEntry;
  onPreferences: ChangePreferences;
}

function PreferencesScreen({ status, titles, preferences, chosen, onAction, onPreferences }: Omit<Props, 'version' | 'onChange'>) {
  const matching = useMemo(() => {
    const options = { view: 'browse', filters: { ...NO_FILTERS, mine: true }, order: chosen.order } as const;
    const { shown, total } = browse(prepare(titles, preferences), { ...options, preferences, scoresExpired: status.scoresExpired });
    return { shown: shown.length, total };
  }, [titles, preferences, chosen.order, status.scoresExpired]);
  return (
    <PreferencesView
      heading={findView('preferences')?.heading ?? ''}
      status={status}
      preferences={preferences}
      matching={matching}
      onChange={onPreferences}
      onShowMatching={() => {
        onAction({ type: 'open_view', view: 'browse' });
        onAction({ type: 'set_filters', filters: { ...NO_FILTERS, mine: true } });
      }}
    />
  );
}

/** Closes the details with Escape, and brings the keyboard back to the title. */
function useDetails({ open, view }: Chosen, onAction: Props['onAction']): () => void {
  const last = useRef({ open, view });
  useEffect(() => {
    const before = last.current;
    last.current = { open, view };
    if (open === null && before.open !== null && before.view === view) focusCard(before.open);
  }, [open, view]);
  const close = useCallback(() => onAction({ type: 'open_title', id: null }), [onAction]);
  useEffect(() => {
    if (open === null) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, close]);
  return close;
}

/** Everything the user sees once there are titles. */
export function Library(props: Props) {
  const { version, status, titles, preferences, chosen, onAction, onChange } = props;
  const scroller = useRef<HTMLElement>(null);
  const { result, isCurrent } = useBrowse(titles, preferences, chosen, status.scoresExpired);
  const years = useYears(titles);
  const { hideBlacklisted } = chosen.filters;
  const numbers = useMemo(() => sizes(titles, hideBlacklisted), [titles, hideBlacklisted]);
  const close = useDetails(chosen, onAction);
  const view = findView(chosen.view);
  // So that the keys for scrolling work from the start.
  useEffect(() => {
    if (isFocusLost()) scroller.current?.focus();
  }, []);
  const opened = chosen.open === null ? undefined : titles.find(({ id }) => id === chosen.open);

  const shown = result.shown.length;
  useEffect(() => {
    if (isCurrent) window.movieFinder.reportView({ ...chosen, shown });
  }, [chosen, shown, isCurrent]);

  return (
    <div className="app">
      <Sidebar
        current={chosen.view}
        version={version}
        status={status}
        sizes={numbers}
        onOpen={(id) => onAction({ type: 'open_view', view: id })}
      />
      <main key={chosen.view} ref={scroller} className="main" tabIndex={-1}>
        {view && chosen.view !== 'preferences' ? (
          <Browse
            view={view}
            chosen={chosen}
            result={result}
            years={years}
            preferences={preferences}
            status={status}
            scroller={scroller}
            onAction={onAction}
            onChange={onChange}
          />
        ) : (
          <PreferencesScreen {...props} />
        )}
      </main>
      {opened && (
        <Details key={opened.id} title={opened} preferences={preferences} onChange={onChange} onClose={close} />
      )}
    </div>
  );
}
