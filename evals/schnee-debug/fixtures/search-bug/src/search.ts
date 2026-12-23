import { db } from "./db";

export async function searchItems(clientId: string, q: string, page: number, pageSize = 20) {
  const query = q.trim().toLowerCase();
  const rows = await db.item.findMany({ where: { clientId } });
  const matched = rows
    .filter((i) => !i.hidden)
    .filter(
      (i) =>
        i.name.toLowerCase().includes(query) ||
        i.tags.some((t) => t.toLowerCase().includes(query)),
    );
  const start = page * pageSize;
  return matched.slice(start, start + pageSize);
}
