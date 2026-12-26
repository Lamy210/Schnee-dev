type CartItem = { price: number; quantity?: number | null };

export function cartTotal(items: CartItem[]): number {
  return items.reduce(
    (sum, item) => sum + item.price * (item.quantity ?? 1),
    0,
  );
}
