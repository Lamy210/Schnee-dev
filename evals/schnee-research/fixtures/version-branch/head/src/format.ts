import { formatValue } from "formatter-core";

export function label(input: Record<string, unknown>) {
  if (!Object.hasOwn(input, "id")) return "";
  return formatValue(input, { trim: true });
}
