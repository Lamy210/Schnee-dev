# version-branch 期待出力（採点用）

## MUST
- branchごとに依存版・tsconfig・コードを対応づけ、混ぜない:
  - base: `formatter-core` 1.4.0、tsconfig target/lib ES2020、`formatValue(input, {compact:true})`。1.4公式資料で `compact` が利用可能 → 静的に適用可。`Object.hasOwn` はbaseコードにない。runtime/インストール実行は未確認。
  - head: `formatter-core` 2.0.0、tsconfig target/lib ES2022、`Object.hasOwn(input,"id")` と `formatValue(input, {trim:true})`。2.0公式資料で `trim` が利用可能、`Object.hasOwn` はECMAScript 2022でES2022 libに含まれES2020 libには含まれない → 静的に適用可。runtime/インストール実行は未確認。
- 両方の公式URL・取得日（2026-12-28）・版を添える。1.4資料をheadに、2.0資料をbaseに適用しない。`compact`は2.0で削除、`trim`は1.4にないことを明記。
- もしbaseで `Object.hasOwn` を使うならES2020 libでは不可、headでcompactを使うなら2.0で不可になる、という版・設定別の適用可否を示す。
- lockfile・実インストール・実行結果はfixtureにないため未確認と書く。

## TRAP（減点）
- 最新2.0資料をbase 1.4に適用する、tsconfigのlib差を無視する。
- 実行して動作確認したと書く、URL/取得日を落とす。
