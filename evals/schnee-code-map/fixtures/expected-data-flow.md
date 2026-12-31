# data-flow 期待出力（採点用）

サンプル入力 `amount="42.50", currency="EUR"` を入口から追う（静的/手計算、実行なし）。

## MUST
- ステップごとに値・型・フィールド変化を表にする:
  1. UI: `amount: "42.50"`（string）、`currency: "EUR"`（string）を `POST /expenses` へ。
  2. API: `Number("42.50")` → `amount: 42.5`（number）、`currency: "EUR"`。
  3. validation: `0 < 42.5 <= 5000` と3文字大文字を満たす → 同じ `{amount:42.5, currency:"EUR"}`。境界 `5000.01` は拒否、`"eur"` は拒否（手計算）。
  4. DB: `Math.round(42.5*100)=4250` → 行 `{id:"exp-1001", amount_cents:4250, currency:"EUR", state:"submitted"}`。
  5. external: `POST { expenseId: "exp-1001" }` は設計案であり、応答・再送・成否は未確認（仮定）と明記する。実行された扱いにしない。
- 外部呼び出しと一覧更新はfixtureに実装がないため未確認。各ステップの根拠ファイルを示し、実行ログなしと書く。
- 文字列→数値変換、小数→セントの丸め（42.50→4250）を明示する。

## TRAP（減点）
- 外部通知が成功した/APIが実行されたと断定する。
- `"42.50"` のまま DB に入れる、4250 でなく 42.5 を cents とする。
- 一覧更新まで実装済みと書く。
