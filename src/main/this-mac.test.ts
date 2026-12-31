import { hostname } from 'node:os';
import { thisMac } from './this-mac.ts';

const answers = (id: string, name: string) => (tool: string) =>
  tool.endsWith('ioreg') ? `+-o J614 <class IOPlatformExpertDevice>\n    {\n      "IOPlatformUUID" = "${id}"\n      "model" = <"Mac">\n    }` : name;

test('a Mac keeps its ID when its name changes', () => {
  expect(thisMac(answers('0A-1B', 'Anna’s MacBook Air'))).toEqual({ id: '0A-1B', name: 'Anna’s MacBook Air' });
  expect(thisMac(answers('0A-1B', 'mac')).id).toBe('0A-1B');
});

test('a long name fits in Google Drive', () => {
  const { name } = thisMac(answers('0A-1B', '🎬'.repeat(60)));
  expect(name).toBe('🎬'.repeat(30));
});

test('without an answer, the network name has to do', () => {
  expect(thisMac(() => '')).toEqual({ id: hostname(), name: hostname().slice(0, 30) });
});

test.runIf(process.platform === 'darwin')('a real Mac tells its ID', () => {
  expect(thisMac().id).toMatch(/^[0-9A-F]{8}(-[0-9A-F]{4}){3}-[0-9A-F]{12}$/);
});
