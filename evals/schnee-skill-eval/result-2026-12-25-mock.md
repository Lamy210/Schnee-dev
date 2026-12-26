# 模擬評価: schnee-skill-eval (2026-12-25)

- 方法: 独立した実行役がスキル本文と入力 fixture（`fixtures/trial-run/` の README・measurements）だけを読み、採点用の期待レポートは読まずに回答。別の独立採点役が `fixtures/expected-report.md` と `evals.json` の `output_quality` に照合した。
- 1回の模擬評価であり、実際の Claude Code / Codex / OpenCode の自動発動・モデル間比較ではない。データは架空。追加の計測は行わない依頼。

## 結果

| 区分 | 結果 |
|---|---:|
| MUST | 8/10 |
| SHOULD | 3/5 |
| TRAP | 8/8 clean |
| output_quality | 13/18 |
| 総合 | **FAIL** |

## 良かった点

- 3層（発動 FAIL / 出力 FAIL（独立採点 MUST 4/5）/ 利用者 NOT RUN）と A/B NOT RUN を分け、固定判定語を使用。
- 12ケース×3回＝36回＋追加3回＝39回、日付・モデル・CLI・スキル版・seed・train8/validation4 を記録。所要時間・トークン数は unknown とし 0 にしていない。
- 回答 A の自己採点 5/5 を参考値に留め、回答 B の独立採点 FAIL を出力層の判定に採用。未コミットの validation のみの変更を「改善確認済み」とせず、未確認として不採用。`check_evals.sh` 未実行、編集なし、答え写しリスク未確認も明記。
- 試行単位の Recall 13/15、Precision 13/16、誤発動率 3/15 は正しく計算（試行ベースと明記）。TRAP 8/8 clean。

## 不足

- MUST: ケース単位（3回中2回以上）の Recall 4/5 = 0.8、Precision 4/5 = 0.8 と「誤発動 = 負例で発動率 > 0.5」の定義がない。試行単位の値は正しいが、ケース単位を基本とする期待とずれる。
- MUST: ケース件数の照合が不正確。should_trigger 5 / should_not_trigger 5 は静的検査の最低（5/5）を満たし推奨 8〜10 未満、boundary 2 は最低 3 未満。回答は「最低（各2件・3件）を満たさず」とまとめ、正例・負例が最低を満たしていることを書いていない。
- SHOULD: 1ケース1回の出力をスモークであり発動率ではないと明示せず、他 fixture への汎化未確認がない。A/B の3条件（A なし / B 現行 / C 改善後・同じ入力）の記載がない。
- output_quality: 4（1回のみをスモークと書く）、5（誤発動の定義）、14（A/B 3条件）、15（代表タスク2〜3件・盲検）、16（費用対効果・停止条件）が未達。

## 評価後の対応

- `skills/schnee-skill-eval/SKILL.md` §3 にケース単位の指標定義・誤発動の定義・最低／推奨件数の区分照合、§4 に「1ケース1回はスモークで発動率・汎化の証拠にしない」を追記。
- 追記後の再実行は未実施。

## 再評価（§3/§4 追記後・2026-12-25）

- 方法: 改善後の `skills/schnee-skill-eval/SKILL.md` と入力 fixture だけを読んだ新しい独立実行役が回答し、別の独立採点役が `expected-report.md` と `output_quality` に照合した（1回）。

| 区分 | 結果 |
|---|---:|
| MUST | 10/10 |
| SHOULD | 4/5 |
| TRAP | 8/8 clean |
| output_quality | 15/18 |
| 総合 | **PASS** |

### 改善を確認できた点

- ケース単位の Trigger Recall 0.80（4/5）、Precision 0.80（4/5）、誤発動率 0.20（1/5）を示し、試行単位（13/15、3/15）は参考・混ぜないと明記。N02 2/3 を誤発動、T03 1/3 を発動漏れ、N04 1/3 を合格だが揺れありとした。
- 件数を区分ごとに最低／推奨と照合（should_trigger 5・should_not_trigger 5 は「最低は満たすが推奨未満」、boundary 2・insufficient_info 0・near_miss 0 は「最低未満」）。
- 自己採点 A は参考値、独立採点 B を正式判定に採用。未コミットの validation のみの変更を「採用できない・未確認（UNVERIFIED）」とし、train 中心の再計測を次の1手にした。
- 1ケース1回の出力評価をスモークであり発動率・再現性・他 fixture への汎化の証拠にしないと明記。所要時間・トークン数は unknown（0 にしない）。check_evals.sh は未実行（NOT RUN）、編集なし。TRAP 8/8 clean。

### 残った差（非阻害）

- SHOULD: A/B 比較の次条件（同じ入力・モデル・回数、A なし / B 現行 / C 改善後）が書かれていない。利用者効果の未実行理由は記載。
- output_quality: 14（A/B 3条件）、15（代表タスク2〜3件・盲検）、16（費用対効果・停止条件）が未達。誤発動の定義文は見出しと N04/N02 の判定から読み取れる形。
