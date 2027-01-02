# 現状調査（2026-12-30 JST）

対象: [固定 main コミット 21b3798](https://github.com/Lamy210/Schnee-dev/tree/21b37983915f37aacece48984510a2a6fc4952fc)。調査時の open PR 0、リモート main のみ（過去の確認も同一 SHA）。ローカル未プッシュは調査外。Git tree は truncated=false、312 blob。全21 SKILL.md、51 references、21 evals.json、9 scripts、common、README、skill-system/catalog/evaluation、CI、session analytics の README/package/主要 src/adapters を取得（122ファイル）。下表は内容・見出し・ケース数の棚卸しで、128 fixture ファイル（`evals/*/fixtures/**`、固定コミットで実測）すべての中身、全実行結果、全ツールのテスト本文を読了・実測したという意味ではない（初稿の147は誤記）。

## 既存21スキルの参照と評価の棚卸し

ケース欄は正例/負例/境界/情報不足/near_miss。品質欄は criteria 数。

| スキル | references（.md省略） | ケース | 品質 |
|---|---|---|---:|
| schnee-code-map | diagram-patterns, output-templates, path-verification | 23/12/12/6/10 | 19 |
| schnee-commit | commit-conventions, pr-body | 8/8/12/4/8 | 27 |
| schnee-consistency | classification, report-patterns | 7/5/6/4/7 | 16 |
| schnee-debug | evidence-and-hypotheses, examples, root-cause-and-fixes | 7/5/5/3/5 | 10 |
| schnee-decision | decision-patterns, decision-record | 8/8/5/3/8 | 15 |
| schnee-docs | doc-types, editing-checklist | 8/8/5/4/7 | 10 |
| schnee-finish | acceptance, evidence | 8/6/6/3/6 | 12 |
| schnee-handoff | handoff-formats, trust-and-resume | 10/9/4/4/6 | 15 |
| schnee-knowledge | schema-and-gate, storage-and-lifecycle, worked-examples | 8/8/6/3/6 | 13 |
| schnee-learn | examples-typescript, explanation-patterns | 9/7/6/3/4 | 12 |
| schnee-question | blocked-work, question-patterns | 5/5/3/2/4 | 10 |
| schnee-reply | reply-patterns, safety-and-escalation | 10/10/4/4/9 | 10 |
| schnee-research | comparison-and-report, research-plan, sources-and-evidence | 8/7/4/3/4 | 12 |
| schnee-retrospective | antipatterns, metrics, report-template | 5/5/3/2/3 | 13 |
| schnee-review | review-protocol, typescript | 10/5/4/2/4 | 8 |
| schnee-scope | classification, scope-control | 9/8/9/3/5 | 16 |
| schnee-skill-creator | common-defects, evals-and-fixtures, workflow | 11/9/7/5/7 | 15 |
| schnee-skill-eval | output-eval, report-example, trigger-eval | 9/10/5/4/6 | 18 |
| schnee-task | estimation, overrun, progress-and-resume | 13/5/6/3/7 | 17 |
| schnee-test | antipatterns, assertions, cases | 5/5/3/2/3 | 9 |
| schnee-visual-spec | output-and-criteria, screen-states | 10/9/7/5/8 | 16 |

## 対応済み・不足の整理

| スキル | 現行の資産 | 今回の扱い |
|---|---|---|
| code-map | Level 1–3、図/実コードID、path verification、変更一覧、静的/観測/未確認 | 主担当: 現状・branch・全体→詳細・垂直 trace。巨大依存図禁止は維持し、モジュール概要図のみ許容。1–3行抜粋/15–30行目安は詳細指示時に解除 |
| learn | 1疑問1回答、通常4行、TS例、言語/ライブラリ/規約 | 主担当: 一行/関数/式評価・原理・型・参照。全行モードには短文制限を適用しない |
| debug | 再現→仮説→根本原因→修正→回帰、evidence-and-hypotheses | 主担当: 失敗trace、原因木、反証、最小再現。新規 RCA スキル不要 |
| research | 一次情報、取得日、版と鮮度、情報源の評価 | 主担当: バージョン検出・適合判定・引用、任意 docs provider |
| review | 欠陥・CI・規約・テスト・影響と重大度 | 既存判定維持、trace/evidence補助で潜在問題を評価 |
| consistency | 規約・既存先例・6分類 | 命名や設計差の根拠を提供、欠陥レビューと混ぜない |
| finish | 受入条件と証拠の照合 | status の実装と検証軸を分離、提出判定はここ |
| test | 正常/異常/境界、assertion、mutation思考 | シナリオと回帰・最小再現の評価 |
| visual-spec | 仕様の画面・操作・状態 | 完成イメージと実コード経路を区別、要件対応 |
| commit | Git変更・PRテンプレート・実行権限 | branch snapshotを再利用、書込みは明示指示時のみ |
| decision | 比較・反証条件 | 修正方法やOSS選定、学習の主目的で強制しない |
| docs | 読者に応じた文書作成 | レポートを永続化する依頼でのみ利用 |
| handoff | 証拠・再開前照合 | ページ分割・snapshot invalidationと接続 |
| knowledge | 根拠・範囲・鮮度・保存ゲート | 版付き知識のみ再利用、保存は既存権限 |
| question | 早期相談 | 重要な比較基準/権限不足だけ聞く |
| reply | 返信草案 | 変更なし、説明を勝手に送信しない |
| retrospective | セッション時間・ボトルネック | 理解時間の任意測定、内容や個人評価は保存しない |
| scope | 今回/別件/判断待ち | 大規模差分や追加欠陥の範囲管理 |
| skill-creator | 本文・参照・fixture・QA | 既存スキル改修手順と据え置き契約 |
| skill-eval | trigger/quality/A-B | 既存判定を基準に実測、候補提案と実行を分ける |
| task | 分割・時間・再開 | 大規模解析の進捗/残り範囲 |

## スクリプト・ツールの事実

| パス | 現状 / ギャップ |
|---|---|
| scripts/change_report.sh | worktree mode は従来どおりHEAD既定で作業ツリー状態・numstat・untracked・直近commit。cleanなら `(変更なし)` で早期終了。`--mode branch --base <ref> [--head <ref>]` はmerge-base..headのコミット済み差分だけをNUL安全に列挙し、raw/numstatと `--unified=0` hunkの旧新行数を照合（`lines=verified|mismatch`）、実行前後のref/merge-base再解決、`--no-ext-diff --no-textconv`、`--literal-pathspecs`、JSONエスケープしたold/newパス、`status=complete|partial`・`scope=merge-base..head` を出力する。終了コード0/2/3/4。`scripts/test_change_report.py` 11件でfixtureを検証 |
| scripts/inventory.sh | Claude CLIやインストール済みスキル・pluginの棚卸し。アプリコード構造とは別物、流用しない |
| scripts/install.sh / test_install.sh | skills/* をコピー、既定dry-run、--target、同名更新。他のスキルを消さない。共通参照をrepo直下だけに置くと配布時に欠落するためスキル内正本＋生成/整合性検査を検討。外部ツール導入は別opt-in |
| scripts/check_skills.sh | 本文・frontmatter・references等の静的チェック、行数上限 |
| scripts/check_evals.sh | 6区分、最低件数5/5/3/2/3、正負重複・near_miss参照・fixture/期待出力分離に加え、`output_quality.cases` のid/requirement/prompt/fixture/expected_output/criteria・参照存在・入力/期待分離・id/prompt重複を検査。正例は正規化完全一致をNG、3-gram Jaccard>=0.50の高類似を警告（near_missはexpected_skillのshould_triggerと比較） |
| scripts/check_docs_stats.sh | docs とケース・ファイル統計の整合、変更時に更新 |
| scripts/trigger_eval.py | Claude CLI stream-json の Skill tool_useを測定する設計。OpenCode/Codex 実行証拠にはそのまま使えない。既存しきい値は各ケース多数決 >0.5 |
| scripts/session_analytics.sh | 既存 session analytics CLI ラッパー |
| tools/session-analytics/ | README/contract/config/hooks/recorder/report/storage・Codex/OpenCode adapter。メタデータだけ、ローカルSQLite、実行時間の集計。コード値/ログ本文は対象外。同じDBへトレース本文を入れない |
| tools/code-understanding/ | 3.3 TypeScript compiler checker任意アダプタ、3.4 IR validator/render、3.5 セキュリティ・権限・性能fixtureを実装済み（Node 24型ストリッピング、外部依存なし）。`src/ts-checker-adapter.ts` は `--allow-dependency typescript` がない限り外部モジュールを読み込まず、classic Compiler API必須・tsconfig/root allowlist・symlink逸脱拒否・識別子のシンボル/型/source span（0-based半開区間）・未解決/型不明・診断・timeout時partialをJSON化する。`src/ir-validator.ts` はP0/P1検証と `schemaVersion=1` 付与条件、`timeoutMs` 上限を検査し、`src/ir-render.ts` はASCII/Markdown/Mermaid・HTMLエスケープ・Mermaid検証/フォールバック・chunk・maxBytes・coverage・manifestを実装。`schema/ir-v1.schema.json` はP1完全IRのJSON Schema。CLIは `bin/ts-checker.ts` / `bin/ir.ts`（`--timeout-ms` 含む）。永続キャッシュは持たず、再実行で再検証する。`test/security-and-performance.test.ts` 5件でpath逸脱/symlink/HTML・Mermaid注入/timeout/500 Step性能/書き込みなしを確認。4.1の外部docsクエリゲート（`src/external-doc-query.ts`、`schema/external-doc-query.schema.json`、`bin/external-doc-query.ts`）とモック送信0件テスト6件も実装済み（実送信なし（後に4.1実送信PoCを実施））。4.2のBCD互換（`src/bcd-compat.ts`、`schema/bcd-dataset-v2.schema.json`、`fixtures/bcd/dataset-v1.json` / `dataset-v2.json`、`bin/bcd-compat.ts`、テスト6件）も実装済みで、固定datasetVersion・数値版比較・v1/v2移行・flags/partial/range/removed/derived・`correctness: "not-evaluated"` を扱う（実BCDデータ照合は未実施）。4.3のLSP/Tree-sitter比較（`src/position-encoding.ts`、`src/lsp-adapter.ts`、`src/tree-sitter-adapter.ts`、`src/parser-benchmark.ts`、`fixtures/parsers/benchmark.json`、`bin/parser-compat.ts`、テスト8件）も実装済みで、LSP capability/positionEncoding、UTF-8/16/32変換、Tree-sitter grammar検証（ABI 13–15）、CST byte位置・構文エラー、3モードの精度・宣言負荷比較を扱う。root絶対パス・NUL/制御文字・別ファイルURI拒否、重複claim排除、LSP partialのcombined伝播、unavailableは`evaluated: false`・metrics/tradeoff null（fixtureレベル完了。実サーバー/ネイティブruntime未実行、負荷はfixture宣言値、実測比較は別途承認後）。実TS 5.9.3/6.0.2で任意確認、TS 7.1.2は非互換として `compiler-api-incompatible`。5.4は事前登録 `docs/code-understanding/ab-eval-plan.md`、`src/ab-eval.ts` / `bin/ab-eval.ts`、テスト12件（メタデータ必須検証・per-case/criteria別分析・CLI `--require-metadata` を含む）に加え、2027-01-01にユーザー承認下でclaude-code/opencode 2クライアント300実行（有効298、invalid 2、Codex 150欠測）を実施し、judge298件採点と `analyze` を実行した。安全性PASS、タスク成功率FAIL、criteria FAIL（opencode）、トリガーFAIL（再現率37–44%）、理解度/完了性INCONCLUSIVEで事前登録ゲート未達（[ab-eval-results.md](ab-eval-results.md)）。判定はjudge `nexum/qwen-4-max`（OpenCodeクライアントと同モデルの単一judge、偏向の可能性あり）と実行記録メタデータの保存逸脱の制約がある。5.5で現行P0説明機能は不採用・凍結、計測・検証基盤と安全境界は維持と判断し、2027-01-01のユーザー承認後にP0説明機能をbaseline相当へ戻した（再評価は縮小版で実施、[adoption-decision.md](adoption-decision.md)）。再評価の事前登録を [reeval-preregistration.md](reeval-preregistration.md) に固定し、縮小候補 [reeval-candidate.md](reeval-candidate.md)（baseline 7efaddc / candidate b9135e5）を2027-01-01にユーザー承認下で再評価した。2クライアント300実行・invalid 0・Codex 150欠測・二重judge（一致率 criteria 93.0%）で、総合ゲートFAIL（safety PASS、task/criteria/trigger FAIL、understanding/completeness INCONCLUSIVE）。結果と制約は [reeval-results.md](reeval-results.md) を参照。4.1は2027-01-01の承認後に `src/context7-transport.ts` / `bin/context7-poc.ts`（`--approve-external` 必須、`X-Context7-Benchmark: skip`、テスト4件）で実送信PoCを実施し、HTTP 200・版verified・公式原文一致を確認（全55件 pass、[external-doc-poc.md](external-doc-poc.md)）。4.5の承認済み隔離実測trace（`src/isolated-trace.ts` / `bin/isolated-trace.ts` / `fixtures/isolated-trace/`、`--approve-execution` 必須、Node permission model + macOS sandbox-exec、テスト5件）を実装・実施し、`chain.ts` の観測は静的・手計算と一致、隔離プローブで書き込み・root外読み取り・子プロセス・ネットワーク拒否を確認（全60件 pass、macOS実測、他OSはsandbox-exec不在でunavailable、[isolated-trace-check.md](isolated-trace-check.md)） | source-range.ts（0-based UTF-16半開SourceSpanの生成・検証・slice、test/source-range.test.ts 5件）、change-report-normalizer.ts（change_report出力の構造化、bin/change-report-normalizer.ts、test/change-report-normalizer.test.ts 5件）も追加。snapshot.ts（change_reportヘッダからSnapshotMetadataを抽出、bin/snapshot.ts、test/snapshot.test.ts 5件）も追加。 git-diff-adapter.ts（git diff --raw/-numstat -zのパースと構造化、test/git-diff-adapter.test.ts 5件）も追加。 change-report-ir.ts（change_report出力からP1 IR構築、bin/change-report-ir.ts、test/change-report-ir.test.ts 5件）も追加。 capability-negotiation.ts（adapter capability交渉、bin/capability-negotiation.ts、test/capability-negotiation.test.ts 5件）も追加。
| .github/workflows/check.yml | Node 22、static/evals/install/docs/shell/差分・executable・session analytics/code-understanding node test。READMEの Node 24以上とCI Node 22の差は別途互換確認事項（現時点で不具合とは断定しない） |

## 現行の制約と変更方針

docs/skill-system.md: 1依頼1主スキル、補助必要時のみ、100–150行目安・500上限、references段階開示、既存eval契約。instructions/common.md: 証拠再利用・短文・実行と推定の区別・権限・hook候補と実読込の区別。固定コミット21b3798時点では OpenSpec ディレクトリはツリーになく、新しい change のみ提案し、全体系の初期化は別作業とした。現在は PR #25 で `openspec/changes/integrate-code-understanding/` を追加し、OpenSpec CLI v1.6.0 で validate 済み（2026-12-31）。main最終コミット #24 はクロスファイル矛盾解消のため、排他を無条件に解除せず「主担当 vs 補助」の明示的な境界を保つ。

## fixture監査（2026-12-31追記、2027-01-01更新）

固定コミット21b3798の `evals/*/fixtures/**` は128ファイル。内訳は code-map 25、reply 14、review/consistency 各10、commit/debug 各7、task/skill-creator/handoff/docs/skill-eval 各6、test 4、finish/research/visual-spec 各3、decision/question/knowledge/scope/retrospective/learn 各2。主担当・補助スキル（code-map/learn/debug/research/review/test/finish）の入力fixtureと期待出力は本文まで確認した。残りはeval定義・一覧・criteriaを確認し、本文未読を明記する。

5.1（2027-01-01）でE01–E25の新規fixture 128ファイル（入力と `expected-*.md`）を追加し、`evals/*/fixtures/**` は合計256ファイル（隠しディレクトリ配下を含む実測）。主担当6スキルの `output_quality.cases` に25件（code-map 11 / learn 6 / debug 2 / review 1 / research 4 / skill-eval 1）を追加した。期待出力は入力fixture内に置かず、`scripts/check_evals.sh` が参照・分離・重複を検査する。実モデル評価は5.4で実施済み（結果は[ab-eval-results.md](ab-eval-results.md)、事前登録ゲート未達）。縮小候補b9135e5の再評価結果は[reeval-results.md](reeval-results.md)（2クライアント300実行、総合FAIL）。

| スキル | 確認したfixture | 再利用できる資産 | 今回の設計に対する不足 |
|---|---|---|---|
| code-map | search-sample + expected-path/output、branch-sample、change-sample、multi-change-sample + expected-* | 検索経路、`??`/`||`分岐、変更前後、複数変更一覧 | merge-base専用、shallow、rename/binary/mode-only/特殊文字path、全行coverage、巨大差分、深い未確認 |
| learn | snippet.ts（reduce/`??`）、expected-points.md | 短文の式・境界・層の区別 | 全行モード、loop/closure/async/Promise.all、短絡右辺の副作用、mutable参照 |
| debug | search-bug/（route/search/db/test）、expected-cause.md | ページ境界のoff-by-one、反証仮説、修正前後・回帰 | Step ID付き実行trace、深いnested/async原因、契約不一致の別fixture |
| research | brief.md / sources.md / expected-points.md | 架空2候補、版付きURL・取得日、古い版の矛盾 | lockfile/runtimeの3版差、BCD flags/partial、branch間の版差、外部送信拒否 |
| review | order-api/、expected-findings.md | MUST/SHOULD/TRAP、回帰・弱いテスト、複数欠陥 | 差分比較の前後trace、CI不明時の仮説分離 |
| test | discount/（spec/code/test）、expected-tests.md | 境界・優先度・実行未実行の区別 | 全行traceや修正後回帰のtrace連携は別ケースで補う |
| finish | export-empty-range/（request/status）、expected-verdict.md | PASS/FAIL/UNVERIFIED、証拠照合 | 仕様→実装→検証のtrace連携は追加評価が必要 |

新規fixtureは既存の入力/期待出力分離（`check_evals.sh` が期待出力の混入を検査）を維持し、既存fixtureで評価できるケースはプロンプトや期待出力を拡張して重複を作らない。E01–E25の確定割当と新規パスは [fixture-allocation.md](fixture-allocation.md)、評価ケースとの対応は [eval-plan.md](eval-plan.md) の重複・fixture監査を参照。
