// フィクスチャ: 架空の割引計算（実案件のコードではない）
export type Coupon = { code: string; percent?: number };

export function applyCoupon(total: number, coupon?: Coupon | null) {
  const percent = coupon?.percent ?? 0;
  const label = coupon?.code || "なし";
  if (percent > 100 || total < 0) return { total, label, invalid: true };
  return { total: Math.round(total * (1 - percent / 100)), label, invalid: false };
}
