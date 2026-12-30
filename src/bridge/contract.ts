import type { Result } from '../domain/command.ts';
import type { Filters, Order } from '../domain/browse.ts';
import type { SyncStatus } from '../domain/sync-status.ts';
import type { ViewId } from '../domain/views.ts';

/** Names of the messages between the window and the main process. */
export const CHANNEL = {
  invoke: 'moviefinder:invoke',
  viewAction: 'moviefinder:view-action',
  viewState: 'moviefinder:view-state',
  syncStatus: 'moviefinder:sync-status',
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

/** What the window can use, as `window.movieFinder`. */
export interface MovieFinderBridge {
  invoke(name: string, input: unknown): Promise<Result>;
  onViewAction(listener: (action: ViewAction) => void): () => void;
  onSyncStatus(listener: (status: SyncStatus) => void): () => void;
  reportView(state: ViewState): void;
}
