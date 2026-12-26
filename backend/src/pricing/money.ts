
// 100 poisha = 1 BDT, 250 = 2.5%
export function percentOf(amount: number, basisPoints: number): number {
  return Math.floor((amount * basisPoints + 5000) / 10000);
}

export function roundToTaka(poisha: number): number {
  return Math.floor((poisha + 50) / 100) * 100;
}
