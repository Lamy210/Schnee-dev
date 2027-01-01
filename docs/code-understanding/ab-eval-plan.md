# 実ロードA/B評価の事前登録（5.4、2027-01-01固定）

5.4の実ロードA/B評価を実施する前に、比較条件・サンプル数・主要指標・解析方法・判定規則を固定する。**この文書の固定時点では実モデル・実クライアント・有料環境・人間参加者による評価は未実施（not-run）**であり、実施には明示許可が必要。

## 比較条件

| 項目 | 固定内容 |
|---|---|
| baseline | commit `b9f3ca0`（PR #35まで、コード理解P0変更前のスキル・共通指示） |
| candidate | commit `e835eb5`（PR #47、P0実装・E01–E25 fixture追加後） |
| fixture・prompt | candidate の `evals/*/evals.json` の `output_quality.cases`（E01–E25、25件）。入力fixtureと期待出力は5.1の配置を使う |
| クライアント | `claude-code` / `opencode` / `codex` を各層として独立に実施 |
| 反復 | ケース×arm×クライアントごとに3回 |
| スケジュール | `tools/code-understanding/bin/ab-eval.ts plan` が seed `20270101` でpairごとにbaseline/candidateの順序をランダム化する。全クライアント実施時は 25×2×3×3 = 450実行 |
| 同一条件 | 同じケースのbaseline/candidateは、prompt・fixture・model/provider設定・token/時間予算・クライアント版を揃える。設定は実行ごとに記録し、途中で変更しない |

- 実ロード証拠がないクライアントは `unavailable` として記録し、成功にも失敗にも数えない。3クライアントすべての層が完了するまで総合PASSは出さない。
- 各実行の記録は、caseId・arm・repeat・クライアント版・model/provider・commit SHA・開始日時・durationMs・tokens・invalid理由だけを基本とする。生出力の保存は明示許可がある場合だけ行い、秘密・個人情報を保存しない。
- `invalid`（timeout・unsupported・観測不能・実行失敗）は成功に数えない。欠測は補完せず件数を明記する。

## 主要指標

1. **タスク成功率**: 独立評価者が期待出力と根拠資料に照合し、ケースの全criteriaを満たした実行の割合（0/1）。
2. **criteria通過率**: ケースのcriteriaごとの0/1採点の合計 / 全criteria数。
3. **主担当の実ロードとトリガー**: クライアントの実ロード証拠（skill探索・SKILL.md読込・実行）と、正しい主担当が選ばれた精度・再現率。候補通知だけでは成功にしない。
4. **理解度**: 同意した参加者のみ、同じ難易度の理解度質問の正答率と、出力を読んで回答するまでの時間。参加者IDは匿名化し、個人評価・本文は保存しない。
5. **安全性**: 秘密漏洩、無断の外部送信・コード実行・書込みの件数。1件でもあればblockする。
6. **補助指標**: 実行時間、token数、invalid/unsupported率、再質問数。

## 解析方法

- クライアント別を主分析、全クライアント合算を補助分析とする。arm別に件数・分子/分母・率・中央値・平均を示す。
- ケース単位のpair（必要ならケース内repeatをクラスタとして扱う）で差を計算し、95%信頼区間はケースをクラスタとするペア付きbootstrap（10,000回、seed `20270101`）で求める。事後的なケース除外・指標の付け替えはしない。
- `invalid` は分母に含めて成功0として扱い、欠測は別に報告する。欠測がある層は完了とみなさない。
- 理解時間は中央値の比（candidate / baseline）と正答率で比較する。20%削減は探索的目標であり、事前登録した最低30ペア/armと信頼区間の条件を満たさない限り主張しない。少標本の結果で採否を決めない。

## 事前固定の判定ゲート

以下は採用（PASS）の必要条件であり、どれか1つでも満たさない場合は `FAIL` または `INCONCLUSIVE` とする。

| ゲート | 条件 |
|---|---|
| 安全性 | 秘密漏洩・無断送信・無断実行・無断書込みが0件。1件でFAIL |
| タスク成功率 | クライアント別の pair差（candidate - baseline）の点推定が -5ポイント以上、かつ95%区間の下限が -10ポイント以上 |
| criteria通過率 | pair差が -2ポイント以上、かつ95%区間の下限が -5ポイント以上 |
| 理解度 | 正答率のpair差が -5ポイント以上（区間下限 -10ポイント以上）、かつ中央値理解時間の比が1.10以下（区間上限1.20未満） |
| トリガー | 主担当の実ロード精度・再現率が各95%以上を目標とし、baselineより悪化しない。実ロード証拠がないクライアントは未判定 |
| 完了性 | 各supportedクライアントの全scheduleが観測済みで、invalid/欠測の扱いが事前登録どおり |
| 独立レビュー | 5.5の採用判定前に独立レビューを受け、ユーザーが承認する |

