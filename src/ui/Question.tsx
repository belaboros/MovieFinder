import type { ReactNode } from 'react';
import { Button, Dialog, Heading, Modal } from 'react-aria-components';

export interface Choice {
  label: string;
  onPress(): void;
}

interface Props {
  title: string;
  children: ReactNode;
  /** The choices wait until something is done. */
  isBusy?: boolean;
  /** The first one is the usual answer. */
  choices: Choice[];
  /** Escape and a click outside do this. Without it, the user has to choose. */
  onClose?: () => void;
}

export function Question({ title, children, choices, isBusy = false, onClose }: Props) {
  return (
    <Modal isOpen onOpenChange={() => onClose?.()} isDismissable={!!onClose} isKeyboardDismissDisabled={!onClose} className="modal">
      <Dialog role="alertdialog">
        <Heading slot="title">{title}</Heading>
        {children}
        <div className="actions">
          {choices.map(({ label, onPress }, index) => (
            <Button key={label} className={index ? 'secondary' : 'primary'} autoFocus={index === 0} isDisabled={isBusy} onPress={onPress}>
              {label}
            </Button>
          ))}
        </div>
      </Dialog>
    </Modal>
  );
}
