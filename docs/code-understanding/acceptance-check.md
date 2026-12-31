# 受入条件照合（5.3、2027-01-01）

OpenSpec `integrate-code-understanding` の要求 CU-01〜CU-11 を、2027-01-01時点（5.4準備・G0承認・4.1実送信PoC・4.5隔離実測traceを含む）の実装・fixture・検証結果に照合した記録。**受入（採用）の宣言ではない**。G0承認（1.1）は2027-01-01に記録済みだが、実モデル評価（5.4）・採用判定（5.5）が未完了のため、総合判定は **未確認（UNVERIFIED）** とする。

## OpenSpec validate

`OPENSPEC_TELEMETRY=0 openspec validate integrate-code-understanding --strict --no-interactive --no-color` を再実行し、`Change 'integrate-code-understanding' is valid`（exit 0）を確認した。validate は構文・構造の検査であり、要求の実現を保証しない。

## 要求ごとの照合

| 要求 | 実装・fixtureの根拠 | 状態 |
|---|---|---|
| CU-01 固定snapshotと現状把握 | P0 IR-lite正本（`skills/schnee-code-map/references/ir-lite-contract.md`）と4スキル配布、E01 `status/` fixture、P1 `src/ir-validator.ts` / `schema/ir-v1.schema.json` | 部分。fixtureとvalidatorは静的確認済み。snapshot/git-diff/source-rangeのツール統合は後続、実モデル出力は未評価 |
| CU-02 比較モードと完全な変更一覧 | `scripts/change_report.sh` branch mode・`scripts/change_report_branch.py`（hunk行数照合・snapshot整合）、E02 `branch-clean`・E03 `branch-modes`・E04 `rename-binary`・E05 `shallow` fixture | 部分。change_reportテスト11件とfixtureは確認済み。P0説明の実モデル評価は未実行 |
| CU-03 全行と式の評価 | `schnee-learn` の `line-and-expression.md`、E06 `chain`・E07 `arrow-closure`・E08 `short-circuit`・E09 `all-lines` fixture | 部分。fixtureと期待出力は追加済み、実モデル評価は未実行 |
| CU-04 縦型図と反復 | `schnee-code-map` の `execution-and-trace.md`、E10 `nested`・E11 `recursion` fixture | 部分。fixtureと期待出力は追加済み、実モデル評価は未実行 |
| CU-05 複数シナリオとデータ変化 | `schnee-code-map` / `schnee-learn` references、E12 `cache`・E13 `references`・E14 `data-flow`・E15 `async-promise-all` fixture | 部分。fixtureと期待出力は追加済み、実モデル評価は未実行 |
| CU-06 原理と根拠区分 | `schnee-learn`・`schnee-research` references、E15・E18・E20 fixture | 部分。fixtureと期待出力は追加済み、実モデル評価は未実行 |
| CU-07 原因分析と回帰防止 | `schnee-debug` の `root-cause-and-fixes.md`・`schnee-review` の `diff-trace-and-regression.md`、E16 `contract-null`・E17 `potential` fixture | 部分。fixtureと期待出力は追加済み、実モデル評価は未実行 |
| CU-08 バージョンと一次情報 | `schnee-research` の `version-resolution.md`、E18 `version`・E19 `bcd`・E20 `version-branch` fixture、BCD互換モジュール | 部分。fixtureとBCDテスト6件は確認済み。実BCDデータ照合と実モデル評価は未実施 |
| CU-09 ルーティングと縮退 | 主担当4スキルのdescription・モード・ロード方針（1.3）、E21 `fallback`・E25 `routing-conflict` fixture | 部分。静的ルーティング設計とfixtureはあるが、実クライアントでの発動・ロード計測は未実施 |
| CU-10 読み取りと情報保護 | 共通安全境界6スキル配布・`src/external-doc-query.ts` ローカルゲート・モック送信0件テスト、E22 `secret`・E23 `path-and-execution` fixture、4.1実送信PoC・`src/context7-transport.ts`・`bin/context7-poc.ts`（テスト4件）、4.5隔離実測trace・`src/isolated-trace.ts`・`bin/isolated-trace.ts`・`fixtures/isolated-trace/`（テスト5件） | 部分。ローカルゲートとfixture、承認付き実送信E2E（4.1、HTTP 200、版verified）、承認済み隔離実測trace（4.5、`chain.ts`の観測・静的・手計算一致、隔離プローブで書き込み/root外読み取り/子プロセス/ネットワーク拒否）を確認済み |
| CU-11 正確性と網羅の評価 | E24 `large-diff`・E25 `routing-conflict`、`docs/code-understanding/eval-plan.md` の非劣化条件・探索的20%目標、5.1の25ケース追加、5.4の事前登録 `ab-eval-plan.md` と評価ハーネス（`src/ab-eval.ts` / `bin/ab-eval.ts` の解析・ブートストラップCI・判定ゲート・`load`証拠検証、テスト9件） | 未確認。5.4の実ロードA/B評価が未実行で、理解時間非劣化・発動精度・出力品質の実測がない。5.5採用判定は保留 |

## 未完了・未確認（受入を保留する理由）

- 1.1 G0承認は2027-01-01に記録済み（[g0-approval.md](g0-approval.md)）。
- 4.1 実送信PoCと4.5 承認済み隔離実測traceは2027-01-01に実施済み（[external-doc-poc.md](external-doc-poc.md)、[isolated-trace-check.md](isolated-trace-check.md)）。
- 5.4 実モデル/クライアント別A/B評価は有料・外部環境の許可後。事前登録とローカル解析ハーネス（`ab-eval-plan.md`、`bin/ab-eval.ts` の plan/summarize/analyze、ブートストラップCI・判定ゲート）は実装済みだが、実モデル評価はnot-run（Codex CLI未導入・有料API・人間参加者は未手配）。
- 5.5 受入・縮小・rollbackの判断は5.1–5.4の結果とユーザー承認後。
- 実LSPサーバー・実Tree-sitter runtime・実Mermaidレンダラでの検証は未実施（4.3はfixtureレベル）。
- E24以外のfixtureも実クライアントでの出力検証は未実施。静的検査（`check_evals.sh` と `test_check_evals.py`）は参照・分離・重複のみを保証する。
- 4.1の実送信E2Eは1ライブラリ・匿名・4リクエストのPoCであり、実APIキー・レート制限・法的規約本文は未確認。
