import { useEffect, useRef, useState } from 'react';
import type { ListedTitle } from '../../domain/title-list.ts';
import { call } from '../call.ts';

/** A poster that leaves the view sooner is not asked for, which keeps quick scrolling cheap. */
const WAIT = 100;

function Picture({ id, onThere }: { id: string; onThere(): void }) {
  const isLoading = useRef(true);
  const [isMissing, setMissing] = useState(false);
  // The browser does not tell the main process when a picture is no longer needed.
  useEffect(
    () => () => {
      if (isLoading.current) void call('skip_poster', { id });
    },
    [id],
  );
  if (isMissing) return null;
  return (
    <img
      src={`posters/${encodeURIComponent(id)}`}
      alt=""
      draggable={false}
      onLoad={() => {
        isLoading.current = false;
        onThere();
      }}
      onError={() => {
        isLoading.current = false;
        setMissing(true);
      }}
    />
  );
}

/** The picture of a title, or its name while there is no picture. */
export function Poster({ title }: { title: ListedTitle }) {
  const [isWanted, setWanted] = useState(false);
  const [isThere, setThere] = useState(false);
  useEffect(() => {
    if (!title.hasPoster) return;
    const timer = setTimeout(() => setWanted(true), WAIT);
    return () => clearTimeout(timer);
  }, [title.hasPoster]);
  return (
    <span className="poster">
      {isWanted && <Picture id={title.id} onThere={() => setThere(true)} />}
      {!isThere && <span className="poster-name">{title.name}</span>}
    </span>
  );
}
