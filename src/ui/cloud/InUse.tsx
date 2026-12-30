import { call } from '../call.ts';
import { Question } from '../Question.tsx';
import { useCloud } from './use-cloud.ts';

/** Covers the window while another computer uses MovieFinder (RUN-1). */
export function InUse() {
  const usedBy = useCloud()?.usedBy;
  if (!usedBy) return null;
  const choices = [
    { label: 'Use it here', onPress: () => void call('take_over') },
    { label: 'Exit', onPress: () => window.close() },
  ];
  return (
    <Question title={`MovieFinder is open on ${usedBy}`} choices={choices}>
      <p>Use it on one computer at a time. If you go on here, the other one stops. No change is lost.</p>
    </Question>
  );
}
