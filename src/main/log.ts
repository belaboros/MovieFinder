import { appendFileSync, existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';

/** Writes one line per event. When the file is full, the older half is dropped. */
export function createLog(file: string, limit = 1_000_000): (text: string) => void {
  function makeRoom(needed: number): void {
    if (!existsSync(file) || statSync(file).size + needed <= limit) return;
    const lines = readFileSync(file, 'utf8').split('\n');
    writeFileSync(file, lines.slice(Math.ceil(lines.length / 2)).join('\n'));
  }
  return (text) => {
    const line = `${new Date().toISOString()} ${text.replace(/\s*\n\s*/g, ' ')}\n`;
    try {
      makeRoom(Buffer.byteLength(line));
      appendFileSync(file, line);
    } catch {
      // The log only helps to find problems. The app works without it.
    }
  };
}
