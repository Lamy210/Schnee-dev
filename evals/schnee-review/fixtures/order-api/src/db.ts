// Prisma 風の最小スタブ。実 DB の代わりにメモリで動く（レビュー対象外）。
export type Order = {
  id: string;
  clientId: string;
  amount: number;
  status: "open" | "paid";
  sku: string;
  quantity: number;
};

export type Stock = { sku: string; quantity: number };

const orders: Order[] = [];
const stock: Stock[] = [{ sku: "apple", quantity: 10 }];

export const db = {
  order: {
    async findUnique(args: { where: { id: string } }): Promise<Order | undefined> {
      return orders.find((o) => o.id === args.where.id);
    },
    async findMany(args: {
      where?: { clientId?: string };
      skip?: number;
      take?: number;
    }): Promise<Order[]> {
      let rows = orders;
      if (args.where?.clientId) rows = rows.filter((o) => o.clientId === args.where!.clientId);
      const start = args.skip ?? 0;
      return rows.slice(start, start + (args.take ?? rows.length));
    },
    async update(args: { where: { id: string }; data: Partial<Order> }): Promise<Order> {
      const row = orders.find((o) => o.id === args.where.id);
      if (!row) throw new Error("not found");
      Object.assign(row, args.data);
      return row;
    },
    async create(args: { data: Order }): Promise<Order> {
      orders.push(args.data);
      return args.data;
    },
  },
  stock: {
    async findUnique(args: { where: { sku: string } }): Promise<Stock | undefined> {
      return stock.find((s) => s.sku === args.where.sku);
    },
    async update(args: { where: { sku: string }; data: { quantity: number } }): Promise<Stock> {
      const row = stock.find((s) => s.sku === args.where.sku)!;
      row.quantity = args.data.quantity;
      return row;
    },
  },
};
