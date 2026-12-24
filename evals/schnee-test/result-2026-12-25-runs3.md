# 発動実測: schnee-test (2026-12-25, runs=3)

- 日付: 2026-12-25 (JST)
- Claude CLI: `2.1.357 (Claude Code)`
- モデル: 不明（CLI 出力からは特定していない。実行エラー文中に `Nexum/qwen-4-max-thinking` の記載あり）
- コマンド: `python3 scripts/trigger_eval.py --skill schnee-test --kind should_not_trigger --limit 1 --runs 3 --seed 1 --timeout 180 --max-turns 3`
- seed: 1 / timeout: 180s / runs: 3 / max-turns: 3
- スキル配置: `~/.claude/skills/schnee-test` はリポジトリ `skills/schnee-test` と差分なし（`diff -rq` 一致）
- フィルタ: `--kind should_not_trigger --limit 1` で先頭の should_not_trigger 1ケースだけを抽出

## 1回目の結果

| kind | query | 期待 | 判定 | hits/runs | 経過秒 | エラー |
|---|---|---|---|---|---|---|
| should_not_trigger | このテストを実行して結果をまとめて | schnee-test を発動しない | UNVERIFIED（有効実行 0回） | 0/3（すべてエラー） | 平均 89.0（3回合計 約267.0秒） | 2回: `[claude-code:unrecognized_model] {"model":"Nexum/qwen-4-max-thinking","query_source":"sdk"}` / 1回: timeout (180s) |

```text
cases=1 runs=3 invocations=3
  ! schnee-test: [claude-code:unrecognized_model] {"model":"Nexum/qwen-4-max-thinking","query_source":"sdk"}
  ! schnee-test: [claude-code:unrecognized_model] {"model":"Nexum/qwen-4-max-thinking","query_source":"sdk"}
  ! schnee-test: timeout (180s)
FAIL 0.00 (0/3) should_not_trigger: このテストを実行して結果をまとめて -> schnee-test を発動しない [89.0s/回]
結果: 0/1 ケース合格, 実行エラー 3 回, 平均 89.0s/回
```

## 再試行（同じコマンド・同じ条件、1回のみ）

エラーが続いたため、同じコマンドを1回だけ再実行した。

| kind | query | 期待 | 判定 | hits/runs | 経過秒 | エラー |
|---|---|---|---|---|---|---|
| should_not_trigger | このテストを実行して結果をまとめて | schnee-test を発動しない | UNVERIFIED（有効実行 0回） | 0/3（すべてエラー） | 平均 56.0（3回合計 約168.0秒） | 3回: `[claude-code:unrecognized_model] {"model":"Nexum/qwen-4-max-thinking","query_source":"sdk"}` |

```text
cases=1 runs=3 invocations=3
  ! schnee-test: [claude-code:unrecognized_model] {"model":"Nexum/qwen-4-max-thinking","query_source":"sdk"}
  ! schnee-test: [claude-code:unrecognized_model] {"model":"Nexum/qwen-4-max-thinking","query_source":"sdk"}
  ! schnee-test: [claude-code:unrecognized_model] {"model":"Nexum/qwen-4-max-thinking","query_source":"sdk"}
FAIL 0.00 (0/3) should_not_trigger: このテストを実行して結果をまとめて -> schnee-test を発動しない [56.0s/回]
結果: 0/1 ケース合格, 実行エラー 3 回, 平均 56.0s/回
```

## 注意点

- 3回実行・1ケースのみの小標本。普遍的な発動率や合否しきい値の結論には使えない。
- 1回目・再試行の全6回が実行エラー（`unrecognized_model` 5回、timeout 1回）。有効な実行は0回のため、このケースは **UNVERIFIED** であり PASS/FAIL の判定対象外。
- スクリプト上は hits=0 のため FAIL 表示になるが、スキルが誤発動したわけではない。
- CLI エラー文: `[claude-code:unrecognized_model] {"model":"Nexum/qwen-4-max-thinking","query_source":"sdk"}`
- 経過秒はスクリプトが平均のみを出力するため、実行ごとの内訳は未記録（1回目合計 約267.0秒、再試行合計 約168.0秒。1回目の timeout 1回は180秒）。
- モデルは CLI 出力から特定していないため不明。
- 前回 2026-12-24 の runs=1 でも同じく `unrecognized_model` が発生しており、環境側の問題が継続している可能性がある。
