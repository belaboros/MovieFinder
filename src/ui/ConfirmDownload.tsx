import type { ReactNode } from 'react';
import type { SyncStatus } from '../domain/sync-status.ts';
import { Question } from './Question.tsx';
import { FULL_DOWNLOAD } from './texts.ts';

interface Props {
  title: string;
  action: string;
  status: SyncStatus;
  children: ReactNode;
  onConfirm(): void;
  onClose(): void;
}

/** Asks before a download that takes a large part of the free requests. */
export function ConfirmDownload({ title, action, status, children, onConfirm, onClose }: Props) {
  function confirm(): void {
    onConfirm();
    onClose();
  }
  return (
    <Question title={title} onClose={onClose} choices={[{ label: action, onPress: confirm }, { label: 'Cancel', onPress: onClose }]}>
      <p>
        {children} A full download needs about {FULL_DOWNLOAD} requests. You have {status.requestsLeft.toLocaleString('en')} of 1,000
        left this month.
      </p>
      {status.requestsLeft < FULL_DOWNLOAD && <p>That may not be enough. The download would then continue next month.</p>}
    </Question>
  );
}
