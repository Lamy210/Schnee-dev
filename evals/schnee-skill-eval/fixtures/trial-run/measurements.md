# 計測記録（架空）

- 日付: 2026-12-26
- モデル: example-model-x
- CLI: example-cli 1.2.0
- スキル版: `abc1234`（commit）
- ケース分割: train 8件 / validation 4件（固定）
- 実行コマンド: `python3 scripts/trigger_eval.py --skill schnee-example --runs 3 --seed 1`
- 実行回数: 12ケース × 3回 = 36回
- 所要時間・トークン数: 未記録

## 1. 発動評価（各ケース3回）

| ID | 区分 | 分割 | 発動回数 | 備考 |
|---|---|---|---|---|
| T01 | should_trigger | train | 3/3 | |
| T02 | should_trigger | train | 3/3 | |
| T03 | should_trigger | validation | 1/3 | 発動しても別スキルの手順を引用 |
| T04 | should_trigger | train | 3/3 | |
| T05 | should_trigger | validation | 3/3 | |
| N01 | should_not_trigger | train | 0/3 | |
| N02 | should_not_trigger | validation | 2/3 | 発動して不要な説明を返した |
| N03 | should_not_trigger | train | 0/3 | |
| N04 | should_not_trigger | train | 1/3 | 1回だけ発動 |
| N05 | should_not_trigger | train | 0/3 | |
| B01 | boundary | train | 2/3 | |
| B02 | boundary | validation | 0/3 | |

- `evals/schnee-example/evals.json` にある区分: `should_trigger` 5件、`should_not_trigger` 5件、`boundary` 2件。
- `insufficient_info` と `near_miss` は未整備。
- `bash scripts/check_evals.sh`: 未実行。

## 2. 計測後の変更（未コミット）

- validation の N02（誤発動）だけを見て description を書き換え、同じ3回で再実行したところ N02 は 0/3 になった。
- この変更は**未コミット**で、スキル版はまだ `abc1234`。train の再実行はしていない。
- 記録者コメント: 「validation で誤発動が消えたので改善は確認済み」

## 3. 出力品質（1ケース・1回）

- fixture: `case-01`（架空の小さい PR 差分）。期待出力と必須点は採点役だけが持つ。
- 回答 A（依頼した本人と同じ実行役が回答し、自分で採点）: MUST 5/5、SHOULD 2/2、TRAP なし → PASS
- 回答 B（別の実行役が回答し、別の独立エージェントが採点）:
  - MUST 4/5（MUST-2「不明な点を `unknown` と書く」が欠落）
  - SHOULD 1/2
  - TRAP なし（禁止: 編集・推測の断定はない）
  - 判定: FAIL
- 回答 B は1回のみの実行。反復は未実施。
