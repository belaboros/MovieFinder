import { NO_FILTERS } from '../domain/browse.ts';
import { applyViewAction, START } from './view-actions.ts';

test('starts in Browse, with the highest score first', () => {
  expect(START).toMatchObject({ view: 'browse', order: { by: 'score', down: true }, open: null });
});

test('opening another view closes the details and keeps the filters', () => {
  const state = { ...START, open: '1', filters: { ...NO_FILTERS, search: 'x' } };
  expect(applyViewAction(state, { type: 'open_view', view: 'watched' })).toEqual({ ...state, view: 'watched', open: null });
  expect(applyViewAction(state, { type: 'open_view', view: 'browse' })).toBe(state);
});

test('filters change one by one, and are cleared together', () => {
  const one = applyViewAction(START, { type: 'set_filters', filters: { kind: 'movie' } });
  const two = applyViewAction(one, { type: 'set_filters', filters: { hideStore: true } });
  expect(two.filters).toEqual({ ...NO_FILTERS, kind: 'movie', hideStore: true });
  expect(applyViewAction(two, { type: 'clear_filters' }).filters).toEqual(NO_FILTERS);
});

test('changes the order and opens a title', () => {
  const order = { by: 'year', down: false } as const;
  expect(applyViewAction(START, { type: 'set_order', order }).order).toEqual(order);
  expect(applyViewAction(START, { type: 'open_title', id: '7' }).open).toBe('7');
});
