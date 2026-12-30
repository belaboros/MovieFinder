import type { LeavingAnswer, LeavingState } from '../bridge/contract.ts';

interface Options {
  /** Something on this Mac is not in Google Drive yet. */
  needsUpload(): boolean;
  upload(): Promise<void>;
  error(): string | null;
  /** Tells the window, which shows it. */
  tell(state: LeavingState | null): void;
  /** Tells others that this computer is done. */
  sayGoodbye(): Promise<void>;
  quit(): void;
  /** In milliseconds. */
  times?: { slow: number; noWindow: number; goodbye: number; shutdown: number };
}

export interface Leaving {
  /** Returns true when the app may end now. Otherwise it ends by itself later, or stays. */
  request(): boolean;
  answer(answer: LeavingAnswer): void;
  /** Ends without waiting for anything, for example when the Mac shuts down. */
  force(): void;
}

const TIMES = { slow: 5000, noWindow: 10_000, goodbye: 3000, shutdown: 60_000 };

/** Uploads before the app ends (UJ-2). Whatever fails, the user can always leave. */
export function createLeaving({ needsUpload, upload, error, tell, sayGoodbye, quit, times = TIMES }: Options): Leaving {
  /** Counts the attempts, so that an old one cannot end the app after "Cancel". */
  let attempt = 0;
  let state: 'staying' | 'uploading' | 'ending' | 'free' = 'staying';
  let hasWindow = false;
  const timers = new Set<NodeJS.Timeout>();
  let shown: LeavingState = { step: 'uploading', error: null };
  let patience: NodeJS.Timeout | undefined;
  function later(ms: number, work: () => void): NodeJS.Timeout {
    const timer = setTimeout(work, ms);
    timers.add(timer);
    return timer;
  }
  function clear(): void {
    timers.forEach(clearTimeout);
    timers.clear();
  }

  function free(): void {
    if (state === 'free') return;
    clear();
    state = 'free';
    quit();
  }

  function end(): void {
    if (state === 'ending' || state === 'free') return;
    clear();
    state = 'ending';
    later(times.goodbye, free);
    sayGoodbye().then(free, free);
  }

  /** A window that does not answer cannot ask the user either, so the app then ends without it. */
  function show(state: LeavingState): void {
    shown = state;
    hasWindow = false;
    clearTimeout(patience);
    patience = later(times.noWindow, () => !hasWindow && end());
    tell(state);
  }

  function tryUpload(): void {
    clear();
    state = 'uploading';
    const mine = ++attempt;
    later(times.slow, () => show({ step: 'slow', error: null }));
    show({ step: 'uploading', error: null });
    const finished = () => {
      if (mine !== attempt || state !== 'uploading') return;
      if (!needsUpload()) return end();
      clear();
      show({ step: 'failed', error: error() });
    };
    upload().then(finished, finished);
  }

  return {
    request() {
      if (state === 'free') return true;
      if (state === 'staying') {
        if (needsUpload()) tryUpload();
        else end();
      } else if (state === 'uploading') show(shown); // Asked again: the window may have stopped working.
      return false;
    },
    answer(answer) {
      if (answer === 'seen') hasWindow = true;
      if (state !== 'uploading') return;
      if (answer === 'leave') end();
      if (answer === 'again') tryUpload();
      if (answer !== 'stay') return;
      clear();
      attempt++;
      state = 'staying';
      tell(null);
    },
    force() {
      clear();
      state = 'free';
      // Another app can stop the shutdown.
      later(times.shutdown, () => (state = 'staying'));
    },
  };
}
