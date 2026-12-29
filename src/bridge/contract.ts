import type { Result } from '../domain/command.ts';
import type { SyncStatus } from '../domain/sync-status.ts';
import { findView, type ViewId } from '../domain/views.ts';

/** Names of the messages between the window and the main process. */
export const CHANNEL = {
  invoke: 'moviefinder:invoke',
  viewAction: 'moviefinder:view-action',
  viewState: 'moviefinder:view-state',
  syncStatus: 'moviefinder:sync-status',
} as const;

export interface ViewState {
  view: ViewId;
}

export type ViewAction = { type: 'open_view'; view: ViewId };

/** What the window can use, as `window.movieFinder`. */
export interface MovieFinderBridge {
  invoke(name: string, input: unknown): Promise<Result>;
  onViewAction(listener: (action: ViewAction) => void): () => void;
  onSyncStatus(listener: (status: SyncStatus) => void): () => void;
  reportView(state: ViewState): void;
}

/** Messages from the window are not trusted, so their content is checked. */
export function parseViewState(value: unknown): ViewState | undefined {
  const id = (value as { view?: unknown } | null)?.view;
  const view = typeof id === 'string' ? findView(id) : undefined;
  return view && { view: view.id };
}
