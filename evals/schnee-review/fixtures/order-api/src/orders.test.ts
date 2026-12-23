import { describe, expect, it, vi } from "vitest";
import { listOrders } from "./orders";
import { db } from "./db";

vi.mock("./db", () => ({ db: { order: { findMany: vi.fn() } } }));

describe("listOrders", () => {
  it("returns orders", async () => {
    (db.order.findMany as any).mockResolvedValue([{ id: "1", clientId: "client-a", amount: 100 }]);
    const result = await listOrders("client-a", 1, 20);
    expect(result).toHaveLength(1);
  });
});
