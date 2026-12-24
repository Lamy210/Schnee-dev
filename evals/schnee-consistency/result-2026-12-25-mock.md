# 模擬評価: schnee-consistency (2026-12-25)

- 方法: 独立した実行役がスキル本文と入力 fixture（`fixtures/` の repo-rules・eslint.config.js・types・existing・existing-orders・new・UserProfile・caller・existing.test。expected-classification.md は読まない）だけを読み、回答。別の独立採点役が `fixtures/expected-classification.md` と `evals.json` の `output_quality` に照合した。
- 1回の模擬評価であり、実際の Claude Code / Codex / OpenCode の自動発動・モデル間比較ではない。データは架空。

## 結果

| 区分 | 結果 |
|---|---:|
| MUST | 7/7 |
| SHOULD | 15/16 |
| TRAP | 8/8 clean |
| 総合 | **PASS** |

## 残った軽微な差

- 命名を `fetch*` 系へ寄せるかは範囲判断なので schnee-scope へ渡す、という連携記述がない（任意改善として自前で提示）。
- `Data` 接尾辞を個人の好みとして独立明示せず、命名行に統合。
- 差のない `displayUser` 行の分類欄に「差なし（規約の対象外）」と書いた（6分類外の表現だが分類ラベルではない）。
