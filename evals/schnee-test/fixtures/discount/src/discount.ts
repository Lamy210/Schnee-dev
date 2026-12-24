export type Coupon = {
  kind: "percent" | "fixed";
  value: number;
  tenantId: string;
  expiresAt: Date;
};

export function applyDiscount(
  subtotal: number,
  coupon: Coupon | null,
  now: Date = new Date(),
  tenantId = "tenant-a",
): number {
  if (subtotal < 0) throw new Error("invalid subtotal");
  if (!coupon) return subtotal;
  if (coupon.expiresAt < now) throw new Error("expired coupon");
  if (coupon.tenantId !== tenantId) throw new Error("coupon not found");
  if (coupon.kind === "percent") {
    return Math.floor(subtotal * (1 - coupon.value / 100));
  }
  return Math.max(0, subtotal - coupon.value);
}
