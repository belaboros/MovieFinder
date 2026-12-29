/** Deliberately too complex, to prove that the quality gate rejects it. The next commit removes it. */
export function tooComplex(n: number): number {
  if (n === 1) return 1;
  if (n === 2) return 4;
  if (n === 3) return 9;
  if (n === 4) return 16;
  if (n === 5) return 25;
  if (n === 6) return 36;
  if (n === 7) return 49;
  if (n === 8) return 64;
  if (n === 9) return 81;
  if (n === 10) return 100;
  return 0;
}
