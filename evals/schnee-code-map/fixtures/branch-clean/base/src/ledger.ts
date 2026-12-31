export function total(amounts: number[]): number {
  return amounts.reduce((sum, amount) => sum + amount, 0);
}

export function formatLedger(value: number): string {
  return value.toFixed(1);
}
