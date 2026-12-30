import { useEffect, useState } from 'react';
import { ProgressBar } from 'react-aria-components';
import type { LeavingAnswer, LeavingState } from '../../bridge/contract.ts';
import { Question } from '../Question.tsx';

const answer = (given: LeavingAnswer) => () => window.movieFinder.answerLeaving(given);
const LEAVE = { label: 'Exit without uploading', onPress: answer('leave') };
const STAY = { label: 'Cancel', onPress: answer('stay') };
const AGAIN = { label: 'Try again', onPress: answer('again') };

/** Visible while the app uploads before it ends (UJ-2). */
export function ExitDialog() {
  const [state, setState] = useState<LeavingState | null>(null);
  useEffect(() => window.movieFinder.onLeaving(setState), []);
  useEffect(() => {
    if (state) window.movieFinder.answerLeaving('seen');
  }, [state]);
  if (!state) return null;
  if (state.step === 'failed') {
    return (
      <Question key="failed" title="Not in Google Drive yet" choices={[AGAIN, LEAVE, STAY]}>
        <p role="alert">{state.error ?? 'The upload did not finish'}</p>
        <p>Your changes are safe on this Mac. The next start uploads them.</p>
      </Question>
    );
  }
  const isSlow = state.step === 'slow';
  return (
    <Question key={state.step} title="Uploading to Google Drive" choices={isSlow ? [STAY, LEAVE] : []}>
      <ProgressBar isIndeterminate aria-label="Upload" className="bar" />
      <p>{isSlow ? 'This takes longer than usual. Your changes are safe on this Mac.' : 'MovieFinder ends when that is done.'}</p>
    </Question>
  );
}
