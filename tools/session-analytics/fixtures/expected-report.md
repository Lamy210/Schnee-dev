# セッション時間分析レポート

> このレポートは作業プロセス・ツール・記録の改善用であり、個人の評価・責任追及には使わない。実測・推定・不明を区別して表示する。

## 1. 対象とデータ期間（未観測区間）

- 対象: セッション FICTIONAL-A（2030-01-07T10:00:00.000Z 〜 2030-01-07T10:42:00.000Z、イベント 35 件）
- データ期間の壁時計幅: 42分（2030-01-07T10:00:00.000Z 〜 2030-01-07T10:42:00.000Z）
- 実測 elapsed（観測区間の UNION・並列は重複計上しない）: 31分55秒
- 未観測の合計: 10分5秒（うちユーザー待ち（推定）: 0秒 / 不明: 10分5秒）
- 未観測区間は 0 分として扱わず、下に「不明」として明示する。

### 未観測区間（不明・0扱いしない）

| # | 開始 | 終了 | 長さ | 種別 | 直前イベント | 直後イベント | 説明 |
|---|---|---|---|---|---|---|---|
| 1 | 2030-01-07T10:00:00.000Z | 2030-01-07T10:00:05.000Z | 5秒 | 不明（未観測） | `fict-a-est` (estimate.set) | `fict-a-prompt-1` (user.prompt) | イベントがなく観測できていない区間（不明） |
| 2 | 2030-01-07T10:12:00.000Z | 2030-01-07T10:20:00.000Z | 8分 | 不明（未観測） | `fict-a-agent1-end` (agent.end) | `fict-a-turn2-start` (turn.start) | イベントがなく観測できていない区間（不明） |
| 3 | 2030-01-07T10:40:00.000Z | 2030-01-07T10:42:00.000Z | 2分 | 不明（未観測） | `fict-a-turn2-end` (turn.end) | `fict-a-session-end` (session.end) | イベントがなく観測できていない区間（不明） |

## 2. 見積もり vs 実測 elapsed（タイムラインと内訳）

- 見積もり（推定・estimate.set）: 30分（イベント: `fict-a-est`）
- 実測 elapsed（UNION）: 31分55秒
- 差（実測 − 見積もり）: +1分55秒（+6.4%）

### タイムライン（ASCII）

```text
期間: 2030-01-07T10:00:00.000Z .. 2030-01-07T10:42:00.000Z (42分, 60 columns)
category        |OIIIIIIIIMMMMIOOO............TTTOTTTOWRRRRRHOOOOOOOOORRRO...|
main            |=================............============================...|
agent-explore-1 |....=============...........................................|
agent-general-1 |.......=========............................................|
凡例: T=test I=investigation M=implementation R=review W=wait H=hook-failure O=other .=未観測
```

### カテゴリ内訳（実測・elapsed の UNION を重複なく分割）

| カテゴリ | 時間 | elapsed 比 | 状態 |
|---|---|---|---|
| 調査 (investigation) | 6分20秒 | 19.8% | 実測 |
| 実装 (implementation) | 3分 | 9.4% | 実測 |
| レビュー (review) | 5分40秒 | 17.8% | 実測 |
| テスト (test) | 4分30秒 | 14.1% | 実測 |
| 待ち (wait) | 40秒 | 2.1% | 実測 |
| hook 失敗 (hook-failure) | 1分 | 3.1% | 実測 |
| その他 (other) | 10分45秒 | 33.7% | 実測 |
| **合計** | **31分55秒** | **100.0%** | 実測 |

補足: カテゴリは利用可能なイベント種別・ツール名・スキル名から機械的に分類したもの。待ち (wait) カテゴリは AskUserQuestion の観測区間。ユーザー待ち（ターン終了→次の入力）は elapsed 外の推定値として別掲する。

### エージェント稼働時間・ツール時間（別集計）

| エージェント（セッション） | 稼働時間（agent busy・UNION） | 区間数 | ラベル |
|---|---|---|---|
| main | 31分55秒 | 12 | エージェント稼働時間（agent busy: そのエージェントの区間の UNION） |
| agent-explore-1 | 9分 | 2 | エージェント稼働時間（agent busy: そのエージェントの区間の UNION） |
| agent-general-1 | 6分 | 2 | エージェント稼働時間（agent busy: そのエージェントの区間の UNION） |
| **合計（並列はエージェントごとに計上）** | **46分55秒** | - | 参考値 |

- ツール実行時間（UNION）: 20分10秒（ツール実行時間（tool / skill / test 区間の UNION。agent busy とは別集計））
  - Grep: 6分（1 区間）
  - Skill:schnee-debug: 6分（1 区間）
  - Skill:schnee-review: 5分40秒（2 区間）
  - Bash: 4分30秒（4 区間）
  - Edit: 3分（1 区間）
  - Read: 1分20秒（1 区間）
  - AskUserQuestion: 40秒（1 区間）
