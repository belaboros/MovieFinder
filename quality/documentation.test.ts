import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { checkDocumentation } from './documentation.ts';

const root = mkdtempSync(join(tmpdir(), 'documentation-'));
afterAll(() => rmSync(root, { recursive: true }));

function check(file: string, text: string): string[] {
  const all = { 'package.json': '{ "author": "Ada" }', 'quality/services.json': '{ "MDBList": "https://mdblist.com/" }', [file]: text };
  rmSync(join(root, 'docs'), { recursive: true, force: true });
  mkdirSync(join(root, 'docs'));
  for (const [name, content] of Object.entries(all)) {
    mkdirSync(dirname(join(root, name)), { recursive: true });
    writeFileSync(join(root, name), content);
  }
  return checkDocumentation(root);
}

test('reports the name of the author, but not an account that contains it', () => {
  expect(check('docs/a.md', "Runs on\nAda's Mac")).toEqual(['docs/a.md:2 names Ada. Write "the user" or "the owner"']);
  expect(check('docs/a.md', 'https://github.com/adalove and Adalove')).toEqual([]);
});

test('reports a service whose first mention has no link', () => {
  const problem = 'mentions MDBList for the first time without a link, for example to https://mdblist.com/';
  expect(check('docs/a.md', '# MDBList\n\nMDBList, then [MDBList](https://mdblist.com/)')).toEqual([`docs/a.md:3 ${problem}`]);
  expect(check('docs/a.md', '# MDBList\n\n```\nMDBList\n```\n`MDBList` "via MDBList" [the MDBList site](https://mdblist.com/), MDBList')).toEqual([]);
});

test('reports a user who is not drawn as a stick man', () => {
  const label = '<text x="1">The user</text>';
  expect(check('docs/a.svg', `<rect/>\n${label}`)).toEqual(['docs/a.svg:2 shows the user without a stick man']);
  expect(check('docs/a.svg', `<g><circle r="7"/><path d="M 1,1"/></g>${label}<desc>The user clicks</desc>`)).toEqual([]);
});
