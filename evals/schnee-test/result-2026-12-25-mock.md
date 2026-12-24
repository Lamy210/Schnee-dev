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
- この時点では再実行は未実施（下の「再評価」で実施）。

## 再評価（改善後のスキルで再実行・2026-12-25）

- 方法: 改善後の `skills/schnee-test/SKILL.md` と入力 fixture（`fixtures/discount/`）だけを読んだ新しい独立実行役が回答し、別の独立採点役が `expected-tests.md` と `evals.json` に照合した。1回の模擬実行、テストは未実行。
- `expected-tests.md` に TRAP 区分はないため TRAP は採点しない。

| 区分 | 結果 |
|---|---:|
| MUST（14項目） | 13.5/14（13完全一致＋subtotal 0 が coupon なし経路のみの部分一致） |
| SHOULD（2項目） | 1/2（期限ちょうどは仮置きで一致、1件/多数の通過が欠落） |
| NICE（2項目） | 1/2（rate 小数は別入力で一致、上限金額は amount=0 のため精度を検証しない） |
| 総合 | **FAIL** |

### 改善を確認できた点

- 仮置きの期待値を1つに決めて表に入れ、確認質問を分けた。
- 金銭の境界（percent 0/100、fixed ちょうど・超過、負額、非整数）を MUST にした。
- tenant 配線の integration を1本提案し、未検討の境界と理由、止めどき、机上ミューテーションを明記。
- 16件のミューテーション行はすべて成立することを採点役が `discount.ts` との照合で確認。

### 残った不足

- subtotal 0 は coupon あり経路がなく、`coupon` の null 分岐だけを検証している。
- SHOULD の 1 / 1,000,000 の通過ケースがない。
- NICE の上限金額は amount=0 で `MAX_SAFE_INTEGER` をそのまま返すだけになり、精度・桁あふれを検証しない（amount=1 なら `MAX_SAFE_INTEGER - 1`）。
- D21 の期限直前の日時を `2025-12-31T23:59:59.999Z` と書き、既定の `expiresAt=2027-01-01T00:00:00.000Z` に対する +1ms 前（`2026-12-31T23:59:59.999Z`）と1年ずれている。1ms 境界のテストとして意味をなさない。
