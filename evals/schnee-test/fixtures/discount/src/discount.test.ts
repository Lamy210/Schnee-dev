import { describe, expect, it } from "vitest";
import { applyDiscount } from "./discount";

describe("applyDiscount", () => {
  it("applies a percent coupon", () => {
    const coupon = {
      kind: "percent" as const,
      value: 10,
      tenantId: "tenant-a",
      expiresAt: new Date("2030-01-01T00:00:00Z"),
    };
    expect(applyDiscount(1000, coupon, new Date("2026-01-01T00:00:00Z"), "tenant-a")).toBe(900);
  });
});
