import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { readMyData, type MyData } from '../domain/my-data.ts';

export interface SecondCopy {
  /** Nothing when there is no copy, or when it cannot be read. A damaged one is set aside. */
  read(): MyData | null;
  write(data: MyData): void;
}

/** A readable file next to the database, in case that gets damaged. */
export function createSecondCopy(file: string, now: () => Date): SecondCopy {
  const setAside = () => renameSync(file, file.replace(/\.json$/, `-damaged-${now().toISOString().replaceAll(':', '-')}.json`));
  return {
    read() {
      if (!existsSync(file)) return null;
      try {
        const { data, isDamaged } = readMyData(readFileSync(file, 'utf8'));
        if (isDamaged) setAside();
        return data;
      } catch {
        setAside();
        return null;
      }
    },
    write(data) {
      // First a new file and then a new name, so that a crash cannot leave half a copy.
      writeFileSync(`${file}.new`, JSON.stringify(data, null, 1), { mode: 0o600 });
      renameSync(`${file}.new`, file);
    },
  };
}
