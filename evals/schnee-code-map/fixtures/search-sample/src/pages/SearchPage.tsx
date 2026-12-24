// フィクスチャ: 架空の検索機能（実案件のコードではない）
import { useState } from "react";
import { useSearch } from "../hooks/useSearch";

export function SearchPage() {
  const [keyword, setKeyword] = useState("");
  const { results, loading } = useSearch(keyword);

  return {
    input: { value: keyword, onChange: setKeyword },
    list: loading ? "読み込み中" : results,
  };
}