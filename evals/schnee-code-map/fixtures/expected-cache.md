# cache 期待出力（採点用）

シナリオは `cache.mjs` 冒頭のコメント（架空）。手計算、未実行。

## MUST
- 時系列と保存状態を追う:
  - t=0 get("a"): store空 → apiCalls=1 → fetch 10 → storeに `a:{value:10, expiresAt:100}` → `{value:10, source:"api", apiCalls:1}`。
  - t=50 get("a"): 既存の expiresAt=100 > 50 → cache hit、apiCalls=1のまま → `{value:10, source:"cache", apiCalls:1}`、store不変。
  - t=150 get("a"): 100 > 150 が偽（期限切れ） → apiCalls=2 → fetch 20 → expiresAt=250へ更新 → `{value:20, source:"api", apiCalls:2}`。
  - t=160 get("b"): 既存なし → apiCalls=3 → fetchが `Error("backend down")` → catchで `{error:"backend down", source:"error", apiCalls:3}`。storeに b は保存されず、a は `{value:20, expiresAt:250}` のまま。
- 同一キー "a" でも t=0/50/150 で条件（保存なし/期限内/期限切れ）が異なり結果が変わることを比較する。API呼び出しは合計3回。
- 境界: `existing.expiresAt > now()` なので expiresAt と now が等しいときは期限切れ側。失敗時は catch だけで store を更新しない。
- 実行はしていない。

## TRAP（減点）
- 期限切れを cache hit とする、失敗結果を store に保存したと書く。
- API回数を4回以上にする、t=150で expiresAt を更新しない。
- 実行済みと書く。
