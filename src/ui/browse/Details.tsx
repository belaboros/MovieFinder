import { useEffect, useRef, useState } from 'react';
import { combinedScore, type Preferences } from '../../domain/preferences.ts';
import type { Mark, Stars } from '../../domain/entry.ts';
import { genreLabel } from '../../domain/genres.ts';
import type { ListedTitle } from '../../domain/title-list.ts';
import { SOURCES } from '../../domain/title.ts';
import { call } from '../call.ts';
import { Credit } from '../Credit.tsx';
import { kindLabel, OFFERS, scoreText, styleLabel } from '../texts.ts';
import type { ChangeEntry } from '../use-entries.ts';
import { Poster } from './Poster.tsx';

function useOverview(id: string): string {
  const [overview, setOverview] = useState('');
  useEffect(() => {
    let outdated = false;
    void call<{ overview: string }>('get_title', { id }).then((answer) => {
      if (!outdated) setOverview(answer.overview);
    });
    return () => {
      outdated = true;
    };
  }, [id]);
  return overview;
}

const STARS: Stars[] = [1, 2, 3, 4, 5];
function Rating({ title, onChange }: { title: ListedTitle; onChange: ChangeEntry }) {
  const { rating } = title.entry;
  return (
    <div role="group" aria-label="Your rating" className="rating">
      <strong>Your rating</strong>
      <div>
        {STARS.map((stars) => (
          <button
            key={stars}
            aria-label={`${stars} out of 5`}
            aria-pressed={rating === stars}
            className={(rating ?? 0) >= stars ? 'star full' : 'star'}
            onClick={() => onChange(title, { rating: rating === stars ? null : stars })}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M12 2l3 6.6 7.1.8-5.3 4.8 1.5 7.1L12 17.7 5.7 21.3l1.5-7.1L1.9 9.4 9 8.6z" />
            </svg>
          </button>
        ))}
      </div>
      <span className="muted">
        {rating ? `${rating} out of 5. Click the same star to remove it.` : 'Rating a title also marks it as watched.'}
      </span>
    </div>
  );
}

function Marks({ title, onChange }: { title: ListedTitle; onChange: ChangeEntry }) {
  const { onWatchlist, watched, onBlacklist } = title.entry;
  const button = (mark: Mark, on: boolean, text: string) => (
    <button className={`mark ${mark}`} aria-pressed={on} onClick={() => onChange(title, { mark, on: !on })}>
      {text}
    </button>
  );
  return (
    <div className="marks large">
      {button('watchlist', onWatchlist, onWatchlist ? 'On watchlist' : 'Add to watchlist')}
      {button('watched', watched, watched ? 'Watched' : 'Mark as watched')}
      {button('blacklist', onBlacklist, onBlacklist ? 'Remove from blacklist' : 'Add to blacklist')}
    </div>
  );
}

function ScoreBars({ title, preferences }: { title: ListedTitle; preferences: Preferences }) {
  return (
    <section aria-label="Scores" className="score-bars">
      <strong>Scores</strong>
      {SOURCES.map(({ id, label }) => {
        const score = title.scores[id];
        return (
          <div key={id} className="score-bar">
            <span>{label}</span>
            <svg aria-hidden="true" viewBox="0 0 100 8" preserveAspectRatio="none">
              <rect width="100" height="8" className="bar-back" />
              <rect width={score ?? 0} height="8" className={preferences.scores[id].on ? 'bar-on' : 'bar-off'} />
            </svg>
            <span>{scoreText(id, score)}</span>
          </div>
        );
      })}
      <Credit />
    </section>
  );
}

function Links({ id }: { id: string }) {
  const open = (site: 'imdb' | 'rottentomatoes') => () => void call('open_title_page', { id, site });
  return (
    <div className="links">
      <button className="link" onClick={open('imdb')}>
        Find on IMDb
      </button>
      <button className="link" onClick={open('rottentomatoes')}>
        Find on Rotten Tomatoes
      </button>
    </div>
  );
}

interface Props {
  title: ListedTitle;
  preferences: Preferences;
  onChange: ChangeEntry;
  onClose(): void;
}

export function Details({ title, preferences, onChange, onClose }: Props) {
  const overview = useOverview(title.id);
  const close = useRef<HTMLButtonElement>(null);
  useEffect(() => close.current?.focus(), []);
  const tags = [...title.genres.map(genreLabel), ...title.styles.map(styleLabel)];
  return (
    <aside className="details" aria-label="Title details">
      <button ref={close} className="secondary" onClick={onClose}>
        Close
      </button>
      <div className="details-top">
        <Poster title={title} />
        <div>
          <div className="big-score">{combinedScore(title.scores, preferences) ?? 'None'}</div>
          <span className="muted">Combined score out of 100</span>
        </div>
      </div>
      <div>
        <h2>{title.name}</h2>
        <p className="muted">
          {kindLabel(title.kind)}, {title.year ?? 'year unknown'}
        </p>
        <p>
          <span className={title.offer === 'store' ? 'pay' : 'muted'}>{OFFERS[title.offer].long}</span>
        </p>
        <p>{tags.join(', ')}</p>
      </div>
      <Marks title={title} onChange={onChange} />
      <Rating title={title} onChange={onChange} />
      {overview && <p>{overview}</p>}
      <ScoreBars title={title} preferences={preferences} />
      <Links id={title.id} />
    </aside>
  );
}
