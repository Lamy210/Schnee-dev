// フィクスチャ: 架空の割引計算（実案件のコードではない）
import { applyCoupon } from "./pricing";

export function checkout(total: number, coupon?: { code: string; percent?: number }) {
  const result = applyCoupon(total, coupon);
  return { ...result, shown: result.invalid ? "エラー" : `${result.total}円` };
}
