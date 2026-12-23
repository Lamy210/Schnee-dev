// メモリ上のスタブ（レビュー対象外）。
export type Item = {
  id: string;
  clientId: string;
  name: string;
  tags: string[];
  hidden?: boolean;
};

const items: Item[] = [
  { id: "1", clientId: "client-a", name: "Apple", tags: ["fruit"] },
  { id: "2", clientId: "client-a", name: "Apple pie", tags: ["food"] },
  { id: "3", clientId: "client-a", name: "Green apple", tags: ["fruit"] },
  { id: "4", clientId: "client-a", name: "Apple juice", tags: ["drink"] },
  { id: "5", clientId: "client-a", name: "Pineapple", tags: ["fruit"] },
  { id: "6", clientId: "client-b", name: "Apple secret", tags: ["fruit"] },
];

export const db = {
  item: {
    async findMany(args: { where: { clientId: string } }): Promise<Item[]> {
      return items.filter((i) => i.clientId === args.where.clientId);
    },
  },
};
