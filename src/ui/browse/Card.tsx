import { memo } from 'react';
import type { Prepared } from '../../domain/browse.ts';
import type { Mark } from '../../domain/entry.ts';
import type { ListedTitle } from '../../domain/title-list.ts';
import { kindLabel, OFFERS } from '../texts.ts';
import type { ChangeEntry } from '../use-entries.ts';
import { Poster } from './Poster.tsx';

export const cardId = (id: string) => `card-${id}`;

interface Props {
  item: Prepared;
  isOpen: boolean;
  /** Blacklisted titles are dimmed, except on the blacklist itself. */
  dimBlacklisted: boolean;
  onOpen(id: string): void;
  onChange: ChangeEntry;
}

function describe({ title, score }: Prepared): string {
  const parts = [title.name, kindLabel(title.kind), title.year ?? 'year unknown'];
  parts.push(score === null ? 'no score' : `combined score ${score}`, OFFERS[title.offer].short);
  return `${parts.join(', ')}. Show details`;
}

function Marks({ title, onChange }: { title: ListedTitle; onChange: ChangeEntry }) {
  const { entry, name } = title;
  const button = (mark: Mark, on: boolean, label: string, text: string) => (
    <button className={`mark ${mark}`} aria-pressed={on} aria-label={`${name} ${label}`} onClick={() => onChange(title, { mark, on: !on })}>
      {text}
    </button>
  );
  return (
    <div className="marks">
      {button('watchlist', entry.onWatchlist, 'on watchlist', 'Watchlist')}
      {button('watched', entry.watched, 'watched', 'Watched')}
      {button('blacklist', entry.onBlacklist, 'on blacklist', entry.onBlacklist ? 'Remove from blacklist' : 'Add to blacklist')}
    </div>
  );
}

function Tag({ title, isDimmed }: { title: ListedTitle; isDimmed: boolean }) {
  if (isDimmed) return <span className="tag">Blacklisted</span>;
  return title.isNew ? <span className="tag">New</span> : null;
}

export const Card = memo(function Card({ item, isOpen, dimBlacklisted, onOpen, onChange }: Props) {
  const { title, score } = item;
  const isDimmed = dimBlacklisted && title.entry.onBlacklist;
  return (
    <article className={isDimmed ? 'card dimmed' : 'card'} aria-label={title.name}>
      <button id={cardId(title.id)} className="card-poster" aria-label={describe(item)} aria-expanded={isOpen} onClick={() => onOpen(title.id)}>
        <Poster title={title} />
        <span className="card-score">{score ?? 'None'}</span>
        <Tag title={title} isDimmed={isDimmed} />
      </button>
      <strong className="card-name" title={title.name}>
        {title.name}
      </strong>
      <div className="card-line">
        <span>
          {kindLabel(title.kind)}, {title.year ?? 'year unknown'}
        </span>
        {title.entry.rating && <span className="mine">You: {title.entry.rating}/5</span>}
      </div>
      <div className="card-line">
        <span className={title.offer === 'store' ? 'pay' : ''}>{OFFERS[title.offer].short}</span>
      </div>
      <Marks title={title} onChange={onChange} />
    </article>
  );
});
