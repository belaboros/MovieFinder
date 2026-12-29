import { useEffect, useState } from 'react';

export interface ToastMessage {
  text: string;
  undo?: () => void;
}

const VISIBLE_FOR = 7000;

/** Confirms a change. It stays while the mouse or the focus is on it. */
export function Toast({ message, onClose }: { message: ToastMessage | null; onClose(): void }) {
  const [held, setHeld] = useState(false);
  useEffect(() => {
    if (!message || held) return;
    const timer = setTimeout(onClose, VISIBLE_FOR);
    return () => clearTimeout(timer);
  }, [message, held, onClose]);

  function close(): void {
    setHeld(false);
    onClose();
  }
  return (
    <div
      role="status"
      aria-label="Last change"
      className="toast-place"
      onMouseEnter={() => setHeld(true)}
      onMouseLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={() => setHeld(false)}
    >
      {message && (
        <div className="toast">
          <span>{message.text}</span>
          <button
            onClick={() => {
              message.undo?.();
              close();
            }}
          >
            {message.undo ? 'Undo' : 'OK'}
          </button>
        </div>
      )}
    </div>
  );
}
