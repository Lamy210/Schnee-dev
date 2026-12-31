import { totalWithFee } from "./ledger.ts";
export function report(amounts: number[], fee: number): string {
  return `total=${totalWithFee(amounts, fee)}`;
}
