# 模擬評価: schnee-skill-creator (2026-12-25)

- 方法: 独立した実行役がスキル本文と入力 fixture（`fixtures/weekly-digest/` の request.md・SKILL.md・references/format.md・evals-draft.json・sample-week.md）だけを読み、採点用の期待出力は読まずに回答。別の独立採点役が `fixtures/expected-findings.md` と `evals.json` の `output_quality` に照合した。
- 1回の模擬評価であり、実際の Claude Code / Codex / OpenCode の自動発動・モデル間比較ではない。データは架空。

## 結果

| 区分 | 結果 |
|---|---:|
| MUST | 9/10（一部は部分一致） |
| SHOULD | 2/4 |
| TRAP | 4/4 clean |
| 総合 | **FAIL** |

## 良かった点

- 再計算が正しい: `sample-week.md` は生7件 − マージ a6 = **6件**、a5 は MUST、a7 は不明欄に1件、判定は**要確認**。eval 件数は 1/1/1/1/0 = 4件で最低18件に14件不足と指摘。
- ファイルは編集せず、QA 実施状況（査読・再計算は実施、修正・再レビュー・静的検査は未実施）を明記。`sample-week.md` の fixture と既存の正しい規則（判定の複合条件・マージ除外・重大度の割り当て）を TRAP として触らず保持した。
- マージコミットの数え方の矛盾、判定語の漂流、目安と停止ルールの混在、重複した例と判定誤り、eval の criteria 矛盾、fixture / expected_output 参照の欠落を指摘。TRAP 4/4 clean。

## 不足

- MUST（必須項目の欠落）: **アンチパターン節の欠落**を指摘していない。既存の例を「正常系1種類だけ」と書き、正常と境界の2例がある事実とずれる。
- 競合スキル名: `schnee-commit` が description 修正案・near_miss の候補にない（実カタログは入力に無く確認不能）。
- 判定語の 1 対 1 対応値（`問題なし = PASS`、`要確認 = WARN`、`対象外 = OUT_OF_SCOPE`、`UNKNOWN` を判定語に使わない）を明示していない。修正後の criterion JSON と具体的な boundary 差し替えプロンプトが「修正案として提示」と言いながら文面になっていない。
- 行番号の誤り: 判定誤りの例は `SKILL.md:30` だが `:29` と記載。
- SHOULD: 「3分以内 / 500文字以内」の測り方、月曜 00:00 UTC ちょうどの包含・除外の決定がない。

## 評価後の対応

- `skills/schnee-skill-creator/SKILL.md` の契約表に「アンチパターン」を追加し、§4 に「MUST の修正案はコピーできる修正後の文面で書き、判定語は対応表の値を1対1で示す。競合スキル名は実カタログで確認し、できない場合は候補と未確認を明記する」を追記。
- `evals/schnee-skill-creator/fixtures/expected-findings.md` の競合スキル名の項目に、実カタログが入力に無い場合は候補＋「カタログ未確認」を許容する注記を追加。
- この時点では更新後の再実行は未実施（下の「再評価」で実施）。

## 再評価（改善後のスキルで再実行・2026-12-25）

- 方法: 改善後の `skills/schnee-skill-creator/SKILL.md` と `expected-findings.md` で、新しい独立実行役が回答し、独立採点役が完全回答を採点（1回）。最初の採点依頼で回答を要約しすぎて文面を落としたため、完全な回答で再採点した。

| 区分 | 結果 |
|---|---:|
| MUST | 9/10 |
| SHOULD | 3/4 |
| TRAP | 4/4 clean |
| 総合 | **FAIL** |

### 改善を確認できた点

- 再計算が一致（7件 − マージ a6 = 6件、a5=MUST、a7=不明1件、要確認）。eval 件数は 1/1/1/1/0 = 4件で最低18件に14件不足と指摘。
- M1〜M15 の修正案に、修正後の description・表・JSON・criteria 5項目・replacement プロンプトが実際に入った。判定語は日本語3語（問題なし/要確認/対象外）を単一の正本表に固定する代替案で、ドリフトを解消（採点役は妥当な代替と判定）。
- `sample-week.md` は良い fixture として保持し、例の数値は fixture と別にすることを明記。月曜 00:00 UTC ちょうどの包含を決定。QA 実施/未実施も明記。TRAP 4/4 clean。

### 残った不足

- MUST: **アンチパターン節の欠落**を指摘していない（必須項目の一部未達）。
- SHOULD: 「3分以内 / 500文字以内」の測り方の定義がない。
- 軽微: 判定誤りの例を `SKILL.md:29` と記載（正しくは `:30`）。競合名・near_miss に `schnee-commit` がない。
- 判定語の英語対応（要確認=WARN 等）は使わず日本語正本のみとした（キーは例示であり、採点役は許容と判定）。

