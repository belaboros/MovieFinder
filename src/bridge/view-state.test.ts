import { FIRST_ORDER, NO_FILTERS } from '../domain/browse.ts';
import { parseViewState } from './view-state.ts';

const state = { view: 'watched', filters: NO_FILTERS, order: FIRST_ORDER, open: null, shown: 3 };

test('accepts a sound state, and drops what it does not know', () => {
  expect(parseViewState({ ...state, extra: 1 })).toEqual(state);
});

test.each([
  undefined, null, 'watched', {}, { ...state, view: 'nope' }, { ...state, filters: { ...NO_FILTERS, kind: 'song' } }, { ...state, shown: 'x' },
])('refuses %j', (bad) => {
  expect(parseViewState(bad)).toBeUndefined();
});