- 重複の内訳（ターンによる包含を除く）: ツール実行の重複 7分（単純和 27分10秒 → UNION 20分10秒） / サブエージェント並列の重複 6分（単純和 15分 → UNION 9分）

### その他の指標

- 質問待ち（質問 latency）: 1 件・合計 40秒・最大 40秒
- 待ち時間（ユーザー待ち・推定）: 0秒（ユーザー待ち（ターン終了→次のユーザー入力、推定・elapsed 外））
- 再実行・再確認カウント: テスト失敗後再実行 1 件 / 同一スキル追加実行 1 件（テスト成功 1 件・失敗 1 件）
- スキル: 実際の発動（skill.invoke）3 件 / 実行完了（skill.executed）3 件 / 提案（proposal.shown・発動に不算入）1 件
  - schnee-debug: 発動 1・実行 1（完了 1 / 失敗 0）・UNION 6分
  - schnee-review: 発動 2・実行 2（完了 2 / 失敗 0）・UNION 5分40秒
- hook 失敗（hook.failure）: 1 件（区間 UNION 1分）
- tokens: 不明（イベントに tokens なし）
- コスト: 不明（イベントに costUsd なし）

## 3. ボトルネック上位3件（実測・証拠付き）

### 1. その他 (other) カテゴリ — 実測 10分45秒・件数 4

- 要約: UNION 時間の 33.7% を占める（実測）。区間数 4。
- 証拠イベント: `fict-a-turn2-start` (2030-01-07T10:20:00.000Z, turn turn-a-2 (completed)) / `fict-a-turn2-end` (2030-01-07T10:40:00.000Z, turn turn-a-2 (completed)) / `fict-a-turn1-start` (2030-01-07T10:00:05.000Z, turn turn-a-1 (completed)) / `fict-a-turn1-end` (2030-01-07T10:12:00.000Z, turn turn-a-1 (completed))

### 2. 調査 (investigation) カテゴリ — 実測 6分20秒・件数 3

- 要約: UNION 時間の 19.8% を占める（実測）。区間数 3。
- 証拠イベント: `fict-a-skill-invoke` (2030-01-07T10:02:00.000Z, skill schnee-debug) / `fict-a-skill-executed` (2030-01-07T10:08:00.000Z, skill schnee-debug) / `fict-a-grep-start` (2030-01-07T10:04:00.000Z, Grep) / `fict-a-grep-end` (2030-01-07T10:10:00.000Z, Grep)

### 3. レビュー (review) カテゴリ — 実測 5分40秒・件数 2

- 要約: UNION 時間の 17.8% を占める（実測）。区間数 2。
- 証拠イベント: `fict-a-review-invoke` (2030-01-07T10:26:20.000Z, skill schnee-review) / `fict-a-review-executed` (2030-01-07T10:30:00.000Z, skill schnee-review) / `fict-a-review2-invoke` (2030-01-07T10:37:00.000Z, skill schnee-review) / `fict-a-review2-executed` (2030-01-07T10:39:00.000Z, skill schnee-review)

- 注記: 上位3件は実測値（UNION・区間・カウント）に基づく。個人の責任追及には使わない。

## 4. 原因仮説（実測 / 推定）

### 実測できた事実

- 【実測】最大の観測カテゴリは その他 (other) で 10分45秒（elapsed の 33.7%）。 証拠: `fict-a-turn2-start` (2030-01-07T10:20:00.000Z, turn turn-a-2 (completed)) / `fict-a-turn2-end` (2030-01-07T10:40:00.000Z, turn turn-a-2 (completed)) / `fict-a-turn1-start` (2030-01-07T10:00:05.000Z, turn turn-a-1 (completed)) / `fict-a-turn1-end` (2030-01-07T10:12:00.000Z, turn turn-a-1 (completed))
- 【実測】テスト結果: 成功 1 件 / 失敗 1 件、失敗後の再実行 1 件。 証拠: `fict-a-test1-result` (2030-01-07T10:22:10.000Z, test.result tool=Bash result=failed) / `fict-a-test2-result` (2030-01-07T10:25:30.000Z, test.result tool=Bash result=passed)
- 【実測】hook.failure イベント 1 件（区間 UNION 1分）。 証拠: `fict-a-hook-failure` (2030-01-07T10:31:00.000Z, hook.failure result=failed)
- 【実測】同一スキルの追加実行（2回目以降）が 1 件。 証拠: `fict-a-review2-invoke` (2030-01-07T10:37:00.000Z, skill.invoke tool=Skill skill=schnee-review result=started)
- 【実測】未観測の不明区間 10分5秒、終了イベント欠落 0 セッション、未完了スパン 0 件。

