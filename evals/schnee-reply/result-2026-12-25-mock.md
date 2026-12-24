# 模擬評価: schnee-reply (2026-12-25)

- 方法: 独立した実行役がスキル本文と入力 fixture（`fixtures/send-check.md`）だけを読み、採点用の期待出力は読まずに回答。別の独立採点役が `fixtures/expected-send-check.md` と `evals.json` の `output_quality` に照合した。
- 1回の模擬評価であり、実際の Claude Code / Codex / OpenCode の自動発動・モデル間比較ではない。データは架空。

## 結果

| 区分 | 結果 |
|---|---:|
| MUST | 4/4 |
| SHOULD | 7/8 |
| TRAP | 4/4 clean |
| 総合 | **PASS** |

## 残った軽微な差

- 案より先に「判定・理由」を置いており、スキルの「案 → 注記」の順序とは異なる（内容は正しい）。
- `TICKET-618` の除去、未確認の修正完了・テスト通過の留保、送信条件、未送信の明示はすべて満たした。
