export function shippingFee(itemCount: number, region: string): number {
  if (itemCount >= 3 || region === "island") return 0;
  return 500;
}
