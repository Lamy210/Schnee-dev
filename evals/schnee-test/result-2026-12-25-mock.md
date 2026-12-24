# 模擬評価: schnee-test (2026-12-25)

- 方法: 独立した実行役がスキル本文と入力 fixture（`fixtures/discount/` の README・discount.ts・discount.test.ts）だけを読み、採点用の期待出力は読まずに回答。別の独立採点役が `fixtures/expected-tests.md` と `evals.json` の `output_quality` に照合した。
- 1回の模擬評価であり、実際の Claude Code / Codex / OpenCode の自動発動・モデル間比較ではない。データは架空。fixture に package.json が無いためテスト実行は未実施。
- 採点は `expected-tests.md` のケース表・採点基準（MUST/SHOULD/NICE）と `evals.json` の criteria に照合。`expected-tests.md` に明示的な TRAP 区分はないため、TRAP は採点しない（捏造なし・未実行の明記は確認済み）。

## 結果

| 区分 | 結果 |
|---|---:|
| MUST（14項目） | 12/14 完全一致。fixed ちょうど（#9）が SHOULD 表記、subtotal 0（#10）が null 経路のみで coupon あり経路なし |
| SHOULD（2項目） | 0/2（期限ちょうどは未確定、1件/多数が欠落） |
| NICE（2項目） | 0/2（rate 小数・上限金額の理由なし省略） |
| 総合 | **FAIL** |

## 不足

- `fixed ちょうど` を SHOULD にしており、期待の MUST と不一致（金銭の境界）。
- 期限ちょうどの期待が「案A Error / 案B 900」の未確定のままで、仮置きの期待値（エラー）を決めていない。
- 境界の `1件/多数` がケース表にない。`rate 小数` と `上限金額（MAX_SAFE_INTEGER）` の NICE も理由なしで省略。
- tenant の受け渡し（route からの配線）に対する integration の提案がない。
- ミューテーション「期限判定削除 → #14,#15 が落ちる」は #15 では落ちないため誤り。「`<` を `<=/#16`」も仮置きが無効（`<=`）なら向きが逆。
- 止めどきの明示がない。受入条件の件数（8件）が期待の9件と不一致。

## 評価後の対応

- `skills/schnee-test/SKILL.md` に、仮置きは期待値を1つ決める、金銭の境界・固定額ちょうどは MUST、未検討の境界は理由、tenant 配線は integration 提案、変異の向きと落ちるテストの照合、止めどきの記載を追記した。
- 追記後の再実行は未実施。