### 推定した原因（因果は未検証）

- 【推定】テスト失敗後の再実行が test カテゴリの時間を押し上げた可能性がある（因果は未検証）。 証拠: `fict-a-test2-result` (2030-01-07T10:25:30.000Z, test.result tool=Bash result=passed) 確認方法: 失敗ログと再実行コマンドの対応を確認し、原因修正なしの再実行だったかを1件ずつ照合する。
- 【推定】hook 失敗による待機・リトライが elapsed に含まれた可能性がある（因果は未検証）。 証拠: `fict-a-hook-failure` (2030-01-07T10:31:00.000Z, hook.failure result=failed) 確認方法: errors.log と hook の timeout 設定を確認する。
- 【推定】同じスキルの再実行（確認漏れや差分の再確認）が発生し、review/test 時間を増やした可能性がある。 証拠: `fict-a-review2-invoke` (2030-01-07T10:37:00.000Z, skill.invoke tool=Skill skill=schnee-review result=started) 確認方法: 2回目の実行理由（新事実・差分・再検証依頼）を記録と照合する。
- 【推定】記録欠落（フック未発火・終了イベントなし）により、実際の作業時間が elapsed より大きい可能性がある（未観測は 0 ではない）。 確認方法: Claude Code の hooks 設定と recorder の errors.log を確認し、次回セッションで終了イベントが記録されるか見る。

## 5. 反実仮想（推定・実測ではない）

- もし 2030-01-07T10:00:05.000Z に開始した「その他 (other) カテゴリ」が観測区間から除去できていたら、elapsed は約 10分45秒 短くなり 21分10秒 になると推定（単純計算・実測ではない）。
- 対象時刻 T: 2030-01-07T10:00:05.000Z / 対象: その他 (other) カテゴリ
- 現在の elapsed（実測 UNION）: 31分55秒 / 反実仮想の elapsed（推定）: 21分10秒 / 差（推定）: 10分45秒
- 前提（assumptions）:
  - 他のイベントの時刻・区間・並列関係は変わらない
  - 除去で空いた時間を別の作業が埋めない
  - イベントの開始・終了境界は記録どおり（confidence の区別に従う）
  - これは因果効果の実測ではなく、観測区間を除いた場合の UNION の単純計算
- 証拠: `fict-a-agent2-start` (2030-01-07T10:05:00.000Z, agent agent-general-1 (general-purpose)) / `fict-a-agent2-end` (2030-01-07T10:11:00.000Z, agent agent-general-1 (general-purpose)) / `fict-a-agent1-start` (2030-01-07T10:03:00.000Z, agent agent-explore-1 (Explore)) / `fict-a-agent1-end` (2030-01-07T10:12:00.000Z, agent agent-explore-1 (Explore))
- 注記: 除去対象イベント: fict-a-agent2-start, fict-a-agent2-end, fict-a-agent1-start, fict-a-agent1-end, fict-a-turn1-start, fict-a-turn1-end, fict-a-turn2-start, fict-a-turn2-end

## 6. うまくいった点と次回の実験

### うまくいった点

- ツール実行の重複を UNION で除外できた（単純和 27分10秒 → UNION 20分10秒、重複 7分。ターンの内側の包含は含めない）。
- サブエージェント並列の重複を二重計上しなかった（単純和 15分 → UNION 9分、重複 6分）。
- テスト成功を 1 件記録した。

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

- 比較データなし（対象: 1 週 / 1 タスク）。2週以上または2タスク以上で比較表を表示する。

- 比較ルール: 難易度が異なるタスクの優劣は順位付けしない（比較データ不足）。

## 8. 制約・未確認

- 個人の責任追及を目的としない。作業プロセス・ツール・データ記録の改善に使う。
- elapsed は観測区間の UNION（重複除去）。未観測区間は不明として列挙し 0 分として扱わない。
- 見積もり・反実仮想・推定原因は実測ではなく推定。tokens/cost はイベントに含まれる場合のみ集計する。
- Claude Code の hooks だけでは「スキル提案の表示・却下」は観測できない（公式 hooks 一覧に該当イベントなし）。proposal.shown は他ホストのイベント取り込みでのみ扱う。
- tokens / costUsd は公式 hook 入力に含まれないため、レポートではイベントに存在する場合のみ集計し、なければ不明とする。
- 実ホスト（Claude Code 本体）でのフック発火・実セッション取り込みは未検証（fictional fixture と hook payload 単体テストのみ）。
