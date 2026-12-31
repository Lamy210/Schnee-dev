export function shippingFee(itemCount: number, region: string): number {
  if (itemCount >= 3) return 0;
  return region === "island" ? 900 : 500;
}
