import { findView, VIEWS } from './views.ts';

test('lists the views in the order of the prototype', () => {
  expect(VIEWS.map((v) => v.label)).toEqual(['Browse', 'Watchlist', 'Watched', 'Blacklist', 'Preferences']);
  expect(findView('watchlist')?.heading).toBe('Your watchlist');
  expect(findView('watchlist')?.emptyTitle).toBe('Nothing here yet');
  expect(findView('nope')).toBeUndefined();
});
