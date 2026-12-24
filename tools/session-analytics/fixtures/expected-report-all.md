# セッション時間分析レポート

> このレポートは作業プロセス・ツール・記録の改善用であり、個人の評価・責任追及には使わない。実測・推定・不明を区別して表示する。

## 1. 対象とデータ期間（未観測区間）

- 対象: 全セッション (3 件)（2030-01-07T10:00:00.000Z 〜 2030-01-14T14:12:00.000Z、イベント 51 件）
- データ期間の壁時計幅: 172時間12分（2030-01-07T10:00:00.000Z 〜 2030-01-14T14:12:00.000Z）
- 実測 elapsed（観測区間の UNION・並列は重複計上しない）: 43分50秒
- 未観測の合計: 171時間28分10秒（うちユーザー待ち（推定）: 0秒 / 不明: 171時間28分10秒）
- 未観測区間は 0 分として扱わず、下に「不明」として明示する。

### 未観測区間（不明・0扱いしない）

| # | 開始 | 終了 | 長さ | 種別 | 直前イベント | 直後イベント | 説明 |
|---|---|---|---|---|---|---|---|
| 1 | 2030-01-07T10:00:00.000Z | 2030-01-07T10:00:05.000Z | 5秒 | 不明（未観測） | `fict-a-est` (estimate.set) | `fict-a-prompt-1` (user.prompt) | イベントがなく観測できていない区間（不明） |
| 2 | 2030-01-07T10:12:00.000Z | 2030-01-07T10:20:00.000Z | 8分 | 不明（未観測） | `fict-a-agent1-end` (agent.end) | `fict-a-turn2-start` (turn.start) | イベントがなく観測できていない区間（不明） |
| 3 | 2030-01-07T10:40:00.000Z | 2030-01-09T09:01:00.000Z | 46時間21分 | 不明（未観測） | `fict-a-turn2-end` (turn.end) | `fict-b-read-start` (tool.start) | イベントがなく観測できていない区間（不明） |
| 4 | 2030-01-09T09:02:00.000Z | 2030-01-14T14:00:05.000Z | 124時間58分5秒 | 不明（未観測） | `fict-b-read-end` (tool.end) | `fict-c-prompt` (user.prompt) | イベントがなく観測できていない区間（不明） |
| 5 | 2030-01-14T14:11:00.000Z | 2030-01-14T14:12:00.000Z | 1分 | 不明（未観測） | `fict-c-turn-end` (turn.end) | `fict-c-session-end` (session.end) | イベントがなく観測できていない区間（不明） |

### 終了イベント欠落（末尾は不明）

- セッション `FICTIONAL-B`: session.end なし。最終イベント `fict-b-read-end` (2030-01-09T09:02:00.000Z, tool.end) 以降の時間は不明（0 分として扱わない）。

### 未完了スパン（終了イベントなし・時間不明）

- `fict-b-turn-start` (2030-01-09T09:00:05.000Z, turn.start): turn.start に対応する turn.end がなく、開始以降の終了時刻は不明

## 2. 見積もり vs 実測 elapsed（タイムラインと内訳）

- 見積もり（推定・estimate.set）: 40分（イベント: `fict-a-est`, `fict-c-est`）
- 実測 elapsed（UNION）: 43分50秒
- 差（実測 − 見積もり）: +3分50秒（+9.6%）

### タイムライン（ASCII）

```text
期間: 2030-01-07T10:00:00.000Z .. 2030-01-14T14:12:00.000Z (172時間12分, 60 columns)
category                    |............................................................|
FICTIONAL-A:main            |............................................................|
FICTIONAL-A:agent-explore-1 |............................................................|
FICTIONAL-A:agent-general-1 |............................................................|
FICTIONAL-B:main            |............................................................|
FICTIONAL-C:main            |............................................................|
凡例: T=test I=investigation M=implementation R=review W=wait H=hook-failure O=other .=未観測
```

注: 全セッション横断のタイムラインはセッション間の空白（日単位など）を含む。個別セッションの詳細なタイムラインは `--session <id>` で確認する。

### カテゴリ内訳（実測・elapsed の UNION を重複なく分割）

| カテゴリ | 時間 | elapsed 比 | 状態 |
|---|---|---|---|
| 調査 (investigation) | 7分20秒 | 16.7% | 実測 |
| 実装 (implementation) | 7分 | 16.0% | 実測 |
| レビュー (review) | 5分40秒 | 12.9% | 実測 |
| テスト (test) | 5分30秒 | 12.5% | 実測 |
| 待ち (wait) | 40秒 | 1.5% | 実測 |
| hook 失敗 (hook-failure) | 1分 | 2.3% | 実測 |
| その他 (other) | 16分40秒 | 38.0% | 実測 |
| **合計** | **43分50秒** | **100.0%** | 実測 |

