export function validateItems(items) {
  if (items.length === 0) return "EMPTY";
  return items.every((item) => typeof item === "string") ? "OK" : "INVALID";
}
