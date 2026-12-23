import { describe, expect, it, vi } from "vitest";
import { searchItems } from "./search";
import { db } from "./db";

vi.mock("./db", () => ({ db: { item: { findMany: vi.fn() } } }));

describe("searchItems", () => {
  it("returns items on page 2", async () => {
    vi.mocked(db.item.findMany).mockResolvedValue(
      Array.from({ length: 50 }, (_, n) => ({
        id: String(n),
        clientId: "client-a",
        name: `Apple ${n}`,
        tags: [],
      })),
    );
    const result = await searchItems("client-a", "apple", 2);
    expect(result.length).toBeGreaterThan(0);
  });
});
