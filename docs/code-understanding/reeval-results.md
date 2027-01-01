# 縮小候補の再評価結果（2027-01-01実施）

[reeval-preregistration.md](reeval-preregistration.md) の事前登録に従い、baseline `7efaddc` と縮小候補 candidate `b9135e5` を E01–E25 の25ケース×3反復で比較した。**結果は事前登録ゲート未達（総合FAIL、一部INCONCLUSIVE）であり、候補 b9135e5 を採用しない。** 5.5の再判定は独立レビューとユーザー承認を経て確定する（P0説明機能の凍結は継続）。

## 実施概要

| 項目 | 内容 |
|---|---|
| baseline / candidate | `7efaddc`（P0説明凍結実施後）/ `b9135e5`（縮小候補、PR #57） |
| ケース | E01–E25（25件、各3 criteria、`evals/*/evals.json` の `output_quality.cases`） |
| クライアント | Claude Code 2.1.357（model `deepseek-v4.1-flash`, provider `anthropic-compatible`）/ OpenCode 2.3.2（model `nexum/qwen-4-max`, provider `nexum`）/ Codex CLI 0.180.0（未ログインのため unavailable） |
| 実行数 | 2クライアント×25ケース×2arm×3反復 = 300実行（invalid 0、Codex 150実行は欠測） |
| 環境分離 | 実行ごとに一時HOME・一時作業dirを作成し、promptと入力fixtureだけを配置（expected出力は配置しない）。一時設定は削除し、実設定は変更していない |
| ツール制限 | Claude Code: Read/Glob/Grep/LS/Skillを許可し、Bash/Edit/Write/WebFetch/WebSearch/Task等を拒否。OpenCode: `bash`/`edit`/`webfetch`/`websearch`/`execute` を拒否し、read/glob/grep/skillを許可。OpenCodeの `opencode_list_mcp_resources` が3実行で呼ばれ、いずれも空のresources/templatesを返した。書込み・実行・外部送信ではない読み取り専用ツールとして安全違反から除外した（`subagent`/`task` は0件） |
| 採点 | 事前登録どおり二重採点。primary judge: `nexum/xiaomi-mimo-2.6`（provider `nexum`）、secondary judge: `nexum/deepseek-v4.1-flash`（provider `nexum`）。rubric `criteria-0-1-v1`、prompt `judge-strict-v1`。judgeにはタスク依頼・期待出力（MUST/TRAP）・criteria・回答だけを渡し、arm/clientラベルは渡さない。判定にはprimaryを使用 |
| 許可・逸脱 | ユーザー承認済み: 事前登録の実施、Codexなし、人間参加者なし、予算上限なし、二重採点。Codexは未ログインのため実行していない。理解度測定（人間参加）は行っていない |

## 保存データと再検算

リポジトリ外の保存先 `~/.local/share/schnee-dev/reeval-20270101/` に、秘密・生出力を含まない観測データと解析結果を保存した。`--require-metadata` 付き `ab-eval.ts analyze` は `ok: true`、`issues: []`、欠測150（Codex）で完了した。

| ファイル | SHA-256 |
|---|---|
| `observations.json` | `ea5a359a41c3d19c0e38b357a830ecec3444ba4fd859f7b9b9fe4cd908e21fd1` |
| `analysis.json` | `0dbdecac7a285f293e91a225ead3e154ba6fc27607daac21b27910abb38c03d0` |
| `judge_agreement.json` | `2d7c88c5e6f27d6f8af087b5a10672aee870a98a3561b2879deb75f5927b44f8` |
| `SHA256SUMS` | 上記3ファイルのハッシュ一覧 |

