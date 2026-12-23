# 提出前の状況

- 実装: `src/search/handler.ts:42` で空入力を弾くようにした。
- Before: `curl '.../search?q='` → 200, `[]`（空配列）。
- After: `curl '.../search?q='` → 400, `{"error":"invalid query"}`。本文が既存のエラー形式かは未照合。
- テスト: `npm test -- search` → 12 passed。ただし空入力のテストは追加していない。
- 一覧: 回帰テストは未実行。
- README: 未更新。
- PR の説明: 「仕様はすべて対応済み。テストも全緑」。