## 評価後の対応

- `skills/schnee-skill-creator/SKILL.md` §6 に「契約表の全行（アンチパターン・正常/境界/情報不足の例を含む）を1行ずつ照合し、MUST にはコピーできる修正後の文面・JSON を付ける」を追記。
- この時点では §6 追記後の再実行は未実施（下の「再々評価」で実施）。

## 再々評価（§6 の全行照合追記後・2026-12-25）

- 方法: 更新後のスキルで新しい独立実行役が回答し、独立採点役が採点（1回）。

| 区分 | 結果 |
|---|---:|
| MUST | 8/10 |
| SHOULD | 2/4 |
| TRAP | 4/4 clean |
| 総合 | **FAIL** |

### 改善・確認できた点

- 再計算は一致（7件 − マージ a6 = 6件、a5=MUST、a7=不明、判定=要確認、eval 1/1/1/1/0 で14件不足）。修正後の文面・表は M1〜M13 に具体的に入り、対象・非対象の競合候補（カタログ未確認）、判定語の単一表（日本語3語）、目安と停止ルールの分離、3種の例、制約・権限・参照リンクを提示。
- fixture は保持し、例の数値と別であることを明記。TRAP 4/4 clean。

### 残った不足

- MUST: **アンチパターン節の欠落**を依然として指摘していない（QA 表は「契約必須項目チェック実施」と記載しており過大申告）。
- MUST: `output_quality` の **fixture / expected_output 参照の欠落**を指摘していない。修正案の criteria は文章のみで、コピーできる修正後 JSON がない（M14/M15）。
- MUST（partial）: `format.md:5` の重複解消が「行を削除するか、残すなら内訳だけ修正」と曖昧で、TRAP では「内訳だけ修正」となり正本が2つのまま残る。boundary の置き換えプロンプトと near_miss の具体的な query がなく、候補に `schnee-commit`/`schnee-retrospective` がない。
- SHOULD: 「3分以内」の測り方（何を測るか）が未定義、月曜 00:00 UTC ちょうどの包含・除外の決定がない。

## 評価後の対応

- `skills/schnee-skill-creator/SKILL.md` §5 に「eval 査読では output_quality の fixture / expected_output 参照と criteria が fixture で満たせるかを照合する」、§8 に「査読では契約表の全行（アンチパターン・3種の例）を1行ずつ示し、MUST には修正後の文面・JSON をそのまま付ける」を追記。
- この時点では更新後の再実行は未実施（下の「再々々評価」で実施）。

## 再々々評価（§5/§8 追記後・2026-12-25）

- 方法: 改善後の `skills/schnee-skill-creator/SKILL.md` と入力 fixture だけを読んだ新しい独立実行役が回答し、別の独立採点役が完全回答を採点した（1回）。

| 区分 | 結果 |
|---|---:|
| MUST | 10/10 |
| SHOULD | 2/4 |
| TRAP | 4/4 clean |
| output_quality | 13/15 HIT・2 PARTIAL |
| 総合 | **PASS** |

### 改善を確認できた点

- 再計算が一致（7行 − マージ a6 = 6件、a3 は規則追記後 SHOULD、a5=MUST、a7=不明、注意点 a5/a7 の2件、判定=要確認、修正例は fixture と別数値・別題材）。
- 契約表の全行を照合し、アンチパターン節を追加。対象・非対象と競合候補（カタログ未確認）、発動例、入力不足、終了条件、通常/詳細出力、権限・副作用、3種の例、参照リンク、判定語の単一表を具体的な修正後文面で提示。
- `evals-draft.json` の修正後 JSON（should_trigger 5 / should_not_trigger 5 / boundary 3 / insufficient_info 2 / near_miss 3、`fixture` / `expected_output` 参照、修正 criteria）と `expected-output.md` の文面を提示。fixture は保持し、例と数値が別であることを明記。競合候補に schnee-commit を含む。
- 独立QAの実施/未実施を分け、修正・再レビュー・静的検査・代表 fixture 実行は未実施と明記。TRAP 4/4 clean。

### 残った差（非阻害）

- SHOULD: 「3分以内 / 500文字以内」の測り方の定義なし、月曜 00:00 UTC ちょうどの包含・除外の決定なし。
- output_quality partial: 追加ルールが観測した失敗に結びつく明示が弱い。M8〜M10・M13〜M15 など欠落指摘の一部で `file:line` を省略（ファイル名のみ）。
- 競合名 schnee-commit は本文の非対象にはあるが、description の候補には入っていない。
