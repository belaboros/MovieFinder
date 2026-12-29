import { useRef, useState } from 'react';
import { Button } from 'react-aria-components';
import { useVirtualizer } from '@tanstack/react-virtual';
import type { SyncStatus } from '../domain/sync-status.ts';
import { SOURCES } from '../domain/title.ts';
import { call } from './call.ts';
import { count } from './texts.ts';
import type { ListedTitle } from './use-sync.ts';

const ROW_HEIGHT = 58;
const SHORT_LABELS = { imdb: 'IMDb', tomatometer: 'Tomato', popcornmeter: 'Popcorn', tmdb: 'TMDB', metacritic: 'Meta' };

function Row({ title }: { title: ListedTitle }) {
  const kind = title.kind === 'movie' ? 'Movie' : 'Series';
  return (
    <>
      <span role="cell" className="title-cell">
        <strong>{title.name}</strong>
        <span className="details">
          {title.year ?? 'Year unknown'} · {kind} ·{' '}
          <span className={title.offer === 'store' ? 'pay' : ''}>{title.offer === 'store' ? 'Rent or buy' : 'Included'}</span>
        </span>
      </span>
      {SOURCES.map(({ id }) => (
        <span key={id} role="cell" className="score">
          {title.scores[id] ?? '–'}
        </span>
      ))}
    </>
  );
}

function Rows({ titles }: { titles: ListedTitle[] }) {
  const scroller = useRef<HTMLDivElement>(null);
  const rows = useVirtualizer({
    count: titles.length,
    getScrollElement: () => scroller.current,
    estimateSize: () => ROW_HEIGHT,
    overscan: 8,
  });
  return (
    <div ref={scroller} role="table" aria-label="Titles" aria-rowcount={titles.length + 1} tabIndex={0} className="titles">
      <div role="rowgroup" className="head">
        <div role="row" className="row">
          <span role="columnheader">Title</span>
          {SOURCES.map(({ id, label }) => (
            <span key={id} role="columnheader" aria-label={label} title={label} className="score">
              {SHORT_LABELS[id]}
            </span>
          ))}
        </div>
      </div>
      <div role="rowgroup" className="canvas" style={{ height: rows.getTotalSize() }}>
        {rows.getVirtualItems().map(({ index, start }) => {
          const title = titles[index];
          return (
            title && (
              <div key={title.id} role="row" aria-rowindex={index + 2} className="row" style={{ transform: `translateY(${start}px)` }}>
                <Row title={title} />
              </div>
            )
          );
        })}
      </div>
    </div>
  );
}

function Notices({ status }: { status: SyncStatus }) {
  return (
    <>
      {status.incomplete && <p className="notice">Movie list incomplete</p>}
      {status.scoresExpired && <p className="notice">Scores have expired. Refresh to renew</p>}
      {status.scoresMissing && !status.scoresExpired && <p className="notice">Some scores are missing. Refresh to get them</p>}
    </>
  );
}

export function TitleList({ heading, status, titles }: { heading: string; status: SyncStatus; titles: ListedTitle[] }) {
  const [onlyNew, setOnlyNew] = useState(false);
  const showNew = onlyNew && status.newTitles > 0;
  const shown = showNew ? titles.filter((title) => title.isNew) : titles;
  return (
    <div className="browse">
      <h1>{heading}</h1>
      <Notices status={status} />
      {status.newTitles > 0 && (
        <p className="notice" role="status">
          {count(status.newTitles, 'new title')}{' '}
          <Button className="link" onPress={() => setOnlyNew(!showNew)}>
            {showNew ? 'Show all titles' : 'Show them'}
          </Button>
        </p>
      )}
      <div className="list-info">
        <span>{count(shown.length, 'title')}</span>
        <Button className="link" onPress={() => void call('open_page', { page: 'mdblist' })}>
          Data via MDBList
        </Button>
      </div>
      <Rows key={String(showNew)} titles={shown} />
    </div>
  );
}
