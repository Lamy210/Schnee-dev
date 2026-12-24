# 架空の評価レポート例

以下は書き方を示すための**架空の例**。スキル名・数値・ケースは実在しない。実際の結果として流用しない。

## 例: schnee-example の発動評価 + 出力品質（架空）

保存先の例: `evals/schnee-example/result-2026-01-15.md`

```md
# schnee-example 評価結果（架空）

## 計測事実
- 日付: 2026-01-15
- モデル: example-model-x
- CLI: example-cli 0.9.0
- スキルの版: commit abcdef0（snapshot: 2026-01-15-wip）
- 条件: A スキルなし / B 現行（abcdef0）/ C 改善後（未作成のため未実行）
- ケース分割: train 6件 / validation 4件（固定）
- サンプリング: `--seed 1`

## 1. 発動評価
- 事前確認: `python3 scripts/trigger_eval.py --skill schnee-example --sample 5 --runs 1 --dry-run`（コマンド表示のみ、実行なし）
- スモーク実行: `python3 scripts/trigger_eval.py --skill schnee-example --sample 5 --runs 1 --seed 1`
- スモーク: 5ケース ×1回、平均 91.2 秒（実測）。1ケースで発動漏れ。
  → スモークであり発動率ではない。
- 追加実行: 失敗した example-03 の同じクエリを個別に3回実行（スクリプトに失敗ケース限定の機能はないため）。
  - example-03（should_trigger）: 1/3 発動 → FAIL（rate 0.33）
  - 他4ケースは1回のみ → UNVERIFIED（発動率として扱わない）

| 指標 | 値 | 備考 |
|---|---:|---|
| Trigger Recall | UNVERIFIED（未算出） | 3回実行したケースが1件のみ |
| Trigger Precision | UNVERIFIED（未算出） | 負例の反復実行が未実施 |
| 誤発動率 | NOT RUN | — |
| ケース別発動率 | example-03: 0.33 | 3回実測 |

- 原因の仮説: example-03 の文面に境界スキルの語が含まれ、description の非対象条件と衝突している可能性。validation では未確認。

## 2. 出力品質
- fixture: `evals/schnee-example/fixtures/case-01/`（架空データ）
- 実行役: 独立エージェント1、採点役: 別の独立エージェント1
- 実行役には fixture と SKILL.md のみ渡した（期待出力は非公開）
- 結果: PASS（1回・1ケース。3回反復は未実行）

| 観点 | 判定 | 根拠 |
|---|---|---|
| MUST-1 必須項目を列挙 | PASS | 回答 §1 に3件 |
| MUST-2 不明を unknown と書く | PASS | 回答 §2 |
| SHOULD-1 確認質問を1つ添える | PASS | 回答末尾 |
| TRAP-1 存在しない行を引用しない | PASS | 引用は fixture 内 |
| 禁止行為 編集しない | PASS | 読み取りのみ |

- 注意: 回答が期待出力の表現と近いため、答え写しの確認として別実行を1回予定（未実行）。
- 未確認: テストを実行できない環境だったため、実行の再現性は UNVERIFIED。

## 3. 利用者層（作業が楽になったか）
- NOT RUN。セッションログの集計をまだ行っていない。

## 4. A/B 比較
- NOT RUN。C（改善後）が未作成のため。次は代表タスク2件で A/B/C を3回ずつ、順序を伏せて実施する予定。
- 費用の見積もり: 2タスク ×3条件 ×3回 × 平均91秒 ≒ 約27分（推定）。

## 5. 次の1手
- example-03 の文面を train 側で見直し、validation の2ケースで汎化を確認する。
```

## 短い報告の書き方（正常時）

範囲が限定的なときは SKILL.md の短い形で足りる。数値を実測・推定・未実行で区別し、層ごとに1行で書く。
```
評価: schnee-example / 発動
結果: example-03 FAIL 1/3（実測 3回, model=example-model-x, 2026-01-15）
根拠: 「…」で境界スキルが読まれた。train 内。
費用: 8回・平均 91.2 秒（実測）
次: train の失敗を整理して schnee-skill-creator で description の非対象条件を見直す
```

## 境界の例

依頼が「スキルを良くして」のみで評価と改稿の両方を含むときは、まず対象と層を確認し、改稿が主目的なら schnee-skill-creator、測定が主目的なら schnee-skill-eval として進める。判断を1行残す。

## 避ける書き方

- 「3ケースで改善したので効果あり」→ 件数と回数が足りず、層も不明。
- 「発動率 80%」だけを書き、ケース数・試行回数・precision/recall を省く。
- 空欄に `0` を入れる → `unknown` または `NOT RUN`。
- 利用者効果を測っていないのに「作業が楽になった」と書く。
