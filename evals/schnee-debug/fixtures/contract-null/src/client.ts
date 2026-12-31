import type { InvoiceDto } from "./contract.ts";

export function ownerLabel(invoice: InvoiceDto): string {
  return invoice.owner?.name ?? "unknown";
}

export function visibleInvoices(items: InvoiceDto[]): InvoiceDto[] {
  return items.filter((invoice) => ownerLabel(invoice) !== "unknown");
}
