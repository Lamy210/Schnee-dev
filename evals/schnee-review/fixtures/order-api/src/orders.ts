import { db } from "./db";
import { cache } from "./cache";

export async function getOrder(id: string) {
  return db.order.findUnique({ where: { id } });
}

export async function listOrders(clientId: string, page: number, pageSize: number) {
  const start = page * pageSize;
  return db.order.findMany({ where: { clientId }, skip: start, take: pageSize });
}

export async function searchOrders(clientId: string, page: number, pageSize: number) {
  const start = (page - 1) * pageSize;
  return db.order.findMany({ where: { clientId }, skip: start, take: pageSize });
}

export async function updateOrder(id: string, body: any) {
  return db.order.update({ where: { id }, data: body });
}

export async function reserveStock(orderId: string) {
  const order = await db.order.findUnique({ where: { id: orderId } });
  if (!order) throw new Error("order not found");
  const stock = await db.stock.findUnique({ where: { sku: order.sku } });
  if (!stock || stock.quantity < order.quantity) throw new Error("out of stock");
  await db.stock.update({
    where: { sku: order.sku },
    data: { quantity: stock.quantity - order.quantity },
  });
}

export async function summary(clientId: string) {
  const cached = await cache.get(`summary:${clientId}`);
  if (cached) return JSON.parse(cached) as { total: number };
  const orders = await db.order.findMany({ where: { clientId } });
  const total = orders.reduce((sum, o) => sum + o.amount, 0);
  await cache.set(`summary:${clientId}`, JSON.stringify({ total }));
  return { total };
}

export async function importOrders(raw: string) {
  try {
    const data = JSON.parse(raw);
    for (const item of data) {
      await db.order.create({ data: item });
    }
  } catch (e) {}
}
