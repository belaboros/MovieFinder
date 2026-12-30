import { useState } from 'react';
import type { Loss, Side } from '../../domain/cloud.ts';
import { call } from '../call.ts';
import { Question } from '../Question.tsx';
import { lossText } from './cloud-texts.ts';

const TITLES: Record<Side, string> = { drive: 'Replace the copy in Google Drive?', mac: 'Replace the data on this Mac?' };
const EFFECTS: Record<Side, string> = {
  drive: 'Your lists, ratings and preferences in Google Drive become the same as on this Mac.',
  mac: 'Your lists, ratings and preferences on this Mac become the same as in Google Drive. The old ones are kept in a file next to them.',
};

interface Props {
  side: Side;
  loss: Loss;
  onClose(): void;
}

/** Says what would be lost, and replaces only after the user has agreed to exactly that (UJ-3). */
export function ReplaceDialog({ side, loss, onClose }: Props) {
  const [approving, setApproving] = useState(loss);
  const [error, setError] = useState('');
  const [isBusy, setBusy] = useState(false);
  const warning = lossText(side, approving);

  function replace(): void {
    setBusy(true);
    setError('');
    call<{ refused: Loss | null }>('replace_copy', { side, approved: approving })
      .then(
        ({ refused }) => (refused ? setApproving(refused) : onClose()),
        (problem: Error) => setError(problem.message),
      )
      .finally(() => setBusy(false));
  }
  const choices = [
    { label: 'Cancel', onPress: onClose },
    { label: side === 'drive' ? 'Replace the copy' : 'Replace my data', onPress: replace },
  ];
  return (
    <Question title={TITLES[side]} choices={choices} isBusy={isBusy} {...(isBusy ? {} : { onClose })}>
      <p>{EFFECTS[side]}</p>
      {warning ? <p role="alert">{warning}</p> : <p>Nothing newer is lost.</p>}
      {isBusy && <p role="status">Replacing</p>}
      {error && <p role="alert">{error}. Nothing was replaced.</p>}
    </Question>
  );
}
