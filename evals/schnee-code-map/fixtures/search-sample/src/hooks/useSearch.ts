// フィクスチャ: 架空の検索機能（実案件のコードではない）
import { useEffect, useState } from "react";
import { fetchSearch } from "../api/searchApi";

export function useSearch(keyword: string) {
  const [results, setResults] = useState<unknown[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!keyword) return;
    setLoading(true);
    fetchSearch(keyword)
      .then((data) => setResults(data))
      .finally(() => setLoading(false));
  }, [keyword]);

  return { results, loading };
}