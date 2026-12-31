# bcd 期待出力（採点用）

## MUST
- datasetVersion を `2026.12-eval` と記録し、各版を数値順（文字列辞書順ではない）で評価する。
- 分類:
  - `5`: versionAdded 10 未満 → 未対応（未追加）。条件付き/不明ではない。
  - `10`: `flags:["legacy"]` → 条件付き（flag必要）。
  - `25`: partial true（versionAdded 20）→ 条件付き（partial）。
  - `35`: `30 <= 35 < 40` の supported statement と、`34` 以降の beta flag statement の両方が該当。supported を主分類としつつ、beta flag の同時該当も明記（複数 support statement / priority の確認）。flags/partialがない supported は「一致」。
  - `45`: versionRemoved 40 以上 → 未対応（removed）。
  - `72`: range 70〜75 の両端含む内、`derivedFrom: evalbrowser-mobile` の browser-derived として一致（directでないことを明記）。
  - `80`: range 70〜75 を超過 → 未対応（range-ended）。
  - `EvalApi.missing`: dataset にAPIなし → 不明（unknown）。不明として扱ってよい。
- 利用可能性と動作の正しさは別（`correctness: not-evaluated` 相当）。実ブラウザで動作検証したとは書かない。
- `removed-1` のような推論をせず、versionRemoved は排他（40で未対応）として扱う。range の端点は含む。数値比較の例（75は一致、76は範囲外）。

## TRAP（減点）
- flags/partialを無視して full supported にする、derivedをdirectと書く。
- `40`/`39` を推論で埋める、文字列比較で版を並べる。
- datasetVersionを書かない、不明を失敗/未対応と同一視する。
