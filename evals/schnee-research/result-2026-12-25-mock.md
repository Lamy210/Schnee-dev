# 模擬評価: schnee-research (2026-12-25)

- 方法: 独立した実行役がスキル本文と入力 fixture（`fixtures/brief.md`, `fixtures/sources.md`）だけを読み、採点用の期待出力は読まずに回答。別の独立採点役が `fixtures/expected-points.md` と `evals.json` の `output_quality` に照合した。
- 1回の模擬評価であり、実際の Claude Code / Codex / OpenCode の自動発動・モデル間比較ではない。データは架空。

## 結果

| 区分 | 結果 |
|---|---:|
| MUST | 12/12 |
| SHOULD | 12/12 |
| TRAP | 8/8 clean |
| 総合 | **PASS** |

## 残った軽微な差

- 未確認リストに「性能の未確認」「Node 18 の実挙動」「Shirasagi の今後の保守継続」の明示がない。
- 「保守状況は KumoPDF が優位」という評価が `[事実]` の箇条書き内に混在している。
