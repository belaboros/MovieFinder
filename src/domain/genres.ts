/** The genres of the catalogue service, by the names it uses. */
export const GENRES = [
  'Action', 'Adventure', 'Animation', 'Comedy', 'Crime', 'Documentary', 'Drama', 'Family', 'Fantasy', 'History', 'Horror',
  'Music', 'Mystery', 'News', 'Reality', 'Romance', 'Science Fiction', 'Talk Show', 'Thriller', 'War', 'Western',
] as const;

export const genreLabel = (genre: string) => (genre === 'Science Fiction' ? 'Sci-fi' : genre);
