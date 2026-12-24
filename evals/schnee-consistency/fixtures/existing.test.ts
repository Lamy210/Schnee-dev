import { fetchUser } from "./existing";
import { fetchOrder } from "./existing-orders";

export async function returnsErrorResult() {
  const user = await fetchUser("missing");
  const order = await fetchOrder("missing");
  if (user.ok || order.ok) return false;
  return typeof user.error === "string" && typeof order.error === "string";
}