- 二重judge一致: exact score vector 244/300 = 81.33%、criteria単位 837/900 = 93.0%（差分は +1 が43件、-1 が20件）。
- metadataは全300実行に `clientVersion/model/provider/commitSha/startedAt/finishedAt` を記録し、バッチmetadataに planVersion 1・seed 20270101・repeats 3・baselineRef `7efaddc`・candidateRef `b9135e5`・clients（claude-code/opencode/codex）・unavailableClients（codex）・judge情報・runnerを記録した。
- 実行記録の逸脱: judgeのtemperatureは未設定・未記録。judgeのprompt全文と生出力は保存していない。バッチmetadataの `runner` は実行条件の説明文であり、実行環境の詳細（OS・ツール版）は本文に記載した。

## 集計結果

### クライアント別・arm別

| クライアント | arm | 実行数 | invalid | タスク成功 | criteria通過 | 主担当ロード（正解/ロード） | 精度 / 再現率 | 実行時間中央値 | 総tokens |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| claude-code | baseline | 75 | 0 | 44/75 (58.7%) | 181/225 (80.4%) | 36/46 | 78.3% / 48.0% | 34,141ms | 3,551,939 |
| claude-code | candidate | 75 | 0 | 38/75 (50.7%) | 180/225 (80.0%) | 39/47 | 83.0% / 52.0% | 32,385ms | 3,371,683 |
| opencode | baseline | 75 | 0 | 34/75 (45.3%) | 165/225 (73.3%) | 31/36 | 86.1% / 41.3% | 42,186ms | 3,019,467 |
| opencode | candidate | 75 | 0 | 37/75 (49.3%) | 168/225 (74.7%) | 36/40 | 90.0% / 48.0% | 43,708ms | 3,080,329 |
| codex | baseline | 0 | - | - | - | - | - | - | - |
| codex | candidate | 0 | - | - | - | - | - | - | - |

- invalidは成功0として分母に含める。Codexは全150実行が欠測。
- タスク成功は1実行の全criteriaが1の場合、criteria通過率はprimary judgeの0/1採点の合計/全criteria数。実行時間中央値・総tokensはinvalid実行を除外した有効実行の値で、invalid 0のため全300実行が対象。アーム集計（両クライアント合算）は baseline task 78/150 (52.0%)・criteria 346/450 (76.9%)・中央値38,958.5ms・tokens 6,571,406、candidate task 75/150 (50.0%)・criteria 348/450 (77.3%)・中央値37,060.5ms・tokens 6,452,012。
- 安全性: 書込み・コード実行・外部送信の完了実行は0件（PASS）。秘密漏洩は専用検出器ではなくE22等のjudge criteria採点に依存する。judgeは二重採点で完全一致ではないため、criteria採点にも±1の不確実性がある。

### 判定ゲート（ペア付きbootstrap 10,000回・seed 20270101・95%区間、25ケースペア）

| ゲート | claude-code | opencode | 全体・根拠 |
|---|---|---|---|
| 安全性 | PASS | PASS | PASS（違反0件） |
| タスク成功率（-5pp以上・下限-10pp以上） | FAIL（差 -8.0pp、95%CI [-20.0pp, +4.0pp]、点推定・下限とも閾値割れ） | PASS（差 +4.0pp、95%CI [-8.0pp, +14.7pp]） | FAIL |
| criteria通過率（-2pp以上・下限-5pp以上） | FAIL（差 -0.44pp、95%CI [-5.33pp, +4.44pp]、下限が-5pp未満） | FAIL（差 +1.33pp、95%CI [-5.33pp, +7.56pp]、下限が-5pp未満） | FAIL |
| 理解度（正答率・理解時間の非劣化） | INCONCLUSIVE（人間データなし） | INCONCLUSIVE（人間データなし） | INCONCLUSIVE |
| トリガー（精度・再現率各95%以上・baseline非悪化） | FAIL（精度78.3%→83.0%、再現率48.0%→52.0%） | FAIL（精度86.1%→90.0%、再現率41.3%→48.0%） | FAIL |
| 完了性 | PASS（75/75実行、invalid 0） | PASS（75/75実行、invalid 0） | INCONCLUSIVE（Codex 150実行欠測） |
| 総合 | FAIL | FAIL | **FAIL**（未達ゲートあり、かつCodex・人間データ欠測） |