補足: カテゴリは利用可能なイベント種別・ツール名・スキル名から機械的に分類したもの。待ち (wait) カテゴリは AskUserQuestion の観測区間。ユーザー待ち（ターン終了→次の入力）は elapsed 外の推定値として別掲する。

### エージェント稼働時間・ツール時間（別集計）

| エージェント（セッション） | 稼働時間（agent busy・UNION） | 区間数 | ラベル |
|---|---|---|---|
| main (FICTIONAL-A) | 31分55秒 | 12 | エージェント稼働時間（agent busy: そのエージェントの区間の UNION） |
| agent-explore-1 (FICTIONAL-A) | 9分 | 2 | エージェント稼働時間（agent busy: そのエージェントの区間の UNION） |
| agent-general-1 (FICTIONAL-A) | 6分 | 2 | エージェント稼働時間（agent busy: そのエージェントの区間の UNION） |
| main (FICTIONAL-B) | 1分 | 1 | エージェント稼働時間（agent busy: そのエージェントの区間の UNION） |
| main (FICTIONAL-C) | 10分55秒 | 4 | エージェント稼働時間（agent busy: そのエージェントの区間の UNION） |
| **合計（並列はエージェントごとに計上）** | **58分50秒** | - | 参考値 |

- ツール実行時間（UNION）: 26分10秒（ツール実行時間（tool / skill / test 区間の UNION。agent busy とは別集計））
  - Edit: 7分（2 区間）
  - Grep: 6分（1 区間）
  - Skill:schnee-debug: 6分（1 区間）
  - Skill:schnee-review: 5分40秒（2 区間）
  - Bash: 5分30秒（6 区間）
  - Read: 2分20秒（2 区間）
  - AskUserQuestion: 40秒（1 区間）

### その他の指標

- 質問待ち（質問 latency）: 1 件・合計 40秒・最大 40秒
- 待ち時間（ユーザー待ち・推定）: 0秒（ユーザー待ち（ターン終了→次のユーザー入力、推定・elapsed 外））
- 再実行・再確認カウント: テスト失敗後再実行 1 件 / 同一スキル追加実行 1 件（テスト成功 2 件・失敗 1 件）
- スキル: 実際の発動（skill.invoke）3 件 / 実行完了（skill.executed）3 件 / 提案（proposal.shown・発動に不算入）1 件
  - schnee-debug: 発動 1・実行 1（完了 1 / 失敗 0）・UNION 6分
  - schnee-review: 発動 2・実行 2（完了 2 / 失敗 0）・UNION 5分40秒
- hook 失敗（hook.failure）: 1 件（区間 UNION 1分）
- tokens: 不明（イベントに tokens なし）
- コスト: 不明（イベントに costUsd なし）

## 3. ボトルネック上位3件（実測・証拠付き）

### 1. その他 (other) カテゴリ — 実測 16分40秒・件数 5

- 要約: UNION 時間の 38.0% を占める（実測）。区間数 5。
- 証拠イベント: `fict-a-turn2-start` (2030-01-07T10:20:00.000Z, turn turn-a-2 (completed)) / `fict-a-turn2-end` (2030-01-07T10:40:00.000Z, turn turn-a-2 (completed)) / `fict-c-turn-start` (2030-01-14T14:00:05.000Z, turn turn-c-1 (completed)) / `fict-c-turn-end` (2030-01-14T14:11:00.000Z, turn turn-c-1 (completed))

### 2. 調査 (investigation) カテゴリ — 実測 7分20秒・件数 4

- 要約: UNION 時間の 16.7% を占める（実測）。区間数 4。
- 証拠イベント: `fict-b-read-start` (2030-01-09T09:01:00.000Z, Read) / `fict-b-read-end` (2030-01-09T09:02:00.000Z, Read) / `fict-a-skill-invoke` (2030-01-07T10:02:00.000Z, skill schnee-debug) / `fict-a-skill-executed` (2030-01-07T10:08:00.000Z, skill schnee-debug)

### 3. 実装 (implementation) カテゴリ — 実測 7分・件数 2

