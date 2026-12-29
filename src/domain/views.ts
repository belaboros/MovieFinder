export type ViewId = 'browse' | 'watchlist' | 'watched' | 'blacklist' | 'preferences';

export interface View {
  id: ViewId;
  label: string;
  heading: string;
  emptyTitle: string;
  emptyText: string;
}

export const VIEWS: readonly View[] = [
  {
    id: 'browse',
    label: 'Browse',
    heading: 'Find something to watch',
    emptyTitle: 'Nothing here yet',
    emptyText: 'Movie data comes in the next version.',
  },
  {
    id: 'watchlist',
    label: 'Watchlist',
    heading: 'Your watchlist',
    emptyTitle: 'Nothing here yet',
    emptyText: 'Add titles to your watchlist while you browse, and they will wait for you here.',
  },
  {
    id: 'watched',
    label: 'Watched',
    heading: 'What you have watched',
    emptyTitle: 'Nothing here yet',
    emptyText: 'Mark a title as watched, and it will show up here with your rating.',
  },
  {
    id: 'blacklist',
    label: 'Blacklist',
    heading: 'Your blacklist',
    emptyTitle: 'Nothing here yet',
    emptyText:
      'Add titles you do not want to watch to your blacklist, and they stay out of your way while you browse.',
  },
  {
    id: 'preferences',
    label: 'Preferences',
    heading: 'Preferences',
    emptyTitle: 'Nothing here yet',
    emptyText: 'Your settings come in the next version.',
  },
];

export function findView(id: string): View | undefined {
  return VIEWS.find((view) => view.id === id);
}
