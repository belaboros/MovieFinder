import type { Result } from '../domain/command.ts';
import type { Filters, Order } from '../domain/browse.ts';
import type { CloudStatus } from '../domain/cloud.ts';
import type { SyncStatus } from '../domain/sync-status.ts';
import type { ViewId } from '../domain/views.ts';

/** Names of the messages between the window and the main process. */
export const CHANNEL = {
  invoke: 'moviefinder:invoke',
  viewAction: 'moviefinder:view-action',
  viewState: 'moviefinder:view-state',
  syncStatus: 'moviefinder:sync-status',
  cloudStatus: 'moviefinder:cloud-status',
  leaving: 'moviefinder:leaving',
  leavingAnswer: 'moviefinder:leaving-answer',
} as const;

export interface ViewState {
  view: ViewId;
  filters: Filters;
  order: Order;
  /** The title whose details are open. */
  open: string | null;
  /** How many titles the window shows. */
  shown: number;
}

export type ViewAction =
  | { type: 'open_view'; view: ViewId }
  | { type: 'set_filters'; filters: Partial<Filters> }
  | { type: 'clear_filters' }
  | { type: 'set_order'; order: Order }
  | { type: 'open_title'; id: string | null };

/** The app is about to end, and uploads first. */
export interface LeavingState {
  step: 'uploading' | 'slow' | 'failed';
  error: string | null;
}
/** "seen" tells that the window shows the state. */
export type LeavingAnswer = 'seen' | 'stay' | 'leave' | 'again';

/** What the window can use, as `window.movieFinder`. */
export interface MovieFinderBridge {
  invoke(name: string, input: unknown): Promise<Result>;
  onViewAction(listener: (action: ViewAction) => void): () => void;
  onSyncStatus(listener: (status: SyncStatus) => void): () => void;
  onCloudStatus(listener: (status: CloudStatus) => void): () => void;
  /** Nothing means that the app stays open. */
  onLeaving(listener: (state: LeavingState | null) => void): () => void;
  answerLeaving(answer: LeavingAnswer): void;
  reportView(state: ViewState): void;
}
