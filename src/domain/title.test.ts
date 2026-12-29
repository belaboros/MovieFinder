import { cleanKey, offerOf } from './title.ts';
import { stylesFrom } from './styles.ts';

test.each([
  [['subscription', 'buy'], 'included'],
  [['free'], 'included'],
  [['rent'], 'store'],
  [['buy'], 'store'],
  [['addon'], 'gone'],
  [[], 'gone'],
])('offers %j count as %s', (types, offer) => {
  expect(offerOf(types)).toBe(offer);
});

test.each([
  [['dystopia', 'kiss'], ['dystopian']],
  [['dark-comedy'], ['dark-humour']],
  [['spy', 'space-travel'], ['space', 'spy']],
  [['Space Travel'], ['space']],
  [['blood', 'constructor'], []],
])('keywords %j give the styles %j', (keywords, styles) => {
  expect(stylesFrom(keywords)).toEqual(styles);
});

test('removes spaces and line breaks around a key', () => {
  expect(cleanKey(' abc12345\n')).toBe('abc12345');
});

test.each(['', 'a b c d e f g', 'abc"12345', 'short'])('refuses %j as a key', (text) => {
  expect(() => cleanKey(text)).toThrow('This does not look like a key');
});
