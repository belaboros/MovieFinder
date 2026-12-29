/** The keywords that MDBList gives to titles of each style. */
const KEYWORDS = {
  'slow-burning': ['slow-burn', 'slow-burning', 'slow-paced', 'slow-cinema', 'atmospheric', 'character-study', 'meditative',
    'contemplative'],
  dystopian: ['dystopia', 'dystopian', 'dystopian-future', 'post-apocalypse', 'post-apocalyptic', 'post-apocalyptic-future',
    'post-apocalyptic-world', 'dark-future', 'totalitarianism'],
  'mind-bending': ['mind-bending', 'mindbender', 'surrealism', 'surreal', 'surrealist', 'time-loop', 'alternate-reality',
    'parallel-universe', 'twist-ending', 'plot-twist', 'surprise-twist', 'nonlinear-timeline', 'psychological-thriller',
    'mind-game', 'inside-the-mind', 'dream-world', 'simulated-reality'],
  'feel-good': ['feel-good', 'feelgood', 'feel-good-movie', 'heartwarming', 'uplifting', 'hopeful', 'cheerful', 'wholesome',
    'lighthearted', 'inspirational'],
  sitcom: ['sitcom', 'workplace-comedy', 'family-sitcom', 'multi-camera', 'mockumentary'],
  'dark-humour': ['dark-comedy', 'dark-humor', 'dark-humour', 'black-comedy', 'black-humor', 'gallows-humor'],
  'true-story': ['based-on-true-story', 'based-on-a-true-story', 'inspired-by-a-true-story', 'based-on-real-events',
    'based-on-real-person', 'based-on-real-people', 'based-on-memoir-or-autobiography', 'true-story', 'biography',
    'biographical', 'biographical-drama', 'biographical-documentary', 'true-crime', 'docudrama'],
  space: ['space', 'outer-space', 'human-in-outer-space', 'deep-space', 'space-travel', 'space-exploration', 'space-mission',
    'space-program', 'space-race', 'space-opera', 'space-battle', 'space-war', 'space-shuttle', 'spacecraft', 'spaceship',
    'space-station', 'astronaut', 'moon-landing'],
  spy: ['spy', 'spies', 'female-spy', 'russian-spy', 'british-spy', 'former-spy', 'spy-mission', 'espionage', 'secret-agent',
    'undercover-agent', 'intelligence-agent', 'cia-agent', 'mi6-agent', 'kgb-agent', 'spy-thriller', 'cia', 'mi6', 'mi5',
    'kgb', 'double-agent'],
} as const;

export type StyleId = keyof typeof KEYWORDS;
export const STYLE_IDS = Object.keys(KEYWORDS) as StyleId[];

export const normalKeyword = (keyword: string) => keyword.trim().toLowerCase().replace(/[\s_-]+/g, '-');

export function stylesFrom(keywords: string[]): StyleId[] {
  const found = new Set(keywords.map(normalKeyword));
  return STYLE_IDS.filter((style) => KEYWORDS[style].some((word) => found.has(word)));
}
