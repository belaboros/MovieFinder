import { useCallback, useState } from 'react';
import type { Entry, EntryChange, Mark } from '../domain/entry.ts';
import type { ListedTitle } from '../domain/title-list.ts';
import { focusCard, isFocusLost } from './browse/focus.ts';
import { call } from './call.ts';
import type { ToastMessage } from './Toast.tsx';

export type ChangeEntry = (title: ListedTitle, change: EntryChange) => void;

const MARKED: Record<Mark, [on: string, off: string]> = {
  watchlist: ['added to your watchlist', 'removed from your watchlist'],
  watched: ['marked as watched', 'is no longer marked as watched'],
  blacklist: ['added to your blacklist', 'removed from your blacklist'],
};

export function changeText(name: string, change: EntryChange): string {
  if ('mark' in change) return `${name} ${MARKED[change.mark][change.on ? 0 : 1]}`;
  return change.rating === null ? `Rating removed from ${name}` : `You gave ${name} ${change.rating} out of 5`;
}

/** Changes what the user says about a title, and offers to undo it. */
export function useEntries(showEntry: (id: string, entry: Entry) => void) {
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const closeToast = useCallback(() => setToast(null), []);

  const changeEntry = useCallback<ChangeEntry>(
    (title, change) => {
      const failed = (error: Error) => setToast({ text: `${title.name} was not changed: ${error.message}` });
      const undo = (before: Entry) => () => {
        call<{ after: Entry }>('restore_entry', { id: title.id, entry: before }).then(({ after }) => {
          showEntry(title.id, after);
          setToast(null);
          if (isFocusLost()) focusCard(title.id);
        }, failed);
      };
      call<{ before: Entry; after: Entry }>('change_entry', { id: title.id, change }).then(({ before, after }) => {
        showEntry(title.id, after);
        setToast({ text: changeText(title.name, change), undo: undo(before) });
      }, failed);
    },
    [showEntry],
  );
  return { toast, setToast, closeToast, changeEntry };
}
