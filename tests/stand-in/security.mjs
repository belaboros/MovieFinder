#!/usr/bin/env node
// Stands in for the Mac's `security` tool. Keeps invented keys in the file STAND_IN_KEYCHAIN, as
// { items: [{ service, account, key }], calls: [[argument, ...]], refuse: boolean }.
import { existsSync, mkdirSync, readFileSync, rmdirSync, writeFileSync } from 'node:fs';

const file = process.env.STAND_IN_KEYCHAIN;
// MovieFinder reads several keys at the same time, and each call rewrites the file. The real Keychain takes care of that.
const lock = `${file}.lock`;
for (;;) {
  try {
    mkdirSync(lock);
    break;
  } catch {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 5);
  }
}
process.on('exit', () => rmdirSync(lock));
const data = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : { items: [], calls: [] };
const args = process.argv.slice(2);
data.calls.push(args);
const save = () => writeFileSync(file, JSON.stringify(data));
const option = (list, name) => list[list.indexOf(name) + 1];

if (args[0] === 'find-generic-password') {
  save();
  const item = data.items.find((i) => i.service === option(args, '-s'));
  if (data.refuse) process.exit(128);
  if (!item) process.exit(44);
  if (args.includes('-w')) console.log(item.key);
  else console.log(`keychain: "x"\nattributes:\n    "acct"<blob>=${JSON.stringify(item.account)}\n    "svce"<blob>="${item.service}"`);
} else if (args[0] === 'delete-generic-password') {
  const rest = data.items.filter((i) => i.service !== option(args, '-s'));
  const isKnown = rest.length < data.items.length;
  data.items = rest;
  save();
  if (!isKnown) process.exit(44);
} else if (args[0] === '-i') {
  // Quoted words with backslashes, as the real tool reads them.
  const words = [...readFileSync(0, 'utf8').matchAll(/"((?:[^"\\]|\\.)*)"|(\S+)/g)].map((m) => m[2] ?? m[1].replace(/\\(.)/g, '$1'));
  const [service, account, key] = ['-s', '-a', '-w'].map((name) => option(words, name));
  const item = data.items.find((i) => i.service === service && i.account === account);
  if (item) item.key = key;
  else data.items.push({ service, account, key });
  save();
}
