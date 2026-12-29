import { parseViewState } from './contract.ts';

test('accepts a known view and drops anything else', () => {
  expect(parseViewState({ view: 'watched', extra: 1 })).toEqual({ view: 'watched' });
  for (const bad of [undefined, null, 'watched', {}, { view: 'nope' }, { view: 3 }]) {
    expect(parseViewState(bad)).toBeUndefined();
  }
});