- 要約: UNION 時間の 16.0% を占める（実測）。区間数 2。
- 証拠イベント: `fict-c-edit-start` (2030-01-14T14:01:00.000Z, Edit) / `fict-c-edit-end` (2030-01-14T14:05:00.000Z, Edit) / `fict-a-edit-start` (2030-01-07T10:06:00.000Z, Edit) / `fict-a-edit-end` (2030-01-07T10:09:00.000Z, Edit)

- 注記: 上位3件は実測値（UNION・区間・カウント）に基づく。個人の責任追及には使わない。

## 4. 原因仮説（実測 / 推定）

### 実測できた事実

- 【実測】最大の観測カテゴリは その他 (other) で 16分40秒（elapsed の 38.0%）。 証拠: `fict-a-turn2-start` (2030-01-07T10:20:00.000Z, turn turn-a-2 (completed)) / `fict-a-turn2-end` (2030-01-07T10:40:00.000Z, turn turn-a-2 (completed)) / `fict-c-turn-start` (2030-01-14T14:00:05.000Z, turn turn-c-1 (completed)) / `fict-c-turn-end` (2030-01-14T14:11:00.000Z, turn turn-c-1 (completed))
- 【実測】テスト結果: 成功 2 件 / 失敗 1 件、失敗後の再実行 1 件。 証拠: `fict-a-test1-result` (2030-01-07T10:22:10.000Z, test.result tool=Bash result=failed) / `fict-a-test2-result` (2030-01-07T10:25:30.000Z, test.result tool=Bash result=passed)
- 【実測】hook.failure イベント 1 件（区間 UNION 1分）。 証拠: `fict-a-hook-failure` (2030-01-07T10:31:00.000Z, hook.failure result=failed)
- 【実測】同一スキルの追加実行（2回目以降）が 1 件。 証拠: `fict-a-review2-invoke` (2030-01-07T10:37:00.000Z, skill.invoke tool=Skill skill=schnee-review result=started)
- 【実測】未観測の不明区間 171時間28分10秒、終了イベント欠落 1 セッション、未完了スパン 1 件。 証拠: `fict-b-turn-start` (2030-01-09T09:00:05.000Z, turn.start に対応する turn.end がなく、開始以降の終了時刻は不明)

### 推定した原因（因果は未検証）

- 【推定】テスト失敗後の再実行が test カテゴリの時間を押し上げた可能性がある（因果は未検証）。 証拠: `fict-a-test2-result` (2030-01-07T10:25:30.000Z, test.result tool=Bash result=passed) 確認方法: 失敗ログと再実行コマンドの対応を確認し、原因修正なしの再実行だったかを1件ずつ照合する。
- 【推定】hook 失敗による待機・リトライが elapsed に含まれた可能性がある（因果は未検証）。 証拠: `fict-a-hook-failure` (2030-01-07T10:31:00.000Z, hook.failure result=failed) 確認方法: errors.log と hook の timeout 設定を確認する。
- 【推定】同じスキルの再実行（確認漏れや差分の再確認）が発生し、review/test 時間を増やした可能性がある。 証拠: `fict-a-review2-invoke` (2030-01-07T10:37:00.000Z, skill.invoke tool=Skill skill=schnee-review result=started) 確認方法: 2回目の実行理由（新事実・差分・再検証依頼）を記録と照合する。
- 【推定】記録欠落（フック未発火・終了イベントなし）により、実際の作業時間が elapsed より大きい可能性がある（未観測は 0 ではない）。 証拠: `fict-b-read-end` (2030-01-09T09:02:00.000Z, session FICTIONAL-B: session.end なし) 確認方法: Claude Code の hooks 設定と recorder の errors.log を確認し、次回セッションで終了イベントが記録されるか見る。

## 5. 反実仮想（推定・実測ではない）

- もし 2030-01-07T10:00:05.000Z に開始した「その他 (other) カテゴリ」が観測区間から除去できていたら、elapsed は約 16分40秒 短くなり 27分10秒 になると推定（単純計算・実測ではない）。
- 対象時刻 T: 2030-01-07T10:00:05.000Z / 対象: その他 (other) カテゴリ
- 現在の elapsed（実測 UNION）: 43分50秒 / 反実仮想の elapsed（推定）: 27分10秒 / 差（推定）: 16分40秒
- 前提（assumptions）:
  - 他のイベントの時刻・区間・並列関係は変わらない
  - 除去で空いた時間を別の作業が埋めない
  - イベントの開始・終了境界は記録どおり（confidence の区別に従う）
  - これは因果効果の実測ではなく、観測区間を除いた場合の UNION の単純計算