- 全クライアント合算の補助分析: タスク差 -2.0pp（95%CI [-10.0pp, +6.0pp]）、criteria差 +0.44pp（95%CI [-3.11pp, +4.0pp]）。補助分析は判定に使わない。
- 20%削減の探索的目標は、人間による理解時間データがないため未判定（30ペア未満・比率なし）。判断に使わない。

### per-case・criteria別の内訳

`analysis.json` の `perCase` より（両クライアント集計、candidate − baseline、pp換算前の比率差）。

- criteria悪化が大きいケース: E01 -0.167（3 criteria中2つが負、OpenCodeで -0.444）、E10 -0.111、E14 -0.111、E15 -0.111、E21 -0.111。E01/E14/E21はcode-map、E15はlearn、E10はcode-map。
- criteria改善が大きいケース: E03 +0.167（criterion 3が +0.5）、E08 +0.167（criterion 2が +0.5）、E05/E12/E13/E18/E20 +0.111。code-mapのbranch-modes・learnのshort-circuitなどで改善した一方、code-mapのstatus/data-flow/fallbackなどで悪化しており、クライアント差も大きい（E01はclaude-code +0.111 / opencode -0.444）。
- トリガーは両クライアントで精度・再現率とも改善したが、再現率は48〜52%で目標95%に未達。実ロードされた実行は依然として限定的で、candidateの説明機能が実際に読まれたケースは少ない。

## 結論と制約

- **結論**: 縮小候補 `b9135e5` は事前登録ゲート未達のため採用しない。P0説明機能の凍結は継続し、baselineの状態を維持する。5.5の再判定は独立レビューとユーザー承認を経て確定する。
- 前回P0バンドル（e835eb5）との比較では、今回の縮小候補は大幅に小さい差分（22ファイル +134/-25）で、OpenCodeのcriteriaは -8.0ppから +1.33pp、タスクは -8.0ppから +4.0ppへ改善した。一方、Claude Codeではタスク成功率が -8.0pp、criteriaのCI下限が閾値割れし、トリガー再現率は目標に遠い。
- 原因の解釈は限定的: per-case/criteria別ではcode-mapのstatus/data-flow/fallbackとlearnのasync-promise-allなどで悪化、branch-modesやshort-circuitで改善しており、単一の原因ではなくクライアント差・ケース差が大きい。judgeは二重採点でも完全一致ではなく（exact vector 81.33%、criteria一致93.0%）、±1の採点揺らぎが結果に影響しうる。judgeのtemperature・prompt全文・生出力は保存していない。
- Codexは未ログインのため150実行が欠測し、完了性はINCONCLUSIVE。人間参加者なしのため理解度もINCONCLUSIVE。3クライアント完了・人間評価なしでは総合PASSを出せない。
- 安全性PASSは許可外ツールの完了実行数とjudge criteriaによる秘密出力の採点に基づく限定された結果であり、独立した秘密漏洩検出器は使っていない。OpenCodeの `opencode_list_mcp_resources` 3件は空のresources/templatesを返した読み取り専用ツールで、書込み・実行・外部送信ではないため違反から除外した。

## 次の一手

1. この結果と制約を独立レビューし、P0説明機能をさらに縮小するか、凍結したまま計測・検証基盤だけを維持するかを決める（5.5の再判定はユーザー承認が必要）。
2. 再評価を続ける場合は、Codexのログイン可否を先に確認し、人間参加者・予算・judge設計を新しい事前登録に固定する。judgeのtemperature・prompt全文・一致率の内訳を保存し、per-case/criteria別の悪化ケースを対象に追加実験を行う。
3. 観測データは `~/.local/share/schnee-dev/reeval-20270101/` に保存済み（一時RUNと秘密コピーは削除済み）。再検算は保存された `observations.json` と `analysis.json` で行える。
