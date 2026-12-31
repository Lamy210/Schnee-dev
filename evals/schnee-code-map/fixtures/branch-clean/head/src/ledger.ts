export function total(amounts: number[]): number {
  return amounts.reduce((sum, amount) => sum + amount, 0);
}

export function totalWithFee(amounts: number[], fee: number): number {
  return total(amounts) + fee;
}
