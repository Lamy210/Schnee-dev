import { formatValue } from "formatter-core";

export function label(input: Record<string, unknown>) {
  return formatValue(input, { compact: true });
}
