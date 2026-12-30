import { isFiltered, NO_FILTERS, type Browsed, type Filters } from '../../domain/browse.ts';
import type { Preferences } from '../../domain/preferences.ts';
import type { SyncStatus } from '../../domain/sync-status.ts';
import type { View } from '../../domain/views.ts';
import type { ViewAction } from '../../bridge/contract.ts';
import { useCallback, type RefObject } from 'react';
import { CountryNotice } from '../cloud/CountryNotice.tsx';
import { Credit } from '../Credit.tsx';
import { count, countryName, describePreferences } from '../texts.ts';
import type { ChangeEntry } from '../use-entries.ts';
import type { Chosen } from '../view-actions.ts';
import { FilterBar } from './FilterBar.tsx';
import { PosterGrid } from './PosterGrid.tsx';

interface Props {
  view: View;
  chosen: Chosen;
  result: Browsed;
  years: number[];
  preferences: Preferences;
  status: SyncStatus;
  scroller: RefObject<HTMLElement | null>;
  onAction(action: ViewAction): void;
  onChange: ChangeEntry;
}

const otherCountry = (country: string, loading: string) =>
  `These are the titles for ${countryName(country)}. The titles for ${countryName(loading)} are not complete yet`;

function noticesFor({ incomplete, country, loadingCountry, scoresExpired, scoresMissing }: SyncStatus): string[] {
  const notices: (string | false | null)[] = [
    country && loadingCountry && otherCountry(country, loadingCountry),
    incomplete && 'Movie list incomplete',
    scoresExpired && 'Scores and styles have expired. Refresh to renew',
    scoresMissing && !scoresExpired && 'Some scores are missing. Refresh to get them',
  ];
  return notices.filter((text) => typeof text === 'string');
}

function Notices({ status, onAction }: { status: SyncStatus; onAction(action: ViewAction): void }) {
  function showNew(): void {
    onAction({ type: 'open_view', view: 'browse' });
    onAction({ type: 'set_filters', filters: { ...NO_FILTERS, onlyNew: true } });
  }
  return (
    <>
      <CountryNotice status={status} />
      {noticesFor(status).map((text) => (
        <p key={text} className="notice">
          {text}
        </p>
      ))}
      {status.newTitles > 0 && (
        <p className="notice" role="status">
          {count(status.newTitles, 'new title')}{' '}
          <button className="link" onClick={showNew}>
            Show them
          </button>
        </p>
      )}
    </>
  );
}

function countText({ shown, total, hidden }: Browsed, { onlyNew }: Filters): string {
  const main = shown.length === total ? count(total, 'title') : `${shown.length.toLocaleString('en')} of ${count(total, 'title')}`;
  const rest = hidden ? `, ${hidden.toLocaleString('en')} blacklisted hidden` : '';
  return `${onlyNew ? 'New since the last refresh: ' : ''}${main}${rest}`;
}

function Empty({ view, isEmpty, onAction }: { view: View; isEmpty: boolean; onAction(action: ViewAction): void }) {
  function act(): void {
    onAction({ type: 'clear_filters' });
    if (isEmpty) onAction({ type: 'open_view', view: 'browse' });
  }
  return (
    <section className="empty">
      <h2>{isEmpty ? view.emptyTitle : 'No titles match'}</h2>
      <p>{isEmpty ? view.emptyText : 'Try fewer genres, a wider range of years, or lower score limits.'}</p>
      <button className="secondary" onClick={act}>
        {isEmpty ? 'Browse titles' : 'Clear filters'}
      </button>
    </section>
  );
}

function Mine({ preferences, isOn, onAction }: { preferences: Preferences; isOn: boolean; onAction(action: ViewAction): void }) {
  return (
    <div className="mine-bar">
      <label className="tick">
        <input type="checkbox" checked={isOn} onChange={(event) => onAction({ type: 'set_filters', filters: { mine: event.target.checked } })} />
        <strong>Match my preferences</strong>
      </label>
      <span>{describePreferences(preferences)}</span>
      <button className="link" onClick={() => onAction({ type: 'open_view', view: 'preferences' })}>
        Change
      </button>
    </div>
  );
}

export function Browse({ view, chosen, result, years, preferences, status, scroller, onAction, onChange }: Props) {
  const { filters, order, open } = chosen;
  const flipDetails = useCallback(
    (id: string) => onAction({ type: 'open_title', id: id === open ? null : id }),
    [onAction, open],
  );
  return (
    <div className="browse">
      <div className="browse-top">
        <h1>{view.heading}</h1>
        <input
          type="search"
          aria-label="Search titles"
          placeholder="Search titles"
          value={filters.search}
          onChange={(event) => onAction({ type: 'set_filters', filters: { search: event.target.value } })}
        />
      </div>
      <Notices status={status} onAction={onAction} />
      <FilterBar view={view.id} filters={filters} order={order} years={years} scoresExpired={status.scoresExpired} onAction={onAction} />
      <Mine preferences={preferences} isOn={filters.mine} onAction={onAction} />
      <div className="list-info">
        <span role="status" aria-label="Number of titles">
          {countText(result, filters)}
        </span>
        {isFiltered(filters) && (
          <button className="link" onClick={() => onAction({ type: 'clear_filters' })}>
            Clear filters
          </button>
        )}
        <Credit />
      </div>
      {result.shown.length === 0 && <Empty view={view} isEmpty={result.total === 0} onAction={onAction} />}
      <PosterGrid
        scroller={scroller}
        items={result.shown}
        open={open}
        dimBlacklisted={view.id !== 'blacklist'}
        onOpen={flipDetails}
        onChange={onChange}
      />
    </div>
  );
}
