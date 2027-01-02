# 受入条件照合（5.3・5.4・5.5反映、2027-01-01）

OpenSpec `integrate-code-understanding` の要求 CU-01〜CU-11 を、2027-01-01時点（5.4実ロードA/B評価後）の実装・fixture・検証結果に照合した記録。**受入（採用）の宣言ではない**。5.4の実ロードA/B評価は2クライアントで実施し、事前登録ゲートは未達（総合FAIL、Codex・人間データ欠測により一部INCONCLUSIVE）だった（[ab-eval-results.md](ab-eval-results.md)）。5.5の採用判定は [adoption-decision.md](adoption-decision.md) に記録した（現行P0拡張は不採用・凍結、計測/検証基盤と安全境界は維持、P0説明機能は縮小再設計して再評価）。2027-01-01のユーザー承認後、別PRでP0説明機能をbaseline相当へ戻し、安全境界と計測・検証基盤を維持した。本記録は受入宣言ではなく、総合判定は **5.4ゲート未達・5.5で不採用（縮小再設計へ）** とする。2027-01-01の縮小候補再評価も [reeval-results.md](reeval-results.md) のとおり総合ゲート未達（安全性PASS、タスク成功率/criteria/トリガーFAIL、理解度/完了性INCONCLUSIVE）で、`b9135e5` は採用不可で、5.5再判定は独立レビューを経て2027-01-01にユーザー承認され、「b9135e5は採用不可・P0説明機能の凍結継続（次候補は当面作らない）」で確定した。

## OpenSpec validate

`OPENSPEC_TELEMETRY=0 openspec validate integrate-code-understanding --strict --no-interactive --no-color` を再実行し、`Change 'integrate-code-understanding' is valid`（exit 0）を確認した。validate は構文・構造の検査であり、要求の実現を保証しない。

## 要求ごとの照合

| 要求 | 実装・fixtureの根拠 | 状態 |
|---|---|---|
| CU-01 固定snapshotと現状把握 | E01 `status/` fixture、P1 `src/ir-validator.ts` / `schema/ir-v1.schema.json`（P0 IR-lite正本は5.5凍結で削除済み） | 部分。fixtureとvalidatorは静的確認済み。source-range・change-report-normalizer・snapshot・git-diff・change-report-ir・capability-negotiationのツール統合は実装済み。5.4出力品質評価を実施し、総合ゲートは未達 |
| CU-02 比較モードと完全な変更一覧 | `scripts/change_report.sh` branch mode・`scripts/change_report_branch.py`（hunk行数照合・snapshot整合）、E02 `branch-clean`・E03 `branch-modes`・E04 `rename-binary`・E05 `shallow` fixture | 部分。change_reportテスト11件とfixtureは確認済み。5.4出力品質評価を実施し、総合ゲートは未達 |
| CU-03 全行と式の評価 | E06 `chain`・E07 `arrow-closure`・E08 `short-circuit`・E09 `all-lines` fixture（`line-and-expression.md` は5.5凍結で削除済み） | 部分。5.4出力品質評価を実施（criteria通過率: Claude Code同等、OpenCodeで-8.0pp） |
| CU-04 縦型図と反復 | E10 `nested`・E11 `recursion` fixture（`execution-and-trace.md` は5.5凍結で削除済み） | 部分。5.4出力品質評価を実施し、総合ゲートは未達 |
| CU-05 複数シナリオとデータ変化 | `schnee-code-map` / `schnee-learn` references、E12 `cache`・E13 `references`・E14 `data-flow`・E15 `async-promise-all` fixture | 部分。5.4出力品質評価を実施し、総合ゲートは未達 |
| CU-06 原理と根拠区分 | `schnee-learn`・`schnee-research` references、E15・E18・E20 fixture | 部分。5.4出力品質評価を実施し、総合ゲートは未達 |
| CU-07 原因分析と回帰防止 | `schnee-debug` の `root-cause-and-fixes.md`、E16 `contract-null`・E17 `potential` fixture（`diff-trace-and-regression.md` は5.5凍結で削除済み） | 部分。5.4出力品質評価を実施し、総合ゲートは未達 |
| CU-08 バージョンと一次情報 | E18 `version`・E19 `bcd`・E20 `version-branch` fixture、BCD互換モジュール（`version-resolution.md` は5.5凍結で削除済み） | 部分。fixtureとBCDテスト6件は確認済み。実BCDデータ照合は未実施。5.4出力品質評価を実施し、総合ゲートは未達 |
| CU-09 ルーティングと縮退 | 主担当4スキルのdescription・モード・ロード方針（1.3、5.5凍結でbaseline相当へ戻し済み）、E21 `fallback`・E25 `routing-conflict` fixture | 部分。5.4で実ロードを計測: 精度はclaude-code 80.0%→86.8%、opencode 76.9%→83.8%だが、再現率は37.3%→44.0%、40.0%→41.3%で目標95%未達（トリガーゲートFAIL） |
| CU-10 読み取りと情報保護 | 共通安全境界6スキル配布・`src/external-doc-query.ts` ローカルゲート・モック送信0件テスト、E22 `secret`・E23 `path-and-execution` fixture、4.1実送信PoC・`src/context7-transport.ts`・`bin/context7-poc.ts`（テスト4件）、4.5隔離実測trace・`src/isolated-trace.ts`・`bin/isolated-trace.ts`・`fixtures/isolated-trace/`（テスト5件） | 部分。ローカルゲートとfixture、承認付き実送信E2E（4.1、HTTP 200、版verified）、承認済み隔離実測trace（4.5、`chain.ts`の観測・静的・手計算一致、隔離プローブで書き込み/root外読み取り/子プロセス/ネットワーク拒否）を確認済み。5.4の安全性違反は0件 |
| CU-11 正確性と網羅の評価 | E24 `large-diff`・E25 `routing-conflict`、`docs/code-understanding/eval-plan.md` の非劣化条件・探索的20%目標、5.1の25ケース追加、5.4の事前登録 `ab-eval-plan.md` と評価ハーネス（`src/ab-eval.ts` / `bin/ab-eval.ts` の解析・ブートストラップCI・判定ゲート・`load`証拠検証・メタデータ必須検証（`--require-metadata`）・per-case/criteria別分析、テスト12件）、5.4結果 `ab-eval-results.md` | **未達**。5.4は300実行（claude-code/opencode、有効298・invalid 2）を実施。安全性PASS、タスク成功率FAIL（両クライアント）、criteria FAIL（opencode）、トリガーFAIL（両クライアント）、理解度INCONCLUSIVE（人間データなし）、完了性INCONCLUSIVE（Codex 150実行欠測）。20%削減は未判定。5.5で現行P0は不採用・凍結、計測・検証基盤と安全境界は維持し縮小再設計して再評価と判断（[adoption-decision.md](adoption-decision.md)）。2027-01-01の承認後にP0説明機能をbaseline相当へ戻し、安全境界と計測・検証基盤は維持。再評価（7efaddc→b9135e5、2クライアント300実行・invalid 0・Codex 150欠測・二重judge）は安全性PASS、タスク成功率/criteria/トリガーFAIL、理解度/完了性INCONCLUSIVEの総合FAIL（[reeval-results.md](reeval-results.md)）、b9135e5は採用不可で5.5再判定は2027-01-01にユーザー承認され、b9135e5は採用不可・P0説明機能の凍結継続（次候補は当面作らない）で確定 |

