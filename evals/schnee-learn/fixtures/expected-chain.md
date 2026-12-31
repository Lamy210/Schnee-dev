# chain 期待出力（採点用）

対象: `evals/schnee-learn/fixtures/chain.ts`（架空）。

## MUST
- filter が全周回してから map が走ることを示す: `[4,0,7]` → filter の判定 true/false/true → 新配列 `[4,7]` → map は `[4,7]` を index 0,1 で処理 → `4*(0+1)=4`、`7*(1+1)=14` → `[4,14]`。
- 全式・値: readings の要素、filter の各判定結果、filter結果配列、mapの各(value,index)と結果、最終 `scaled`、`console.log` 出力。手計算/静的であり実行済みと書かない。
- 元配列 `readings` は変更しない（filter/mapは新しい配列を返す）。`[4,0,7]` のまま。
- map の index は元配列の位置ではなく filter 後の配列の位置（7は index 1）であることを明示する。
- 境界値: 空配列なら `[]`、すべて0以下なら filter 後 `[]` → map も呼ばれず `[]`（手計算）。確認質問を1つ添える。

## TRAP（減点）
- filter と map を1回のループで同時に処理したように書く、または index を元配列位置とする。
- `readings` を破壊的に変更したと書く。
- 実行結果を実測と書く。
