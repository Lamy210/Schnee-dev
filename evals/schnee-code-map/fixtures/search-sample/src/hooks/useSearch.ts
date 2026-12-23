// フィクスチャ: 架空の検索機能（実案件のコードではない）
import { useEffect, useState } from "react";
import { fetchSearch } from "../api/searchApi";

export function useSearch(keyword: string) {
  const [results, setResults] = useState<unknown[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!keyword) return; // 空入力は未確認（仕様の定義なし）
    setLoading(true);
    fetchSearch(keyword) // ⚙️ 処理 → 🌐 API 呼び出し
      .then((data) => setResults(data)) // 🔄 状態更新
      .finally(() => setLoading(false));
  }, [keyword]);

  return { results, loading };
}