import type { ReactNode } from 'react';
import { Button, Dialog, Heading, Modal } from 'react-aria-components';
import type { SyncStatus } from '../domain/sync-status.ts';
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
  return (
    <Modal isOpen onOpenChange={onClose} isDismissable className="modal">
      <Dialog role="alertdialog">
        <Heading slot="title">{title}</Heading>
        <p>
          {children} A full download needs about {FULL_DOWNLOAD} requests. You have {status.requestsLeft.toLocaleString('en')} of
          1,000 left this month.
        </p>
        {status.requestsLeft < FULL_DOWNLOAD && <p>That may not be enough. The download would then continue next month.</p>}
        <div className="actions">
          <Button
            className="primary"
            autoFocus
            onPress={() => {
              onConfirm();
              onClose();
            }}
          >
            {action}
          </Button>
          <Button className="secondary" onPress={onClose}>
            Cancel
          </Button>
        </div>
      </Dialog>
    </Modal>
  );
}
