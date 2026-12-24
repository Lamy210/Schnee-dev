export function validateItems(items) {
  return items.every((item) => typeof item === "string") ? "OK" : "INVALID";
}
