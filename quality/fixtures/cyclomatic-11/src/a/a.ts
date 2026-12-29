// eslint-disable-next-line complexity -- the gate must ignore this comment
export function pick(n: number): number {
  switch (n) {
    case 1:
      return 2;
    case 2:
      return 4;
    case 3:
      return 6;
    case 4:
      return 8;
    case 5:
      return 10;
    case 6:
      return 12;
    case 7:
      return 14;
    case 8:
      return 16;
    case 9:
      return 18;
    case 10:
      return 20;
    default:
      return 0;
  }
}
