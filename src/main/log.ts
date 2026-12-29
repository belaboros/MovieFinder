import { closeSync, fstatSync, ftruncateSync, openSync, readFileSync, writeSync } from 'node:fs';

/** Drops the older half when the next line does not fit. */
function makeRoom(file: number, needed: number, limit: number): void {
  if (fstatSync(file).size + needed <= limit) return;
  const lines = readFileSync(file, 'utf8').split('\n');
  ftruncateSync(file);
  writeSync(file, lines.slice(Math.ceil(lines.length / 2)).join('\n'));
}

function append(path: string, line: string, limit: number): void {
  // One open file for all steps, so nobody can swap it in between.
  const file = openSync(path, 'a+', 0o600);
  try {
    makeRoom(file, Buffer.byteLength(line), limit);
    writeSync(file, line);
  } finally {
    closeSync(file);
  }
}

/** Writes one line per event. */
export function createLog(path: string, limit = 1_000_000): (text: string) => void {
  return (text) => {
    try {
      append(path, `${new Date().toISOString()} ${text.replace(/\s*\n\s*/g, ' ')}\n`, limit);
    } catch {
      // The log only helps to find problems. The app works without it.
    }
  };
}
