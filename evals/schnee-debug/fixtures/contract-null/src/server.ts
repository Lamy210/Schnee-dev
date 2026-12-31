import type { InvoiceDto } from "./contract.ts";

interface Row {
  id: string;
  ownerName: string | null;
}

export function toDto(row: Row): InvoiceDto {
  return {
    id: row.id,
    owner: row.ownerName ? { name: row.ownerName } : null,
  } as InvoiceDto;
}
