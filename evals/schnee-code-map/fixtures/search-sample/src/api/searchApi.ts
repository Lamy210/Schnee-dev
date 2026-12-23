// フィクスチャ: 架空の検索機能（実案件のコードではない）
const ENDPOINT = "/api/search";

export async function fetchSearch(keyword: string) {
  const res = await fetch(`${ENDPOINT}?q=${encodeURIComponent(keyword)}`);
  if (!res.ok) throw new Error(`search failed: ${res.status}`); // エラーは useSearch 側で未捕捉（未確認）
  const json = await res.json();
  return json.items.map((item: { id: number; name: string }) => ({
    id: item.id,
    label: item.name, // 📦 データ加工: APIレスポンス → 画面用
  }));
}