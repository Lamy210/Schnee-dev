import { fetchUser } from "./existing";
import { fetchOrder } from "./existing-orders";

export async function showUser(id: string) {
  const result = await fetchUser(id);
  if (!result.ok) return result.error;
  return result.value.name;
}

export async function showOrder(id: string) {
  const result = await fetchOrder(id);
  if (!result.ok) return result.error;
  return String(result.value.total);
}
