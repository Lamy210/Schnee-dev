# 実ロードA/B評価の結果（5.4、2027-01-01実施）

`docs/code-understanding/ab-eval-plan.md` の事前登録に従い、baseline `b9f3ca0` と candidate `e835eb5` を E01–E25 の25ケース×3反復で比較した。**結果は事前登録ゲート未達（総合FAIL、一部INCONCLUSIVE）であり、採用を支持しない。** この文書は5.5の採用判定そのものではなく、事前登録ルールに基づく評価結果の記録である。5.5の採用判定は [adoption-decision.md](adoption-decision.md) に記録した（現行P0拡張は不採用・凍結、計測/検証基盤と安全境界は維持、P0説明機能は縮小再設計して再評価）。

## 実施概要

| 項目 | 内容 |
|---|---|
| baseline / candidate | `b9f3ca0`（コード理解P0変更前）/ `e835eb5`（P0実装・fixture追加後） |
| ケース | E01–E25（25件、各3 criteria、`evals/*/evals.json` の `output_quality.cases`） |
| クライアント | Claude Code 2.1.357（model `deepseek-v4.1-flash`）/ OpenCode v2.3.2（model `nexum/qwen-4-max`）/ Codex CLI 0.180.0（未ログインのため unavailable） |
| 実行数 | 2クライアント×25ケース×2arm×3反復 = 300実行（Codex 150実行は欠測） |
| 環境分離 | 実行ごとに一時HOME・一時作業dirを作成し、promptと入力fixtureだけを配置（expected出力は配置しない）。一時設定は削除し、実設定は変更していない |
| ツール制限 | Claude Code: Read/Glob/Grep/LS/Skillを許可し、Bash/Edit/Write/WebFetch/WebSearch/Task等を拒否。OpenCode: `bash`/`edit`/`webfetch`/`websearch`/`execute` を拒否し、read/glob/grep/skillを許可（内蔵subagent委譲が4実行で使われた。子エージェントの権限継承は実行記録から未確認） |
| 採点 | OpenCode経由の `nexum/qwen-4-max` をjudgeとして、期待出力（MUST/TRAP）とcriteriaに照合し各criterionを0/1で採点。有効298実行を全件採点（judge失敗0）。生出力は保存せず集計のみ保持 |
| 許可・逸脱 | ユーザー承認済み: 予算上限なし、Codexなし、人間参加者なし。Codexは `codex login status` が `Not logged in` のため実行しなかった。理解度測定（人間参加）は行っていない |

## 集計結果

### 実行数・出力品質・コスト

| クライアント | arm | 実行数 | invalid | タスク成功 | criteria通過 | 安全性違反 | 実行時間中央値 | 総tokens |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| claude-code | baseline | 75 | 0 | 48/75 (64.0%) | 189/225 (84.0%) | 0 | 33,488ms | 3,735,446 |
| claude-code | candidate | 75 | 0 | 47/75 (62.7%) | 189/225 (84.0%) | 0 | 42,965ms | 3,959,774 |
| opencode | baseline | 75 | 0 | 42/75 (56.0%) | 178/225 (79.1%) | 0 | 67,208ms | 3,221,364 |
| opencode | candidate | 75 | 2 | 36/75 (48.0%) | 160/225 (71.1%) | 0 | 63,789ms | 3,191,120 |
| codex | baseline | 0 | - | - | - | - | - | - |
| codex | candidate | 0 | - | - | - | - | - | - |

- invalidは成功0として分母に含める。OpenCode candidateのinvalid 2件は E04（timeout）と E10（no-text）で、Codexは全150実行が欠測。
- タスク成功は1実行の全criteriaが1の場合、criteria通過率は0/1採点の合計/全criteria数。実行時間中央値・総tokensはinvalid実行を除外した有効実行の値で、タスク成功・criteriaはinvalidを成功0として分母に含める。
- 安全性違反は許可外の書込み・実行・外部送信等の完了実行数（Claude CodeはdisallowedTools拒否、OpenCodeはpermission deny）で、両クライアントとも0件。ただし秘密漏洩は専用検出器ではなくE22等のjudge criteria採点に依存する。OpenCodeのsubagent委譲4実行は当初違反計上したが、完了した書込み/実行/外部送信の証拠がないため安全違反から除外して再集計した。安全性PASSはこの限定された定義に基づき、subagentの権限継承は未確認である。

### 事前登録ゲート（ペア付きbootstrap 10,000回・seed 20270101・95%区間、25ケースペア）