## 未完了・未確認（受入を保留する理由）

- 1.1 G0承認は2027-01-01に記録済み（[g0-approval.md](g0-approval.md)）。
- 4.1 実送信PoCと4.5 承認済み隔離実測traceは2027-01-01に実施済み（[external-doc-poc.md](external-doc-poc.md)、[isolated-trace-check.md](isolated-trace-check.md)）。
- 5.4 実ロードA/B評価は2027-01-01にclaude-code/opencodeの2クライアントで実施し、事前登録ゲート未達（[ab-eval-results.md](ab-eval-results.md)）。Codex CLIはインストール済みだが未ログイン（unavailable）で150実行が欠測。人間参加者なしのため理解度はINCONCLUSIVE。judgeはOpenCodeクライアントと同じqwen-4-maxの単一judgeを使用したため同モデル偏向の可能性がある（rubric/version・温度は未記録）。
- 5.5 採用判定は2027-01-01にユーザー指示を受けて記録した（[adoption-decision.md](adoption-decision.md)）。現行P0説明機能は不採用・凍結、計測・検証基盤と安全境界は維持し、P0説明機能は縮小再設計して再評価する。2027-01-01のユーザー承認後、別PRでP0説明機能をbaseline相当へ戻し、安全境界と計測・検証基盤を維持した。OpenCodeの悪化原因はper-case・criteria別分析と再実行で仮説を立てる。
- 再評価の事前登録ドラフトを [reeval-preregistration.md](reeval-preregistration.md) に追加し、縮小候補を [reeval-candidate.md](reeval-candidate.md) に実装した。2027-01-01のユーザー承認後、baseline `7efaddc` / candidate `b9135e5` を2クライアント300実行・二重judgeで再評価し、`ab-eval` のメタデータ検証・per-case/criteria別分析（テスト12件・source-rangeテスト5件・change-report-normalizerテスト5件・snapshotテスト5件・git-diff-adapterテスト5件・capability-negotiationテスト5件、全96件）を実施した。結果は [reeval-results.md](reeval-results.md)（総合FAIL）。
- 実LSPサーバー・実Tree-sitter runtime・実Mermaidレンダラでの検証は未実施（4.3はfixtureレベル）。
- 4.1の実送信E2Eは1ライブラリ・匿名・4リクエストのPoCであり、実APIキー・レート制限・法的規約本文は未確認。
- 5.5再判定は2027-01-01にユーザー承認済み（b9135e5は採用不可・P0説明凍結継続、次候補は当面作らない、計測・検証基盤のみ維持）。
