import { useEffect, useState } from 'react';
import type { ListedTitle } from '../../domain/title-list.ts';

/** A poster that leaves the view sooner is not asked for, which keeps quick scrolling cheap. */
const WAIT = 100;

/** The picture of a title, or its name while there is no picture. */
export function Poster({ title }: { title: ListedTitle }) {
  const [state, setState] = useState<'waiting' | 'wanted' | 'there' | 'missing'>('waiting');
  useEffect(() => {
    if (!title.hasPoster) return;
    const timer = setTimeout(() => setState((known) => (known === 'waiting' ? 'wanted' : known)), WAIT);
    return () => clearTimeout(timer);
  }, [title.hasPoster]);
  return (
    <span className="poster">
      {(state === 'wanted' || state === 'there') && (
        <img
          src={`posters/${encodeURIComponent(title.id)}`}
          alt=""
          draggable={false}
          onLoad={() => setState('there')}
          onError={() => setState('missing')}
        />
      )}
      {state !== 'there' && <span className="poster-name">{title.name}</span>}
    </span>
  );
}