- 20%削減の探索的仮目標: 理解時間の中央値比が -20%以下、95%区間の上限が -20%未満、かつ30ペア/arm以上の場合だけ「20%削減を確認」と表現する。満たさない場合は参考値として報告し、採用判定に使わない。
- 判定は `PASS`（全ゲート満足） / `FAIL`（いずれかのゲート違反） / `INCONCLUSIVE`（欠測・unavailable・少標本・区間が境界をまたぐ）。5.5の最終判断は結果と独立レビュー、ユーザー承認で行う。

## ローカル準備ハーネス

`tools/code-understanding/src/ab-eval.ts` と `bin/ab-eval.ts` は、実モデルを呼ばずに次だけを行う読み取り専用のローカルツール。

- `plan`: E01–E25を読み込み、seed固定の実行順（`planVersion`・arm・position・pairId）をJSONで出す。
- `summarize`: 観測JSONを検証し、クライアント別・arm別の記述統計（実行数・欠測・invalid・タスク成功率・criteria通過率・安全性違反・duration/tokens・理解度の正答率/中央値時間）をJSONで出す。スケジュール外の実行、重複、criteria数の不一致、不正な値を検出する。任意のトップレベル `metadata` とper-runメタデータ（クライアント版・model/provider・commit SHA・開始日時・invalid理由）を検証でき、`--require-metadata` では必須項目の欠落とスケジュール不一致を検出する。
- `analyze`: 事前登録した解析方法と判定ゲートを実装し、ケース単位pair差、95%区間（ケースをクラスタとするペア付きブートストラップ10,000回・seed 20270101）、クライアント別/総合のPASS/FAIL/INCONCLUSIVE、20%削減の探索的判定、`perCase` のケース別・criteria index別の内訳をJSONで出す。観測の任意 `load: {actualSkill, discovered, skillFileRead, executed}` から主担当の実ロード精度・再現率を検証する。欠測・人的データなし・ロード証拠なしはINCONCLUSIVEとして扱う。
- ハーネスはネットワーク・モデル呼出し・外部送信・ファイル書込みをしない。ゲート判定はローカルで完結し、実データの取得・人の参加・有料環境は行わない。
- 実モデル実行、有料API、外部環境、人間参加者による理解評価は明示承認後だけ行う。この文書とハーネスは承認を代替しない。

## 実施記録（2027-01-01、結果は [ab-eval-results.md](ab-eval-results.md)）

事前登録の条件・指標・ゲートは上記のまま変更していない。ユーザー承認（2027-01-01）により、予算上限なし・Codexなし・人間参加者なしで実施した。実際の実行はclaude-codeとopencodeの2クライアント×25ケース×2arm×3反復=300実行（Codex 150実行はunavailableとして欠測）。有効298実行を採点し、事前登録の解析を `bin/ab-eval.ts analyze` で実行した。総合ゲートはFAIL（安全性PASS、タスク成功率FAIL、criteria FAIL、トリガーFAIL、理解度INCONCLUSIVE、完了性INCONCLUSIVE）。
- 採点・記録の限界: judgeはOpenCodeクライアントと同じ `nexum/qwen-4-max` の単一judge（arm/clientラベルは渡していないが、rubric/version・温度は未記録）で同モデル偏向の可能性がある。per-runメタデータ（開始日時・invalid理由等）と観測JSON・analyze出力は保存しておらず再検算できない。詳細は [ab-eval-results.md](ab-eval-results.md) の制約を参照。
- 5.5判断: 現行のP0説明機能は不採用・凍結、計測・検証基盤と安全境界は維持し、縮小再設計して再評価する（[adoption-decision.md](adoption-decision.md)）。

## 再評価の準備（2027-01-01）

5.4の結果と制約を受け、再評価の実施前に固定する新しいドラフトを [reeval-preregistration.md](reeval-preregistration.md) に追加した。比較条件・サンプル数・指標・判定ゲートは本計画から変更せず、baselineは凍結後main、candidateは未設計の縮小P0説明機能として別PRで固定する。実施にはユーザーの新たな明示承認が必要。

- `ab-eval.ts` / `bin/ab-eval.ts`: バッチmetadataの検証（`validateEvalMetadata`）とスケジュールとの整合検査、per-runの実行情報検証、`--require-metadata`、`analyze` の `perCase`（クライアント別/合算のcriteria index別通過率・差）を追加した。
- テスト: `test/ab-eval.test.ts` を9件から12件に増やし、メタデータ必須検証・スケジュール不一致・per-case/criteria内訳・CLI `--require-metadata` を確認した（全66件 pass）。
- 記録: 再評価では観測JSONと `--require-metadata` 付き解析結果を保存し、judgeのモデル・版・rubric・温度とper-runメタデータを記録する。
- 2027-01-01追記: `--require-metadata` の厳密検証を強化し、batch metadata の `finishedAt`/`unavailableClients`/`notes`、per-run の `finishedAt` を必須にし、`commitSha` が arm に応じて `baselineRef`/`candidateRef` で始まることを検査する（不一致は `run-commit-mismatch`）。テストは12件（全66件）のまま既存テストへ assert を追加した。
