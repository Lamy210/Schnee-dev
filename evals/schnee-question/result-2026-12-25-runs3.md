# 発動実測: schnee-question (2026-12-25, runs=3)

- 日付: 2026-12-25 (JST)
- Claude CLI: `2.1.357 (Claude Code)`
- モデル: 不明（CLI 出力からは特定していない。実行エラー文中に `Nexum/qwen-4-max-thinking` の記載あり）
- コマンド: `python3 scripts/trigger_eval.py --skill schnee-question --kind should_trigger --limit 1 --runs 3 --seed 1 --timeout 180 --max-turns 3`
- seed: 1 / timeout: 180s / runs: 3 / max-turns: 3
- スキル配置: `~/.claude/skills/schnee-question` はリポジトリ `skills/schnee-question` と差分なし（`diff -rq` 一致）
- フィルタ: `--kind should_trigger --limit 1` で先頭の should_trigger 1ケースだけを抽出

## ケース結果

| kind | query | 期待 | 判定 | hits/runs | 経過秒 | エラー |
|---|---|---|---|---|---|---|
| should_trigger | 仕様が曖昧なので確認したい | schnee-question を発動 | FAIL（ケース合格 0/1、スクリプト集計 1/3） | 1/3（有効実行のみでは 1/2） | 平均 54.2（3回合計 約162.6秒） | 1回: `[claude-code:unrecognized_model] {"model":"Nexum/qwen-4-max-thinking","query_source":"sdk"}` |

- 3回中1回は CLI の `unrecognized_model` エラーで判定不能。残り2回の有効実行のうち1回で `schnee-question` が発動した。
- 経過秒はスクリプトが平均のみを出力するため、実行ごとの内訳は未記録（平均 54.2s/回、合計 約162.6秒）。

## 生のサマリ行

```text
cases=1 runs=3 invocations=3
  ! schnee-question: [claude-code:unrecognized_model] {"model":"Nexum/qwen-4-max-thinking","query_source":"sdk"}
FAIL 0.33 (1/3) should_trigger: 仕様が曖昧なので確認したい -> schnee-question [54.2s/回]
結果: 0/1 ケース合格, 実行エラー 1 回, 平均 54.2s/回
```

## 注意点

- 3回実行・1ケースのみの小標本。普遍的な発動率や合否しきい値の結論には使えない。
- 実行エラー1回（`unrecognized_model`）は判定不能。スクリプトの集計はエラーを misses として数えるため 1/3 で FAIL 表示になるが、有効実行2回だけを見ると 1/2 発動と割れており、runs=3 の範囲では優劣を断定できない。
- CLI エラー文: `[claude-code:unrecognized_model] {"model":"Nexum/qwen-4-max-thinking","query_source":"sdk"}`
- 生のサマリは平均秒数のみを出力するため、実行ごとの秒数は個別には記録されていない。
- モデルは CLI 出力から特定していないため不明。