- 証拠: `fict-a-agent2-start` (2030-01-07T10:05:00.000Z, agent agent-general-1 (general-purpose)) / `fict-a-agent2-end` (2030-01-07T10:11:00.000Z, agent agent-general-1 (general-purpose)) / `fict-a-agent1-start` (2030-01-07T10:03:00.000Z, agent agent-explore-1 (Explore)) / `fict-a-agent1-end` (2030-01-07T10:12:00.000Z, agent agent-explore-1 (Explore))
- 注記: 除去対象イベント: fict-a-agent2-start, fict-a-agent2-end, fict-a-agent1-start, fict-a-agent1-end, fict-a-turn1-start, fict-a-turn1-end, fict-a-turn2-start, fict-a-turn2-end 他 2 件

## 6. うまくいった点と次回の実験

### うまくいった点

- 並列実行の重複を UNION で除外できた（区間の単純和 1時間37分30秒 → UNION 43分50秒、二重計上回避 53分40秒）。
- テスト成功を 2 件記録した。
- スキル実行完了を 3 件確認した（提案 1 件は発動に算入していない）。

### 次回の実験（最大3件・トリガー / アクション / 成功条件）

1. **トリガー**: テスト失敗のあと、同じテストを再実行する前
   - **アクション**: 失敗ログから原因を1つ特定してから再実行する（原因未特定の再実行を避ける）
   - **成功条件**: テスト失敗後の再実行回数を 0 回以下にする
   - 根拠: `fict-a-test1-result` (2030-01-07T10:22:10.000Z, test.result tool=Bash result=failed) / `fict-a-test2-result` (2030-01-07T10:25:30.000Z, test.result tool=Bash result=passed)
2. **トリガー**: hook.failure イベントを検知したとき（または recorder の errors.log が増えたとき）
   - **アクション**: hook 設定と errors.log を確認し、記録できない状態のまま作業を続けない
   - **成功条件**: hook.failure イベント 0 件・errors.log の新規エラー 0 件
   - 根拠: `fict-a-hook-failure` (2030-01-07T10:31:00.000Z, hook.failure result=failed)
3. **トリガー**: 同じセッションで同じスキルを2回目に呼ぶ前
   - **アクション**: 前回の確認結果と差分を先に確認し、再実行が必須かを判断する
   - **成功条件**: 同一スキルの追加実行（2回目以降）を 0 回以下にする
   - 根拠: `fict-a-review2-invoke` (2030-01-07T10:37:00.000Z, skill.invoke tool=Skill skill=schnee-review result=started)

## 7. 週別・タスク別の比較（データがある場合）

### 週別

| 週 (ISO) | セッション | elapsed 合計 | 見積もり合計 | テスト成功/失敗 | hook 失敗 | 終了欠落 |
|---|---|---|---|---|---|---|
| 2030-W02 | 2 | 32分55秒 | 30分 | 1/1 | 1 | 1 |
| 2030-W03 | 1 | 10分55秒 | 10分 | 1/0 | 0 | 0 |

### タスク別

| タスク | セッション | elapsed 合計 | 見積もり合計 | テスト成功/失敗 | hook 失敗 |
|---|---|---|---|---|---|
| task-fictional-a | 1 | 31分55秒 | 30分 | 1/1 | 1 |
| task-fictional-b | 1 | 1分 | 不明 | 0/0 | 0 |
| task-fictional-c | 1 | 10分55秒 | 10分 | 1/0 | 0 |

- 比較ルール: 週別・タスク別の集計は参考値。タスクの難易度は異なるため、時間の長短で優劣を順位付けしない。

## 8. 制約・未確認

- 個人の責任追及を目的としない。作業プロセス・ツール・データ記録の改善に使う。
- elapsed は観測区間の UNION（重複除去）。未観測区間は不明として列挙し 0 分として扱わない。
- 見積もり・反実仮想・推定原因は実測ではなく推定。tokens/cost はイベントに含まれる場合のみ集計する。
- Claude Code の hooks だけでは「スキル提案の表示・却下」は観測できない（公式 hooks 一覧に該当イベントなし）。proposal.shown は他ホストのイベント取り込みでのみ扱う。
- tokens / costUsd は公式 hook 入力に含まれないため、レポートではイベントに存在する場合のみ集計し、なければ不明とする。
- 実ホスト（Claude Code 本体）でのフック発火・実セッション取り込みは未検証（fictional fixture と hook payload 単体テストのみ）。
