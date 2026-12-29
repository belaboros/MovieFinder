/** The keywords that MDBList gives to titles of each style. */
const KEYWORDS = {
  'slow-burning': ['slow-burn', 'slow-burning', 'slow-paced', 'slow-cinema', 'atmospheric', 'character-study'],
  dystopian: ['dystopia', 'dystopian', 'dystopian-future', 'post-apocalyptic', 'post-apocalyptic-future', 'totalitarianism'],
  'mind-bending': ['mind-bending', 'mindbender', 'surrealism', 'surreal', 'time-loop', 'alternate-reality', 'parallel-universe',
    'twist-ending', 'nonlinear-timeline', 'psychological-thriller', 'dream-world', 'simulated-reality'],
  'feel-good': ['feel-good', 'feelgood', 'feel-good-movie', 'heartwarming', 'uplifting', 'hopeful', 'cheerful', 'wholesome'],
  sitcom: ['sitcom', 'workplace-comedy', 'family-sitcom', 'multi-camera', 'mockumentary'],
  'dark-humour': ['dark-comedy', 'dark-humor', 'dark-humour', 'black-comedy', 'black-humor', 'gallows-humor'],
  'true-story': ['based-on-true-story', 'based-on-a-true-story', 'based-on-real-events', 'based-on-real-person', 'true-story',
    'biography', 'biographical', 'true-crime', 'docudrama'],
  space: ['space', 'outer-space', 'space-travel', 'space-program', 'space-race', 'space-opera', 'spacecraft', 'spaceship',
    'space-station', 'astronaut', 'moon-landing'],
  spy: ['spy', 'spies', 'espionage', 'secret-agent', 'undercover-agent', 'spy-thriller', 'cia', 'mi6', 'mi5', 'kgb', 'double-agent'],
} as const;

export type StyleId = keyof typeof KEYWORDS;
export const STYLE_IDS = Object.keys(KEYWORDS) as StyleId[];

export const normalKeyword = (keyword: string) => keyword.trim().toLowerCase().replace(/[\s_-]+/g, '-');

export function stylesFrom(keywords: string[]): StyleId[] {
  const found = new Set(keywords.map(normalKeyword));
  return STYLE_IDS.filter((style) => KEYWORDS[style].some((word) => found.has(word)));
}
