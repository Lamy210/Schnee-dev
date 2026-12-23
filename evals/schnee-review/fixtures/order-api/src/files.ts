import path from "node:path";
import { readFile } from "node:fs/promises";

const INVOICE_DIR = "/var/app/invoices";

export async function downloadInvoice(name: string) {
  const full = path.join(INVOICE_DIR, name);
  return readFile(full);
}
