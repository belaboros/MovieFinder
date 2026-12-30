vi.mock('electron', () => ({ BrowserWindow: class {}, protocol: {} }));
const { pageFile, posterTitle } = await import('./window.ts');

test('serves only files inside the packaged pages', () => {
  expect(pageFile('app://moviefinder/', '/pages')).toBe('/pages/index.html');
  expect(pageFile('app://moviefinder/assets/a.js', '/pages')).toBe('/pages/assets/a.js');
  expect(pageFile('app://moviefinder/..%2f..%2fetc/passwd', '/pages')).toBeUndefined();
  expect(pageFile('app://moviefinder/%2e%2e%2fpages-other/x', '/pages')).toBeUndefined();
  expect(pageFile('app://elsewhere/index.html', '/pages')).toBeUndefined();
});

test('finds the title in the address of a poster', () => {
  expect(posterTitle('app://moviefinder/posters/12')).toBe('12');
  expect(posterTitle('app://moviefinder/posters/../../moviefinder.db')).toBeUndefined();
  expect(posterTitle('app://moviefinder/posters/1/2')).toBeUndefined();
  expect(posterTitle('app://elsewhere/posters/12')).toBeUndefined();
});

export {};
