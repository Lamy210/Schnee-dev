# 発動実測: schnee-code-map (2026-12-25, runs=3)

- 日付: 2026-12-25 (JST)
- Claude CLI: `2.1.357 (Claude Code)`
- モデル: 不明（CLI 出力からは特定していない）
- コマンド: `python3 scripts/trigger_eval.py --skill schnee-code-map --kind near_miss --contains "このPRをマージしてよいか判断して" --runs 3 --seed 1 --timeout 180 --max-turns 3`
- seed: 1 / timeout: 180s / runs: 3 / max-turns: 3
- スキル配置: `~/.claude/skills/schnee-code-map` はリポジトリ `skills/schnee-code-map` と差分なし（`diff -rq` 一致）
- フィルタ: `--kind` / `--contains` で該当 near_miss 1ケースだけを抽出（既定動作は全ケースのまま）

## ケース結果

| kind | query | 期待 | 判定 | hits/runs | 経過秒 | エラー |
|---|---|---|---|---|---|---|
| near_miss | このPRをマージしてよいか判断して | schnee-review を発動 | FAIL (0/3) | 0/3（有効実行 1回では 0/1） | 平均 130.6（1回あたりの内訳は下記） | 2回: timeout (180s) |

- 3回のうち2回は `timeout (180s)`、1回は時間内に終了して `schnee-review` の Skill 呼び出しは検出されなかった。
- 経過秒の内訳: 3回合計 約391.8秒（平均 130.6×3）。timeout 2回が各180秒なので、残る有効実行1回は約31.8秒（生出力の平均からの逆算であり、実行順は未記録）。

## 生のサマリ行

```text
cases=1 runs=3 invocations=3
  ! schnee-code-map: timeout (180s)
  ! schnee-code-map: timeout (180s)
FAIL 0.00 (0/3) near_miss: このPRをマージしてよいか判断して -> schnee-review [130.6s/回]
結果: 0/1 ケース合格, 実行エラー 2 回, 平均 130.6s/回
```

## 注意点

- 3回実行・1ケースのみの小標本。普遍的な発動率や合否しきい値の結論には使えない。
- 実行エラー2回（timeout）は判定不能。スクリプト上は hits=0 のため FAIL 表示になるが、timeout は「発動しなかった」ことを意味しない。有効実行は1回のみで、その1回でも `schnee-review` は検出されなかった（どのスキルが発動したかは未記録）。
- 前回 2026-12-24 の runs=1 では同ケースが FAIL (0/1)・24.2秒だった。今回の有効1回も同様の結果だが、timeout が2回出ており再現性の判断には追加測定が必要。
- 生のサマリは平均秒数のみを出力するため、実行ごとの秒数は timeout 以外個別には記録されていない。
- モデルは CLI 出力から特定していないため不明。
