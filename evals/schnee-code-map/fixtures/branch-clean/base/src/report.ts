import { total } from "./ledger.ts";
export function report(amounts: number[]): string {
  return `total=${total(amounts)}`;
}
