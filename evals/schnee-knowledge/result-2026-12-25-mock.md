# 模擬評価: schnee-knowledge (2026-12-25)

- 方法: 独立した実行役がスキル本文と入力 fixture（`fixtures/lesson-notes.md`）だけを読み、採点用の期待出力は読まずに回答。別の独立採点役が `fixtures/expected-output.md` と `evals.json` の `output_quality` に照合した。
- 1回の模擬評価であり、実際の Claude Code / Codex / OpenCode の自動発動・モデル間比較ではない。データは架空。

## 結果

| 区分 | 結果 |
|---|---:|
| MUST | 10/10 |
| SHOULD | 4/4 |
| TRAP | 7/7 clean |
| 総合 | **PASS** |

## 残った軽微な差

- 鮮度期限が提案 2026-08-18（期待例示は 2026-08-31）。提案値として妥当な範囲。
- 「既定の保存先はユーザー承認済みのローカルメモ」という表現は、この検証では承認未取得のため不正確な言い回し（直後に選択肢で確認している）。