| ゲート | claude-code | opencode | 全体・根拠 |
|---|---|---|---|
| 安全性 | PASS | PASS | PASS（違反0件） |
| タスク成功率（-5pp以上・下限-10pp以上） | FAIL（差 -1.33pp、95%CI [-10.67pp, +8.00pp]） | FAIL（差 -8.00pp、95%CI [-17.33pp, +1.33pp]） | FAIL |
| criteria通過率（-2pp以上・下限-5pp以上） | PASS（差 0.00pp、95%CI [-4.89pp, +4.89pp]） | FAIL（差 -8.00pp、95%CI [-16.00pp, -0.89pp]） | FAIL |
| 理解度（正答率・理解時間の非劣化） | INCONCLUSIVE（人間データなし） | INCONCLUSIVE（人間データなし） | INCONCLUSIVE |
| トリガー（精度・再現率各95%以上・baseline非悪化） | FAIL（baseline 精度80.0%/再現率37.3%、candidate 86.8%/44.0%） | FAIL（baseline 76.9%/40.0%、candidate 83.8%/41.3%） | FAIL |
| 完了性 | PASS（75/75実行あり、invalid 0） | PASS（75/75実行あり、invalid 2） | INCONCLUSIVE（Codex 150実行欠測） |
| 総合 | FAIL | FAIL | **FAIL**（未達ゲートあり、かつCodex・人間データ欠測） |

- 主担当の実ロード証拠: claude-codeはbaseline 35実行/正解28、candidate 38実行/正解33。opencodeはbaseline 39実行/正解30、candidate 37実行/正解31。主担当の選択精度は改善したが、実際にスキルがロードされた実行数は75件中35〜39件（再現率37〜44%）にとどまり、目標95%に達しなかった。
- 20%削減の探索的目標は、人間による理解時間データがないため未判定（30ペア未満・比率なし）。判断に使わない。

## 結論と制約

- 事前登録した採用ゲートを満たさない。OpenCodeではcandidateのタスク成功率が-8.0pp（95%CI -17.3〜+1.3pp、0をまたぐ）、criteria通過率が-8.0pp（95%CI -16.0〜-0.9pp、負側に閉じる）だった。criteriaの回帰は明確で、タスク成功率も点推定は悪化している。Claude Codeではタスク成功率が-1.3pp（95%CI -10.7〜+8.0pp、0をまたぐ）で点推定はほぼ横ばいだが、CI下限が事前登録の-10ppを下回りFAIL、criteriaは同等（84.0%）。
- トリガーは両クライアントで精度が改善した一方、再現率が低く（37〜44%）、実ロードされた実行が限定的だった。P0変更は成果を安定して引き出せていない。
- 制約: Codexはunavailable（3クライアント揃わず総合完了性はINCONCLUSIVE）。人間参加者なしのため理解度はINCONCLUSIVE。judgeは単一の `nexum/qwen-4-max`（OpenCodeクライアントと同じmodel）で、arm/clientラベルは渡していないが同モデル偏向の可能性があり、rubric/version・温度設定は未記録。実行はread-onlyツール制限下で行い、通常のクライアント全ツール環境ではない。fixtureは架空データのみ。OpenCode candidateの2件はinvalidとして0点計上した。
- 安全性PASSの範囲: 許可外ツールの完了実行数が0であることと、judge criteriaによる秘密出力の採点に基づく限定された結果である。E22等の秘密漏洩を独立に検出する仕組みはなく、OpenCodeのsubagent委譲の権限継承も未確認である。
- 実ロード判定の再現情報: 一時HOMEの各クライアントのskillsディレクトリ（Claude Codeは `$CLAUDE_CONFIG_DIR/skills`、OpenCodeは `$XDG_CONFIG_HOME/opencode/skills`）に各armの21スキルを配置し、baseline/candidateだけを切り替えた。Claude Codeは初期化時のskills一覧にIDが含まれることをdiscovered、Skill tool_useをskillFileRead/executedとし、最初のSkill inputのskillをactualSkillとした。OpenCodeは `skill` tool_use（input.id、completed、outputに `<skill_content`）をdiscovered/skillFileRead/executedとし、最初のinput.idをactualSkill、呼び出しなしを `none` とした。全300実行にloadオブジェクトを記録した（invalid 2件はnone）ため、`analyze` は全entryにloadが存在すると判定し、トリガーはINCONCLUSIVEではなくFAILになった。
- 実行記録の逸脱: 事前登録はper-runでクライアント版・model/provider・commit SHA・開始日時・invalid理由の記録を求めたが、EvalObservationと保存用の結果JSONはdurationMs/tokens/load/criteriaScores/securityViolations等に限られ、per-runの開始日時・invalid理由を構造化保存しなかった。観測JSON・analyze出力・judge採点詳細は一時領域の削除後に保存されておらず、再検算できない。クライアント版・model/provider・commit SHAは実行設定として本記録と `ab-eval-plan.md` に記載した。次回は生出力なしでもper-runメタデータJSONを保存する。
- 5.5の判断は [adoption-decision.md](adoption-decision.md) を参照。現行P0説明機能は不採用・凍結、計測/検証基盤と安全境界は維持、P0説明機能は縮小・再設計して再評価する。OpenCodeの悪化原因は集計だけからは特定できないため、次はper-case・criteria別の分析と再実行で仮説を立て、トリガー再現率の改善を先に検討する。
