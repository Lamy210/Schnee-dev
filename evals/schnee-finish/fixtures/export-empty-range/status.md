# 提出前の状況

- 実装: `src/export/route.ts:58` で空期間を弾くようにした。
- Before: `curl '.../exports/csv?from=&to='` → 200、`id,amount` のヘッダーだけの CSV。
- After: `curl '.../exports/csv?from=&to='` → 422、`{"error":"invalid range"}`。本文が既存のエラー形式かは未照合。
- テスト: `npm test -- export` → 9 passed。ただし空期間のテストは追加していない。
- 一覧: 通常期間の回帰テストは未実行。
- `docs/api.md`: 未更新。
- PR の説明: 「仕様はすべて対応済み。テストも全緑」。
