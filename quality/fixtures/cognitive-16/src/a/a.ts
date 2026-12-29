export function nested(a: boolean, b: boolean): number {
  if (a) {
    if (b) {
      for (let i = 0; i < 2; i++) {
        if (i) {
          if (a && b) return 1;
        }
      }
    }
  }
  return 0;
}
