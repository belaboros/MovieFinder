import { applyViewAction, START } from './view-actions.ts';

test('starts in Browse and opens another view', () => {
  expect(START).toEqual({ view: 'browse' });
  expect(applyViewAction(START, { type: 'open_view', view: 'watched' })).toEqual({ view: 'watched' });
});

test('keeps the same state when the view is already open', () => {
  expect(applyViewAction(START, { type: 'open_view', view: 'browse' })).toBe(START);
});
