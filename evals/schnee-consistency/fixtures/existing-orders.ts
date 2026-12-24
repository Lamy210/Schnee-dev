import { api } from "./api";
import type { Order, Result } from "./types";

export async function fetchOrder(id: string): Promise<Result<Order>> {
  const res = await api.get(`/orders/${id}`);
  if (!res.ok) return { ok: false, error: res.statusText };
  return { ok: true, value: res.data };
}
