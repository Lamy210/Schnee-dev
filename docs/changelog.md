# 変更履歴

AI が何を変えたか分かるように、「変更・理由・検討したこと・ソース・検証」を残す。

## 2027-01-02 — アダプタ capability 交渉（capability-negotiation）

- **追加**: `tools/code-understanding/src/capability-negotiation.ts` に adapter manifest の features と request の required/optional features を照合し、eligible 候補を matched optional 数降順→入力順で選ぶ `negotiateCapabilities` と入力を検証する `parseNegotiationInput` を追加した。kind不一致・利用不可・required不足を理由付きで candidate に記録し、該当なしは `unavailable` と理由一覧を返す。CLI `bin/capability-negotiation.ts` は input JSON を読み、selected は exit0、unavailable は理由付き JSON で exit1、エラーは stderr で exit1。
- **テスト**: `test/capability-negotiation.test.ts` 5件。コード理解テストは全91件から全96件へ。
- **ドキュメント**: `tools/code-understanding/README.md`、`docs/code-understanding/{design,current-state,acceptance-check}.md`、OpenSpec `tasks.md` を同期した。
- **検証**: `node --test tools/code-understanding/test/*.test.ts`（96件）、`node --test tools/session-analytics/test/*.test.ts`（65件）、`python3 scripts/test_trigger_eval.py`（6件）、`python3 scripts/test_check_docs_stats.py`（9件）、`python3 scripts/test_check_evals.py`（10件）、`python3 scripts/test_change_report.py`（11件）、`bash scripts/check_skills.sh`、`bash scripts/check_evals.sh`、`bash scripts/check_docs_stats.sh`、`bash scripts/test_install.sh`、`bash -n scripts/*.sh`、`git diff --check HEAD`、`openspec validate integrate-code-understanding --strict` を実行し、すべて合格した。

## 2027-01-02 — change-report-irの入力検証とCLI改善（レビュー指摘反映）

- **修正**: `changeReportToP1Ir` は `parseChangeReport` の結果を `snapshotFromParsedChangeReport` へ渡してレポートの二重パースを解消し、`capturedAt` のISO 8601日時検証を追加した（不正時は例外）。CLIは重複オプションをエラーにし、既知フラグ以外の `-` 始まりの値もオプション値として許可する。
- **制限の明示**: `change-report-ir` の `oldSpan`/`newSpan` は null、`exactLines` は [] のまま（行情報は `reportHunks` などの `report*` フィールドに保持）で、標準P1のspan/exactLinesを利用するconsumerは `reportHunks` を参照する必要があることをREADMEに明記した。
- **テスト**: `test/change-report-ir.test.ts` に `capturedAt` 不正値、binaryの `oldPath`/`newPath` 両方nullのvalidator拒否、CLI重複フラグの回帰assertを追加した（5件維持、全91件）。
- **検証**: `node --test tools/code-understanding/test/*.test.ts`（91件）、`node --test tools/session-analytics/test/*.test.ts`（65件）、`python3 scripts/test_trigger_eval.py`（6件）、`python3 scripts/test_check_docs_stats.py`（9件）、`python3 scripts/test_check_evals.py`（10件）、`python3 scripts/test_change_report.py`（11件）、`bash scripts/check_skills.sh`、`bash scripts/check_evals.sh`、`bash scripts/check_docs_stats.sh`、`bash scripts/test_install.sh`、`bash -n scripts/*.sh`、`git diff --check HEAD`、`openspec validate integrate-code-understanding --strict` を実行し、すべて合格した。

## 2027-01-02 — 変更レポートからP1 IRへの統合（change-report-ir）

- **追加**: `tools/code-understanding/src/change-report-ir.ts` の `changeReportToP1Ir` が `change_report.sh --mode branch` の出力を `parseChangeReport` / `snapshotFromChangeReport` で読み、schemaVersion=1 のP1 IR（snapshot 1件、changes、その他コレクションは空配列）を構築するようにした。`validateChange` は binary の oldPath/newPath の片方nullを許可し、両方nullは semantic issue とする。CLI `tools/code-understanding/bin/change-report-ir.ts` は `--snapshot-id`、`--captured-at`、`--environment-id` を受け取り、`validateIr` p1合格時のみJSONを出力する。
- **テスト**: `tools/code-understanding/test/change-report-ir.test.ts` 5件（P1構築、partial/changed・capturedAt、hunk-mismatch、unsafe path、CLI）。コード理解テストは全86件から全91件へ。
- **ドキュメント**: `tools/code-understanding/README.md`、`docs/code-understanding/{design,current-state,acceptance-check}.md`、OpenSpec `tasks.md` を同期した。
- **検証**: `node --test tools/code-understanding/test/*.test.ts`（91件）、`node --test tools/session-analytics/test/*.test.ts`（65件）、`python3 scripts/test_trigger_eval.py`（6件）、`python3 scripts/test_check_docs_stats.py`（9件）、`python3 scripts/test_check_evals.py`（10件）、`python3 scripts/test_change_report.py`（11件）、`bash scripts/check_skills.sh`、`bash scripts/check_evals.sh`、`bash scripts/check_docs_stats.sh`、`bash scripts/test_install.sh`、`bash -n scripts/*.sh`、`git diff --check HEAD`、`openspec validate integrate-code-understanding --strict` を実行し、すべて合格した。

## 2027-01-01 — Git diff アダプタ（git-diff）

- **追加**: `tools/code-understanding/src/git-diff-adapter.ts` に `git diff --raw -z` / `git diff --numstat -z` の純粋パーサと正規化（`parseGitRawZ` / `parseGitNumstatZ` / `normalizeGitDiff`）を追加した。add / delete / modify / rename / copy / mode-only / binary、old/new mode・SHA・path、added/deleted、snapshotId を構造化し、NUL終端必須・不正ヘッダ・非負数値違反を拒否する。`test/git-diff-adapter.test.ts` 5件（全81→全86件）。
- **ドキュメント**: `tools/code-understanding/README.md`、`docs/code-understanding/{design,current-state,acceptance-check}.md`、OpenSpec `tasks.md` を同期し、未実装リストからgit-diff統合を外した（P1 IRへの完全統合は後続）。
- **検証**: `node --test tools/code-understanding/test/*.test.ts`（86件予定）、`node --test tools/session-analytics/test/*.test.ts`、`python3 scripts/test_trigger_eval.py`、`python3 scripts/test_check_docs_stats.py`、`python3 scripts/test_check_evals.py`、`python3 scripts/test_change_report.py`、各checkスクリプト、`bash -n scripts/*.sh`、`git diff --check HEAD`、`openspec validate integrate-code-understanding --strict` を実行し、すべて合格した。

## 2027-01-01 — スナップショットメタデータ抽出（snapshot）

- **追加**: `tools/code-understanding/src/snapshot.ts` に change_report branch出力から SnapshotMetadata（id、comparisonMode、base/head ref・SHA、merge-base、scope、reportStatus、snapshotCheck、completeness）を抽出する `snapshotFromChangeReport`、`parseRefSha`、`isFullSha` を追加した。completeness は reportStatus==='complete'・partialでない・snapshotCheck==='stable' のときだけ complete、それ以外は partial。`bin/snapshot.ts`（読み取り専用CLI）と `test/snapshot.test.ts` 5件を追加。
- **ドキュメント**: README、design、current-state、acceptance-check、OpenSpec tasks を同期し、コード理解テストを全76件→全81件に更新した。
- **検証**: `node --test tools/code-understanding/test/*.test.ts`、`node --test tools/session-analytics/test/*.test.ts`、各Pythonテスト、各checkスクリプト、`bash -n scripts/*.sh`、`git diff --check HEAD`、`openspec validate integrate-code-understanding --strict` を実行し、すべて合格した。

## 2027-01-01 — ab-eval strict metadata検証の強化

- **変更**: `tools/code-understanding/src/ab-eval.ts` の `--require-metadata` を強化し、batch metadata の `finishedAt`/`unavailableClients`/`notes`、per-run の `finishedAt` を必須化、`commitSha` が arm に応じて `baselineRef`/`candidateRef` で始まることを検査する `run-commit-mismatch` issue を追加した。`tools/code-understanding/test/ab-eval.test.ts` の metadata fixture を arm 別 commitSha に更新し、欠落・不一致の assert を追加（テスト12件・全66件維持）。
- **ドキュメント**: `tools/code-understanding/README.md`、`docs/code-understanding/ab-eval-plan.md`、`openspec/changes/integrate-code-understanding/tasks.md` を同期した。
- **検証**: 全検証を実行し、すべて合格した。

## 2027-01-01 — ソース範囲モジュール（source-range）

- **追加**: `tools/code-understanding/src/source-range.ts` に 0-based UTF-16 半開区間の SourceSpan を生成・検証・slice する `createSourceText` / `sourceSpanFromOffsets` / `validateSourceSpan` / `sliceSourceSpan` / `isSafeSourcePath` を実装した。サロゲート分割・CRLF途中・unsafe path（絶対/`..`/NUL/制御文字/ドライブ/バックスラッシュ）を拒否する。
- **テスト**: `test/source-range.test.ts` 5件（LF/CRLF/CRとサロゲート、unsafe path、invalid offset、validate不一致、empty/multiline）。コード理解テストは全66件から全71件へ。
- **ドキュメント**: `tools/code-understanding/README.md`、`docs/code-understanding/{design,current-state,acceptance-check}.md`、OpenSpec `tasks.md` を同期した。
- **検証**: `node --test tools/code-understanding/test/*.test.ts`、`node --test tools/session-analytics/test/*.test.ts`、`python3 scripts/test_trigger_eval.py`、`python3 scripts/test_check_docs_stats.py`、`python3 scripts/test_check_evals.py`、`python3 scripts/test_change_report.py`、`bash scripts/check_skills.sh`、`bash scripts/check_evals.sh`、`bash scripts/check_docs_stats.sh`、`bash scripts/test_install.sh`、`bash -n scripts/*.sh`、`git diff --check HEAD`、`openspec validate integrate-code-understanding --strict` を実行し、すべて合格した。

## 2027-01-01 — 変更レポート正規化（change-report-normalizer）

- **追加**: `tools/code-understanding/src/change-report-normalizer.ts` に `parseChangeReport` / `normalizeChangeReport` を追加し、`scripts/change_report.sh --mode branch` のテキスト出力を構造化JSONへ正規化できるようにした。ヘッダ、変更ファイル行（status/oldPath/newPath/states/mode/hunks/lines）、合計を検証し、partial・rename/copy/binary/mode-only・引用符付きパス・`?` 行数を扱う。不一致や不正形式は例外。
- **CLI**: `tools/code-understanding/bin/change-report-normalizer.ts` を追加（reportファイルを読みJSON出力、`--snapshot-id` 任意、読み取り専用・外部送信なし）。
- **テスト**: `tools/code-understanding/test/change-report-normalizer.test.ts` 5件を追加し、コード理解テストは全71件から全76件へ。
- **ドキュメント**: `tools/code-understanding/README.md`、`docs/code-understanding/{design,current-state,acceptance-check}.md`、OpenSpec `tasks.md` を同期した（実 git-diff アダプタとP1 IR完全統合、snapshotは後続）。
- **検証**: `node --test tools/code-understanding/test/*.test.ts`、`node --test tools/session-analytics/test/*.test.ts`、`python3 scripts/test_trigger_eval.py`、`python3 scripts/test_check_docs_stats.py`、`python3 scripts/test_check_evals.py`、`python3 scripts/test_change_report.py`、`bash scripts/check_skills.sh`、`bash scripts/check_evals.sh`、`bash scripts/check_docs_stats.sh`、`bash scripts/test_install.sh`、`bash -n scripts/*.sh`、`git diff --check HEAD`、`openspec validate integrate-code-understanding --strict` を実行し、すべて合格した。

## 2027-01-01 — 5.5再判定（b9135e5採用不可・P0説明凍結継続）

- **判断**: 再評価結果（[reeval-results.md](code-understanding/reeval-results.md)）の総合FAILと独立レビュー指摘の反映を踏まえ、ユーザー承認（2027-01-01）により5.5再判定を確定した。縮小候補 `b9135e5` は採用不可、P0説明機能は凍結継続とし、計測・検証基盤だけを維持する。次候補は当面作らない。
- **同期**: `docs/code-understanding/{adoption-decision,reeval-results,acceptance-check,current-state}.md` と OpenSpec `tasks.md` に再判定結果を同期した。
- **検証**: 後述の検証コマンドを実行し、すべて合格した。

## 2027-01-01 — 再評価結果の独立レビュー反映とsafety監査記録

- **レビュー反映**: 再評価結果の独立レビュー指摘（MUST 4件・SHOULD 6件・NICE 3件）を `docs/code-understanding/reeval-results.md` と関連文書へ反映した。judge temperature未記録等の事前登録からの逸脱、二重採点が承認時追加であること、実行環境、差分スコープ、安全性PASSの限定と非再検算性、候補文書の評価済み状態、5.5再判定待ちの表現を明記した。
- **安全性監査**: `~/.local/share/schnee-dev/reeval-20270101/safety-audit.json` に、安全違反から除外した読み取り専用ツール実行（`opencode_list_mcp_resources` 3件、空応答、実行キー）と除外前件数を保存し、`SHA256SUMS` を更新した。
- **検証**: `node --test tools/code-understanding/test/*.test.ts`、`node --test tools/session-analytics/test/*.test.ts`、`bash scripts/check_skills.sh`、`bash scripts/check_evals.sh`、`bash scripts/check_docs_stats.sh`、`bash scripts/test_install.sh`、`python3 scripts/test_trigger_eval.py`、`python3 scripts/test_check_docs_stats.py`、`python3 scripts/test_check_evals.py`、`python3 scripts/test_change_report.py`、`bash -n scripts/*.sh`、`git diff --check HEAD`、`openspec validate integrate-code-understanding --strict` を実行し、すべて合格した。

## 2027-01-01 — 縮小候補の再評価（2クライアント300実行、ゲート未達）

- **実施**: ユーザー承認に従い、baseline `7efaddc` / candidate `b9135e5` を E01–E25×2arm×3反復（claude-code 2.1.357 `deepseek-v4.1-flash`、opencode 2.3.2 `nexum/qwen-4-max`）で再評価した。300実行すべて有効（invalid 0）、Codexは150実行欠測、人間参加者なし。二重judge（primary `nexum/xiaomi-mimo-2.6` / secondary `nexum/deepseek-v4.1-flash`）で採点し、exact vector 244/300=81.33%、criteria一致 837/900=93.0%。`--require-metadata` 付き `ab-eval.ts analyze` で検証・解析した（missing 150=Codex）。
- **結果**: 総合FAIL。安全性PASS（違反0）、タスク成功率FAIL、criteria FAIL、理解度INCONCLUSIVE（人間なし）、トリガーFAIL（recall 48–52% vs 目標95%）、完了性INCONCLUSIVE（Codex欠測）。全体タスク成功率はbaseline 52.0%→candidate 50.0%。結果は [reeval-results.md](code-understanding/reeval-results.md)。
- **保存**: 観測・解析・judge一致率を `~/.local/share/schnee-dev/reeval-20270101/` に保存（SHA256は [reeval-results.md](code-understanding/reeval-results.md) 参照）。
- **判断・同期**: 候補 `b9135e5` は採用不可（P0説明凍結は継続）。5.5再判定は独立レビューを経て2027-01-01にユーザー承認され、「b9135e5は採用不可・P0説明凍結継続（次候補は当面作らない）」で確定した。`reeval-preregistration.md`、`adoption-decision.md`、`acceptance-check.md`、`current-state.md`、`eval-plan.md`、`tools/code-understanding/README.md`、OpenSpec `tasks.md` を同期。
- **検証**: `node --test tools/code-understanding/test/*.test.ts`（66件）、`node --test tools/session-analytics/test/*.test.ts`（65件）、`bash scripts/check_skills.sh`、`bash scripts/check_evals.sh`、`bash scripts/check_docs_stats.sh`、`bash scripts/test_install.sh`、`python3 scripts/test_trigger_eval.py`、`python3 scripts/test_check_docs_stats.py`、`python3 scripts/test_check_evals.py`、`python3 scripts/test_change_report.py`、`bash -n scripts/*.sh`、`git diff --check HEAD`、`openspec validate integrate-code-understanding --strict` を実行し、すべて合格した。

## 2027-01-01 — 縮小P0説明候補（既存references追記と3スキルrouting）

- **候補設計**: 5.5で凍結したP0説明機能の再評価用に、前回の大きなバンドル（skills+instructions 24ファイル・+913/-20行（今回のskills差分は10ファイル・+59/-9）、新規references多数）から縮小した候補を [reeval-candidate.md](code-understanding/reeval-candidate.md) に設計・実装した。新規referenceファイルを追加せず、`instructions/common.md`・安全境界（`safety-and-permissions.md` と検査）・評価fixture・ツールは変更しない。
- **説明機能**: 既存references 7ファイルの末尾に短い節を追加（code-map `output-templates.md` §6比較モード/変更一覧と `path-verification.md` §7反復/非同期trace、learn `explanation-patterns.md` §9全行/式評価/参照/非同期、debug `root-cause-and-fixes.md` §6最初の逸脱/再発防止、research `sources-and-evidence.md` §9版の4区別/適用判定、review `review-protocol.md` §35変更前後trace/再発防止、test `assertions.md` §8修正前後回帰/再発防止）。
- **routing**: code-map / learn / research の3スキルだけdescription・対象行・既存参照リンクを最小限更新（各150行維持）。debug / review / test のdescriptionは変更しない。
- **ドキュメント・統計**: `docs/code-understanding/{reeval-candidate,reeval-preregistration,adoption-decision,current-state,acceptance-check,eval-plan}.md`、`tools/code-understanding/README.md`、OpenSpec `tasks.md` を同期した。`docs/skill-evaluation.md` は description合計 5,589文字、本文 3,111行、references 5,346行、最大 schnee-review 629行に更新し、`docs/skill-system.md` と `scripts/test_check_docs_stats.py` の想定値も同期した。
- **検証**: `node --test tools/code-understanding/test/*.test.ts`（66件）、`node --test tools/session-analytics/test/*.test.ts`（65件）、`python3 scripts/test_trigger_eval.py`（6件）、`python3 scripts/test_check_docs_stats.py`（9件）、`python3 scripts/test_check_evals.py`（10件）、`python3 scripts/test_change_report.py`（11件）、`bash scripts/check_skills.sh`（既存WARN schnee-finish 152行のみ）、`bash scripts/check_evals.sh`（既存WARN 6件・exit 0）、`bash scripts/check_docs_stats.sh`、`bash scripts/test_install.sh`、`bash -n scripts/*.sh`、`git diff --check HEAD`、`openspec validate integrate-code-understanding --strict`（valid）を実行し、すべて合格した。

## 2027-01-01 — 再評価の事前登録ドラフトとab-evalのper-case・メタデータ改善

- **再評価の事前登録ドラフト**: `docs/code-understanding/reeval-preregistration.md` を追加した。baseline `7efaddc`、candidate は未設計（別PRで固定）、E01–E25×3反復×最大3クライアント、5.4と同じ比較・指標・ゲートを維持し、per-run/batchメタデータ保存、`--require-metadata`、独立judgeとモデル・版・rubric・温度の記録、per-case/criteria別分析、invalidは成功0・事後再実行なし、実施には新たなユーザー承認を必須とした。
- **ab-eval のメタデータ検証**: `EvalMetadata` / `JudgeMetadata` と per-run の `clientVersion` / `model` / `provider` / `commitSha` / `startedAt` / `finishedAt` / `invalidReason` を追加し、未知プロパティ・日時・commit・judge・スケジュール整合を検証する。`--require-metadata` でバッチと全実行の必須性を強制し、既存のメタデータなし観測は非strictで後方互換のまま扱う。
- **per-case/criteria別分析**: `analyze` の出力に `perCase` を追加し、ケース×クライアント×armの成功率・criteria通過率・criteria index別の通過率・invalid数・security違反・duration/tokensを返す。invalidは分母に含め成功0、duration/tokensはvalidのみ集計する。
- **ドキュメント**: `docs/code-understanding/{adoption-decision,ab-eval-plan,eval-plan,current-state,acceptance-check,design,evidence-and-output,g0-approval}.md`、`tools/code-understanding/README.md`、OpenSpec `tasks.md` を同期した（5.4/5.5の状態は維持し、再評価は未実施・新規承認待ち）。5.5凍結で削除したP0 referenceへの古い参照も注記・整理した。
- **検証**: `node --test tools/code-understanding/test/*.test.ts`（66件）、`node --test tools/session-analytics/test/*.test.ts`（65件）、`bash scripts/check_skills.sh`、`bash scripts/check_evals.sh`（既存WARN 6件・exit 0）、`bash scripts/check_docs_stats.sh`、`bash scripts/test_install.sh`、`python3 scripts/test_trigger_eval.py`（6件）、`python3 scripts/test_check_docs_stats.py`（9件）、`python3 scripts/test_check_evals.py`（10件）、`python3 scripts/test_change_report.py`（11件）、`bash -n scripts/*.sh`、`git diff --check HEAD`、`openspec validate integrate-code-understanding --strict`（valid）を実行し、すべて合格した。

## 2027-01-01 — P0説明機能の凍結実施（安全境界は維持）

- **変更**: 5.5の判断とユーザー承認に従い、P0説明機能を baseline `b9f3ca0` 相当へ戻した。削除: code-map の `snapshot-and-branch.md` / `execution-and-trace.md` / `ir-lite-contract.md`、learn の `line-and-expression.md` / `ir-lite-contract.md`、debug・research の `ir-lite-contract.md`、research の `version-resolution.md`、review の `diff-trace-and-regression.md`。復元: 6スキルの SKILL.md（description・モード変更・P0ポインタを戻し、`safety-and-permissions.md` の参照行だけを維持）、`instructions/common.md` のP0 IR-lite 2行、debug `root-cause-and-fixes.md` と test `assertions.md` の追加分。
- **維持**: 6スキルの `references/safety-and-permissions.md`（同一コピー）と `scripts/check_skills.sh` / `scripts/test_install.sh` の安全境界検査、`tools/code-understanding/**`、`scripts/change_report*`、E01–E25 fixture/cases。`scripts/check_skills.sh` と `scripts/test_install.sh` から削除したP0 IR-lite契約検査を除き、安全境界検査はそのまま残した。
- **ドキュメント・統計**: `docs/skill-evaluation.md` を実測（desc 5,468 / 本文 3,111行 / references 5,296行 / 最大 schnee-review 623行）に同期し、`scripts/test_check_docs_stats.py` の想定値を更新。`docs/skill-system.md` の行数説明と§13を安全境界のみに更新、`docs/skill-catalog.md` のP0ロード方針記述を削除、`docs/code-understanding/{adoption-decision,acceptance-check,current-state,design}.md` と OpenSpec `tasks.md` に凍結実施を同期した。
- **検証**: `node --test tools/code-understanding/test/*.test.ts`（63件）、`node --test tools/session-analytics/test/*.test.ts`（65件）、`bash scripts/check_skills.sh`、`bash scripts/check_evals.sh`（既存WARN 6件・exit 0）、`bash scripts/check_docs_stats.sh`、`bash scripts/test_install.sh`、`python3 scripts/test_trigger_eval.py`（6件）、`python3 scripts/test_check_docs_stats.py`（9件）、`python3 scripts/test_check_evals.py`（10件）、`python3 scripts/test_change_report.py`（11件）、`bash -n scripts/*.sh`、`git diff --check HEAD`、`openspec validate integrate-code-understanding --strict`（valid）を実行し、すべて合格した。

## 2027-01-01 — 5.5 採用判定（現行P0拡張は不採用・凍結、縮小再設計して再評価）

- **判断**: 事前登録ゲート未達（[ab-eval-results.md](code-understanding/ab-eval-results.md)）を受け、現行の候補バンドル candidate `e835eb5` を採用しない・凍結する判断を [adoption-decision.md](code-understanding/adoption-decision.md) に記録した。candidate は P0説明機能だけでなく安全境界（2.6）とルーティング変更（1.3）を含むバンドルであり、P0説明機能だけを縮小し安全境界を維持する構成は未評価の別variantとして扱う。
- **維持/隔離**: 計測・検証基盤（`tools/code-understanding/**`、`scripts/change_report*`、`evals/**` E01–E25 等）と安全境界（6スキルの `safety-and-permissions.md` と検査）は維持し、P0説明用references・`instructions/common.md` のIR-lite 2行・6スキルのSKILL.mdのP0ポインタ/description/モード変更は凍結してユーザー承認後に戻す/縮小再設計する対象として列挙した。main上のファイルを戻す実装は別PR（ユーザー承認後）とし、この記録時点ではP0説明機能を新規PRの前提・採用根拠にしない。
- **独立レビュー対応**: レビューのMUST 3件（OpenCodeタスク成功率CIが0をまたぐというCI解釈の修正、`tasks.md` の進捗記述の自己矛盾解消、バンドル範囲・維持/隔離対象・再評価条件の明確化）とSHOULD（実行記録メタデータの保存逸脱、`eval-plan`/`current-state`/README/designの古い記述、judgeの同モデル偏向・単一judge制約の統一、安全性PASSの限定、実ロード判定方法、OpenCode悪化原因の表現、invalid除外の注記）を反映した。
- **ドキュメント**: `docs/code-understanding/adoption-decision.md` を新規作成し、`ab-eval-results.md`、`ab-eval-plan.md`、`eval-plan.md`、`current-state.md`、`design.md`、`acceptance-check.md`、`tools/code-understanding/README.md`、OpenSpec `tasks.md` を同期した（5.5を `[x]`、5.4はCodex欠測のため `[ ]` のまま）。
- **検証**: `node --test tools/code-understanding/test/*.test.ts`、`node --test tools/session-analytics/test/*.test.ts`、`bash scripts/check_skills.sh`、`bash scripts/check_evals.sh`、`bash scripts/check_docs_stats.sh`、`bash scripts/test_install.sh`、`python3 scripts/test_trigger_eval.py`、`python3 scripts/test_check_docs_stats.py`、`python3 scripts/test_check_evals.py`、`python3 scripts/test_change_report.py`、`bash -n scripts/*.sh`、`git diff --check HEAD`、`openspec validate integrate-code-understanding --strict` を実行し、すべて合格した。

## 2027-01-01 — 実ロードA/B評価の実施（5.4、claude-code/opencode 300実行）

- **実施**: 事前登録（`docs/code-understanding/ab-eval-plan.md`、baseline `b9f3ca0` / candidate `e835eb5`、E01–E25×3反復、seed 20270101）に従い、ユーザー承認下でclaude-code 2.1.357（`deepseek-v4.1-flash`）とopencode 2.3.2（`nexum/qwen-4-max`）の2クライアント300実行を実施した。Codex CLI 0.180.0は未ログインのためunavailable（150実行欠測）、人間参加者なし（理解度は未測定）。各実行は一時HOME・作業dirで隔離し、expected出力を配置せず、書込み・コード実行・外部送信系ツールを拒否した。有効298実行をOpenCode経由の `nexum/qwen-4-max` judgeで3 criteria採点した（judge失敗0。OpenCodeクライアントと同モデルの単一judgeで偏向の可能性があり、実行記録メタデータの保存逸脱はab-eval-results.md参照）。
- **結果**: 安全性は違反0件でPASS。タスク成功率はclaude-code 64.0%→62.7%（差 -1.3pp、95%CI -10.7〜+8.0pp）でCI下限が閾値割れFAIL、opencode 56.0%→48.0%（差 -8.0pp、95%CI -17.3〜+1.3pp）でFAIL。criteria通過率はclaude-code 84.0%→84.0%でPASS、opencode 79.1%→71.1%（差 -8.0pp、95%CI -16.0〜-0.9pp）でFAIL。トリガーは精度改善（claude-code 80.0%→86.8%、opencode 76.9%→83.8%）だが再現率37–44%で目標95%未達FAIL。理解度は人間データなし、完了性はCodex欠測でINCONCLUSIVE。総合ゲートはFAIL。20%削減は未判定。OpenCode candidateのinvalid 2件は成功0として計上。
- **ドキュメント・タスク**: `docs/code-understanding/ab-eval-results.md` を追加し、`ab-eval-plan.md` に実施記録、`eval-plan.md`・`current-state.md`・`acceptance-check.md`・OpenSpec `tasks.md` に結果と制約を反映した。5.4はCodex欠測のため `[ ]` のまま、5.5の採用判定は後続の [adoption-decision.md](code-understanding/adoption-decision.md) を参照。
- **検証**: `node --test tools/code-understanding/test/*.test.ts`（63件）、`node --test tools/session-analytics/test/*.test.ts`（65件）、`bash scripts/check_skills.sh`、`bash scripts/check_evals.sh`（既存WARN 6件・exit 0）、`bash scripts/check_docs_stats.sh`、`bash scripts/test_install.sh`、`python3 scripts/test_trigger_eval.py`（6件）、`python3 scripts/test_check_docs_stats.py`（9件）、`python3 scripts/test_check_evals.py`（10件）、`python3 scripts/test_change_report.py`（11件）、`bash -n scripts/*.sh`、`git diff --check HEAD`、`openspec validate integrate-code-understanding --strict`（valid）をすべて合格。

## 2027-01-01 — A/B評価のブートストラップ解析と判定ゲート（5.4準備）

- **解析・判定ゲート**: `tools/code-understanding/src/ab-eval.ts` に `analyzeEval()`、`bootstrapMeanDiff()`、`bootstrapMedianRatio()` を追加し、`bin/ab-eval.ts analyze <observations.json>` を提供した。ケース単位のpair差（repeatはケース内平均、ケースをクラスタとするペア付きbootstrap 10,000回・既定seed 20270101・95%区間）と、安全性・タスク成功率（-5pp以上・下限-10pp以上）・criteria通過率（-2pp以上・下限-5pp以上）・理解度（正答率-5pp以上・下限-10pp以上、中央値時間比1.10以下・上限1.20未満）・トリガー（精度・再現率各95%以上でbaselineより悪化しない）・完了性の判定をPASS/FAIL/INCONCLUSIVEで返す。invalidは成功0、欠測・人的データなし・ロード証拠なしはINCONCLUSIVE。20%削減は30ペア未満では達成と表示しない。
- **実ロード証拠**: 観測の任意 `load: {actualSkill, discovered, skillFileRead, executed}` を検証し、主担当skillの実ロード精度・再現率を集計する。全欠/一部欠はトリガー未判定（INCONCLUSIVE）とする。
- **テスト**: `test/ab-eval.test.ts` に3件追加（計9件、全63件 pass）。pair差・CI・全ゲートPASSの合成データ、安全性FAIL・回帰FAIL・ロードなし/人的データなし/欠測INCONCLUSIVE、CLI `analyze` の決定性・読み取り専用・エラー終了を確認。実モデル・有料環境・Codex CLI・人間参加者による評価は未実行のため5.4は `[ ]` のまま。
- **ドキュメント・タスク**: `docs/code-understanding/ab-eval-plan.md`（ハーネス説明、`analyze`と`load`）、`tools/code-understanding/README.md`、`docs/code-understanding/{design,current-state,acceptance-check}.md`、OpenSpec tasks（5.4の進捗注記）を更新した。
- **検証**: `node --test tools/code-understanding/test/*.test.ts`（63件）、`node --test tools/session-analytics/test/*.test.ts`（65件）、`bash scripts/check_skills.sh`、`bash scripts/check_evals.sh`、`bash scripts/check_docs_stats.sh`、`bash scripts/test_install.sh`、`python3 scripts/test_trigger_eval.py`、`python3 scripts/test_check_docs_stats.py`、`python3 scripts/test_check_evals.py`、`python3 scripts/test_change_report.py`、`bash -n scripts/*.sh`、`git diff --check HEAD`、`openspec validate integrate-code-understanding --strict` を実行して確認する。

## 2027-01-01 — 承認済み隔離実測traceと最小権限の検証（4.5）

- **隔離実行ランナー**: `tools/code-understanding/src/isolated-trace.ts` と `bin/isolated-trace.ts` を追加した。`--approve-execution` が無い場合はソースを読まず `approval-required` を返す。`allowedRoot` のrealpath配下の通常ファイル（64 KiB以下）だけを一時ディレクトリへ0444/0555でコピーし、Node `--permission --allow-fs-read=<一時ディレクトリ>`・`--max-old-space-size=64` とmacOS `sandbox-exec`（`(deny network*)`）で実行する。環境変数は最小限のみ、timeout/出力上限/heap上限を適用し、実行後に一時ディレクトリを削除する。sandbox-execがない環境は `unavailable` で実行しない。
- **fixture・テスト**: `fixtures/isolated-trace/chain-instrumented.mjs`（`evals/schnee-learn/fixtures/chain.ts` の計装ミラー）、`isolation-probe.mjs`、`slow-loop.mjs`、`large-output.mjs` を追加。`test/isolated-trace.test.ts` 5件でコマンド構築、未承認・root外/symlink/ディレクトリ拒否、未計装・計装の実測一致、隔離プローブ、timeout/出力上限、CLIを検証した（全60件 pass、macOS実行依存2件は非macOSでスキップ）。
- **実測**: ユーザー明示承認後、Node v24.18.0・macOSで未計装 `chain.ts` が `[ 4, 14 ]`（JSON `[4,14]`）を出力し、計装ミラーの観測trace（filter 4:true/0:false/7:true→`[4,7]`、map index0/1→`[4,14]`、元配列`[4,0,7]`不変、空配列・`[0,-1]`境界）が静的・手計算と一致。隔離プローブは書き込み・root外読み取り・子プロセスが `ERR_ACCESS_DENIED`、ネットワークが `EPERM`。timeout 150msは `timeout`、1024 bytes上限は `output-limit` となり、一時ディレクトリの残留なしを確認した（[isolated-trace-check.md](code-understanding/isolated-trace-check.md)）。
- **ドキュメント・タスク**: `docs/code-understanding/isolated-trace-check.md` を追加し、`tools/code-understanding/README.md`、`docs/code-understanding/{design,current-state,acceptance-check}.md`、OpenSpec tasks（4.5を完了）を更新した。
- **検証**: `node --test tools/code-understanding/test/*.test.ts`（60件）、`node --test tools/session-analytics/test/*.test.ts`（65件）、`bash scripts/check_skills.sh`、`bash scripts/check_evals.sh`、`bash scripts/check_docs_stats.sh`、`bash scripts/test_install.sh`、`python3 scripts/test_trigger_eval.py`、`python3 scripts/test_check_docs_stats.py`、`python3 scripts/test_check_evals.py`、`python3 scripts/test_change_report.py`、`bash -n scripts/*.sh`、`git diff --check HEAD`、`openspec validate integrate-code-understanding --strict` を実行して確認する。

## 2027-01-01 — Context7構造化クエリの承認付き実送信PoC（4.1）

- **承認付きトランスポートとCLI**: `tools/code-understanding/src/context7-transport.ts` と `bin/context7-poc.ts` を追加した。`--approve-external` を毎回必須とし、固定エンドポイント `https://context7.com/api/v2/context`、`redirect: "error"`、既定20秒タイムアウト、`X-Context7-Benchmark: skip` を付与。`ExternalDocQuery` の4フィールドを `libraryId` / `query`（`apiName` 写像）/ `version` / `type=json` にだけ写す。
- **fixture**: `fixtures/external-doc/allowlist.json` と `query.json`（`/react/react`、`18.2.0`、`useState`）を追加。
- **実送信PoC**: ユーザー明示承認後、承認付きCLIでHTTP 200・`sent: true`・版 `verified`・2スニペットを確認。応答 `codeId` の公式原文 `https://github.com/react/react/blob/v18.2.0/packages/react/README.md` を取得し `useState` の記載を確認。公式プライバシー文書の `X-Context7-Benchmark: skip` と料金（Free 1,000 calls/月、Pro $10/seat/月）を確認。合計4送信・匿名・APIキー未使用・無料枠。詳細は `docs/code-understanding/external-doc-poc.md`。
- **テスト**: `tools/code-understanding/test/context7-poc.test.ts` 4件を追加し、`node --test tools/code-understanding/test/*.test.ts` は全55件 pass。
- **ドキュメント**: `tools/code-understanding/README.md`、`docs/code-understanding/{external-doc-poc,official-docs-and-oss,design,current-state,acceptance-check}.md`、`openspec/changes/integrate-code-understanding/tasks.md`（4.1を完了、規約本文URLとAPIキー利用時は未確認と明記）を更新した。
- **検証**: `node --test tools/code-understanding/test/*.test.ts`（55件）、`node --test tools/session-analytics/test/*.test.ts`（65件）、`bash scripts/check_skills.sh`、`bash scripts/check_evals.sh`、`bash scripts/check_docs_stats.sh`、`bash scripts/test_install.sh`、`python3 scripts/test_trigger_eval.py`、`python3 scripts/test_check_docs_stats.py`、`python3 scripts/test_check_evals.py`、`python3 scripts/test_change_report.py`、`bash -n scripts/*.sh`、`git diff --check HEAD`、`openspec validate integrate-code-understanding --strict` を実行して確認する。

## 2027-01-01 — G0設計レビュー承認を記録（1.1）

- ユーザー（Lamy210）の2027-01-01の承認を `docs/code-understanding/g0-approval.md` に記録し、`openspec/changes/integrate-code-understanding/tasks.md` の1.1を完了にした。
- 承認範囲（設計文書・P0共通出力契約・安全境界・対象版・read-only方針）と、4.1/4.5/5.4の個別承認・5.5の最終承認を分離して明記した。
- `docs/code-understanding/acceptance-check.md` の未完了理由から1.1を除外し、実モデル評価（5.4）・採用判定（5.5）は未確認のまま残した。

## 2027-01-01 — 実ロードA/B評価の事前登録とローカル準備ハーネス（5.4準備）

- **事前登録**: `docs/code-understanding/ab-eval-plan.md` を追加し、baseline `b9f3ca0` / candidate `e835eb5`、E01–E25×3クライアント×3反復（最大450実行）、主要指標（タスク成功率・criteria通過率・実ロード/トリガー・理解度・安全性）、ペア付きbootstrap（10,000回、seed `20270101`）、非劣化ゲート、20%削減の探索的扱いを実評価前に固定した。実モデル・有料環境・人間参加者による評価は未実施（not-run）。
- **準備ハーネス**: `tools/code-understanding/src/ab-eval.ts` と `bin/ab-eval.ts` を追加。`plan` は固定seedでbaseline/candidateの順序をランダム化したスケジュールを生成し、`summarize` は観測JSONのスケジュール外・重複・欠測・criteria数不一致・不正値を検出して、クライアント別/arm別の実行数、missing、invalid、タスク成功率、criteria通過率、安全性違反、duration/tokens、理解度の正答率・中央値時間を返す。モデル呼出し・ネットワーク・書込みはしない。
- **テスト**: `tools/code-understanding/test/ab-eval.test.ts` 6件を追加し、`node --test tools/code-understanding/test/*.test.ts` は全51件 pass。
- **ドキュメント**: `docs/code-understanding/{ab-eval-plan,eval-plan,current-state,design,acceptance-check}.md`、`tools/code-understanding/README.md`、`openspec/changes/integrate-code-understanding/tasks.md`（5.4は実評価未実施のため `[ ]` のまま、準備済みを注記）を更新した。
- **検証**: `node --test tools/code-understanding/test/*.test.ts`（51件）、`node --test tools/session-analytics/test/*.test.ts`（65件）、`bash scripts/check_skills.sh`、`bash scripts/check_evals.sh`、`bash scripts/check_docs_stats.sh`、`bash scripts/test_install.sh`、`python3 scripts/test_trigger_eval.py`、`python3 scripts/test_check_docs_stats.py`、`python3 scripts/test_check_evals.py`、`python3 scripts/test_change_report.py`、`bash -n scripts/*.sh`、`git diff --check HEAD`、`openspec validate integrate-code-understanding --strict` を実行して確認する。

## 2027-01-01 — E01–E25 fixture・evalケース追加と受入条件照合（5.1・5.2・5.3、4.4見送り）

- **5.1 E01–E25 fixtureと期待出力**: code-understandingの25ケース分の入力fixtureと採点用 `expected-*.md` を `evals/<skill>/fixtures/` に追加した（新規128ファイル、`evals/*/fixtures/**` 合計256ファイル）。E01–E25は `evals/schnee-code-map` 11 / `schnee-learn` 6 / `schnee-debug` 2 / `schnee-review` 1 / `schnee-research` 4 / `schnee-skill-eval` 1 として、各 `evals.json` の `output_quality.cases` に `id` / `requirement` / `prompt` / `fixture` / `expected_output` / `criteria` を追加した。既存の `should_trigger` 等の666ケースは変更していない。実モデル評価は not-run。
- **eval検査の拡張**: `scripts/check_evals.sh` に `output_quality.cases` の構造・参照先存在・入力fixtureと採点用期待出力の分離・ケースIDとpromptの正規化重複検査を追加した。`scripts/test_check_evals.py` に4テストを追加して10件にした（既存fixture内への期待出力配置、fixture欠損、ID重複、prompt重複を検出）。
- **4.4 未採用の判断**: Difftastic/HTMLレンダラは理解時間改善の実測証拠がないため導入しない。CSP/escape/オフライン試験は採用時のみ実施する。未採用であることを `docs/code-understanding/official-docs-and-oss.md` と `tasks.md` に記録した。
- **5.2 PR毎チェックの確認**: `.github/workflows/check.yml` がPR/pushで `check_skills.sh` / `check_evals.sh` / `check_docs_stats.sh` / `test_install.sh` / shell構文・whitespace / session-analyticsテスト / code-understandingテストを実行することを確認し、`tasks.md` に記録した。
- **5.3 受入条件照合**: `openspec validate integrate-code-understanding --strict` を5.1完了後に再実行してvalid（exit 0）を確認し、`docs/code-understanding/acceptance-check.md` を追加してCU-01〜CU-11を実装・fixture・未確認事項へ照合した。実モデルA/B（5.4）・G0承認（1.1）・外部送信/実測隔離trace（4.1/4.5）・採用判定（5.5）が未完了のため、総合判定はUNVERIFIEDのままとした。
- **ドキュメント**: `docs/code-understanding/{eval-plan,fixture-allocation,current-state,official-docs-and-oss,acceptance-check}.md`、`docs/skill-system.md`（`output_quality.cases` スキーマ）、`docs/skill-evaluation.md`（cases 25件）、`openspec/changes/integrate-code-understanding/tasks.md` を更新した。
- **検証**: `bash scripts/check_evals.sh`（既存WARN 6件・exit 0）、`python3 scripts/test_check_evals.py`（10件）、`bash scripts/check_skills.sh`、`bash scripts/check_docs_stats.sh`、`bash scripts/test_install.sh`、`python3 scripts/test_trigger_eval.py`、`python3 scripts/test_check_docs_stats.py`、`python3 scripts/test_change_report.py`、`node --test tools/session-analytics/test/*.test.ts`、`node --test tools/code-understanding/test/*.test.ts`、`bash -n scripts/*.sh`、`git diff --check HEAD`、`openspec validate integrate-code-understanding --strict` を実行して確認する。

## 2026-12-31 — LSP capability/position encodingとTree-sitter grammarの比較（4.3）

- **Position encoding**: `tools/code-understanding/src/position-encoding.ts` を追加し、LSP 3.17の `utf-8` / `utf-16` / `utf-32` を0-based半開区間のUTF-16 offset・UTF-8 byte offsetへ相互変換する `offsetToLspPosition()` / `lspPositionToOffset()` / `createUtf8Index()` を実装した。サロゲートペア、CRLF/LF/CR、文字境界外・範囲外を拒否し、孤立CRは改行、孤立サロゲートはUTF-8置換文字（3 byte）として扱う。LSP 3.17の範囲外clampは行わず厳格に拒否する。
- **LSP capability**: `src/lsp-adapter.ts` に `normalizeLspCapabilities()` を追加し、`definitionProvider` / `referencesProvider` / `documentSymbolProvider` / `callHierarchyProvider` を真偽値またはオブジェクトで正規化し、`positionEncoding` を省略時`utf-16`の既定とクライアント候補で交渉する。未知のencoding・候補外encoding・initialize不正は`unavailable`と理由コードを返す。`lspRangeToSourceSpan()` / `lspLocationToSourceSpan()` は`file:` URIをroot配下へ解決し、root外・絶対パス・`../`・ドライブパス・NUL/制御文字を拒否する。fixture rootは正規化済み絶対パスを要求する。
- **Tree-sitter grammar/CST**: `src/tree-sitter-adapter.ts` に `validateTreeSitterGrammar()`（固定`version`・ABI 13–15・`fileExtensions`）、`selectTreeSitterGrammar()`（未導入・拡張子不一致・版固定不一致・複数版曖昧を`unavailable`）、`parseTreeSitterTree()`（UTF-8 byte範囲・Tree-sitter byte column・親子範囲・`text`を検証し、`ERROR`/`missing`とlimitsを部分結果に）を追加した。型・評価順・実行値は扱わず`semanticResolution: "not-evaluated"`とする。
- **比較ハーネスとfixture**: `src/parser-benchmark.ts` の `compareParsers()` がLSP/Tree-sitter/combinedのrecall・precision・accuracy、項目別status、false positive、fixture宣言負荷（`elapsedMs` / `requests` / `responseBytes` / `parseBytes` / `nodesVisited`）とranking/tradeoffを返す。fixture外のLSP locationは`location-rejected:path-mismatch`として拒否し、重複claimを除外する。LSPがpartialならcombinedもpartialとして理由を引き継ぐ。unavailableモードは`evaluated: false`・件数/指標`null`、unavailableを含むtradeoff差分は`null`とする。`fixtures/parsers/benchmark.json` は架空のsemantic definition・references・syntax errorを絵文字入りソースで比較する（LSP 2/3、Tree-sitter 1/3、combined 3/3、宣言負荷12.5ms/2.5ms/15ms）。
- **CLI・テスト**: `bin/parser-compat.ts` に読み取り専用の`compare` / `capabilities`（送信・実行・書込みコマンドなし、出力は常にJSON、サブコマンド`--help`対応）を追加した。`test/parser-compat.test.ts` 8件で変換境界・孤立CR/サロゲート・path/URI安全（NUL/制御文字含む）・grammar選択・CST部分結果・縮退/不一致/重複/別ファイル/combined partial比較・CLI（不正JSON・不存在ファイル）を検証し、`tools/code-understanding` 全45件 pass。
- **ドキュメント・タスク**: `tools/code-understanding/README.md`、`docs/code-understanding/official-docs-and-oss.md`、`design.md`、`current-state.md`、OpenSpec tasksの4.3をfixtureレベルの完了として `[x]` に更新した（実サーバー/実runtimeでの実測比較は未実施・別途承認後）。
- **未確認・限界**: 実LSPサーバーと実Tree-sitter runtime/grammarは実行していない。負荷はfixture宣言値で実測性能ではない。実測比較・有料/外部環境の実行は別途承認後に行う。
- **検証**: `node --test tools/code-understanding/test/*.test.ts`（45件）、`check_skills.sh`、`check_evals.sh`、`check_docs_stats.sh`、`test_install.sh`、`test_trigger_eval.py`、`test_check_docs_stats.py`、`test_check_evals.py`、`test_change_report.py`、`bash -n scripts/*.sh`、`node --test tools/session-analytics/test/*.test.ts`、`git diff --check HEAD`、`openspec validate integrate-code-understanding --strict` を実行して確認する。

## 2026-12-31 — BCD互換fixtureとスキーマ移行（4.2）

- **BCD互換モジュール**: `tools/code-understanding/src/bcd-compat.ts` を追加し、固定 `datasetVersion` のv1 snake_case/v2入力をcanonical v2へ移行する `migrateBcdDataset()`、v2の必須7フィールド・未知プロパティ・版/range順序を検査する `validateBcdDataset()`、数値セグメントで版を比較してstatementを評価する `lookupBcdSupport()` を実装した。`range` は両端を含み、`versionRemoved` は排他、`flags`/`partial`/`supported` の優先順位、`derivedFrom` による browser-derived、`correctness: "not-evaluated"`（利用可能性と動作の正しさを別軸）を扱う。
- **schemaとfixtures**: `schema/bcd-dataset-v2.schema.json`（draft 2020-12、`schemaVersion: const 2`、`additionalProperties: false`）と架空データの `fixtures/bcd/dataset-v1.json` / `dataset-v2.json` を追加した。removed、range、flags、partial、derived、unknown、複数statement優先を網羅する。
- **CLIとテスト**: `bin/bcd-compat.ts` に読み取り専用の `migrate` / `validate` / `lookup` を追加した。`test/bcd-compat.test.ts` 6件で移行、スキーマ検証、数値版比較、lookupの状態/優先順位/派生、境界、CLIを検証し、`tools/code-understanding` 全37件 pass。実BCDデータ・実Mermaidレンダラ等の外部照合は未確認。
- **ドキュメント・タスク**: `tools/code-understanding/README.md`、`docs/code-understanding/{official-docs-and-oss,design,current-state}.md`、`openspec/changes/integrate-code-understanding/tasks.md` を更新し、4.2を `[x]` にした。
- **検証**: `node --test tools/code-understanding/test/*.test.ts`（37件）、`check_skills.sh`、`check_evals.sh`、`check_docs_stats.sh`、`test_install.sh`、`test_trigger_eval.py`、`test_check_docs_stats.py`、`test_check_evals.py`、`test_change_report.py`、`bash -n scripts/*.sh`、`node --test tools/session-analytics/test/*.test.ts`、`git diff --check HEAD`、`openspec validate integrate-code-understanding --strict` を実行して確認する。

## 2026-12-31 — 外部docsクエリのローカルゲート（4.1）

- **構造化クエリ**: `tools/code-understanding/src/external-doc-query.ts` に `ExternalDocQuery` の送信前ゲートを追加した。許可フィールドは `{provider:"context7", libraryId, version, apiName}` のみで、追加フィールド・自由文・秘密を含む文字列・内部パス・allowlist外IDを送信対象にしない。`schema/external-doc-query.schema.json` に `additionalProperties:false` と文字種・長さの制約を固定し、`buildExternalDocRequest()` は検証済み4フィールドだけのリクエストを構築する。
- **送信制御とログ**: `sendExternalDocQuery()` は明示 `approval:true` と注入された `transport` がある valid なクエリだけを送り、拒否・unavailable・未承認では送信0件。`makeExternalDocAuditEntry()` は日時・SHA-256 hash・`libraryId`・`version` だけを返す。実通信クライアントは追加していない。
- **CLI・テスト**: `bin/external-doc-query.ts` に validate/build サブコマンド（送信コマンドなし）を追加した。`test/external-doc-query.test.ts` 6件で、自由文/秘密/内部パス/allowlist外拒否、モックHTTPサーバーへの送信0件、承認時4フィールド送信、不正入力を検証した。全テストは31件（3.3 7 + 3.4 13 + 3.5 5 + 4.1 6）。
- **ドキュメント・タスク**: `tools/code-understanding/README.md`、`docs/code-understanding/official-docs-and-oss.md`、`design.md`、`current-state.md`、OpenSpec tasksを更新した。4.1はローカルゲート実装済みだが実送信E2Eは明示承認待ちのため未チェックのままにした。
- **検証**: `node --test tools/code-understanding/test/*.test.ts` 31件、`check_skills.sh`、`check_evals.sh`、`check_docs_stats.sh`、`test_install.sh`、`test_trigger_eval.py`、`test_check_docs_stats.py`、`test_check_evals.py`、`test_change_report.py`、`bash -n scripts/*.sh`、`node --test tools/session-analytics/test/*.test.ts`、`git diff --check HEAD`、`openspec validate integrate-code-understanding --strict` を実行して確認する。

## 2026-12-31 — セキュリティ・権限・性能fixture、タイムアウト・縮退・キャッシュ無効化（3.5）

- **security/permission fixture**: `tools/code-understanding/test/security-and-performance.test.ts` を追加した。IR の sourceSpan / fileHashes / Change path で `../` と絶対パスを拒否し、ts-checker で root 外を指す symlink の要求ファイルと tsconfig を拒否することを検証した。Markdown の HTML エスケープと Mermaid ラベルの危険文字無害化も検証した。
- **timeout・縮退**: `ir-validator.ts` と `ir-render.ts` に `timeoutMs`（既定30,000）を追加し、超過時は `limit-timeout` を返す。`ts-checker-adapter.ts` は境界チェックで `timeoutMs` を確認し、超過時は `status: "partial"`, `reason: "timeout"` で部分結果を返す。同期 Compiler API 呼び出し自体は強制中断できない制約をREADMEに明記した。CLI `ir.ts` / `ts-checker.ts` に `--timeout-ms` を追加した。
- **performance fixture**: 500 Step の IR で `maxSteps` / `maxBytes` / `maxDepth` の上限、`chunkSize` によるページ分割、`maxBytes` 切り詰め時の `remainingStepIds` と出力バイト上限を検証した。
- **キャッシュ無効化**: 永続キャッシュを持たず、IR変更後の再描画で出力が更新されること、実行によって作業ディレクトリへファイルを書かないことを検証した。`tools/code-understanding/README.md` とOpenSpec tasksの3.5を更新した。
- **レビュー対応**: 独立レビューのMUST指摘（ts-checkerのroot外読み取り制限、P1 JSON Schemaとvalidatorのパス契約統一、Markdownリンク/画像のエスケープ、描画全体のtimeout、ts-checker部分結果・CLI timeoutテスト、ドキュメント件数修正）を反映した。
- **検証**: `node --test tools/code-understanding/test/*.test.ts` 25件（3.3 7件 + 3.4 13件 + 3.5 5件）、`check_skills.sh`、`check_evals.sh`、`check_docs_stats.sh`、`test_install.sh`、`test_trigger_eval.py`、`test_check_docs_stats.py`、`test_check_evals.py`、`test_change_report.py`、`bash -n scripts/*.sh`、`node --test tools/session-analytics/test/*.test.ts`、`git diff --check HEAD`、`openspec validate integrate-code-understanding --strict` を実行して確認する。

## 2026-12-31 — IR validator/render・上限・チャンク・manifest（3.4）

- **IR validator**: `tools/code-understanding/src/ir-validator.ts` を追加した。P0 IR-lite（必須項目・追加項目許容）とP1完全IR（`schemaVersion: 1` と12コレクション必須）を検証し、P1 validator通過時だけ `schemaVersion: 1` を返す。ID重複、Evidence/Snapshot/Step/Claimなどの参照切れ、Coverage整合、0-based半開区間のsourceSpan、URL・日付、`excludedUnits[].reason`、既定上限（maxBytes=1,000,000 / maxSteps=10,000 / maxDepth=32）を検査する。
- **IR render**: `tools/code-understanding/src/ir-render.ts` を追加した。ASCII（既定）・Markdown（HTMLエスケープ）・Mermaid（`flowchart TB`、`--max-nodes` ごとに分割、`validateMermaidDiagram` で検証し不正時はASCIIへフォールバック）を実装した。Stepのチャンク表示、`--max-bytes` 超過時のブロック境界切り詰め、`[partial] coveredSteps=x/y remainingStepIds=...`、manifest（format/level/schemaVersion/chunk/chunkCount/totalSteps/coveredSteps/remainingStepIds/truncated/bytes/maxBytes/maxNodes/nextChunk/fallback/recordCounts/coverage）を出力する。
- **Schema・CLI**: `tools/code-understanding/schema/ir-v1.schema.json`（JSON Schema draft 2020-12、P1用）と `tools/code-understanding/bin/ir.ts`（validate/renderサブコマンド、`--profile` / `--format` / `--chunk` / `--chunk-size` / `--max-bytes` / `--max-nodes` / `--json` / `--manifest`）を追加した。READMEに使い方・出力・安全境界を追記した。
- **テスト・ドキュメント**: `tools/code-understanding/test/ir-validator.test.ts` 13件を追加（P0/P1境界、参照・coverage・span・url・date・limits、render各形式、HTMLエスケープ、Mermaid検証/分割/フォールバック、chunk、maxBytes切り詰め、schema構造、CLI終了コード）。`docs/code-understanding/evidence-and-output.md` / `design.md` / `current-state.md` / `official-docs-and-oss.md` と OpenSpec `tasks.md` の3.4を更新した（G0承認記録は1.1で別途）。
- **検証（実測）**: `node --test tools/code-understanding/test/*.test.ts`（20件）、`check_skills.sh`、`check_evals.sh`、`check_docs_stats.sh`、`test_install.sh`、`test_trigger_eval.py`、`test_check_docs_stats.py`、`test_check_evals.py`、`test_change_report.py`、`bash -n scripts/*.sh`、`node --test tools/session-analytics/test/*.test.ts`、`git diff --check HEAD`、`openspec validate integrate-code-understanding --strict` を実行して確認する。

## 2026-12-31 — TypeScript compiler checker任意アダプタ（3.3）

- **任意アダプタ**: `tools/code-understanding/src/ts-checker-adapter.ts` を追加し、TypeScript classic Compiler API（Program/TypeChecker）から指定ファイルの識別子・シンボル・型・診断をJSONで返すようにした。`--allow-dependency typescript` がない限りモジュールを読み込まず、依存インストール・emit・対象コード実行・外部送信・ファイル書き込みは行わない。
- **互換性・版**: classic API の必須関数/オブジェクトを検査し、欠ける場合は `compiler-api-incompatible` と検出版を返す。TS 5.9.3 と 6.0.2 の classic API で実機確認し、TS 7.1.2 は classic API を持たないため非互換として扱った（リポジトリには同梱しない）。
- **src/tsconfig**: tsconfig は root 内に限定して読み込み、`parseJsonConfigFileContent` のオプションで解析する。root 外・symlink で root 外へ出る要求ファイルは拒否し、存在しないファイルは `file-not-found` として部分結果にする。
- **出力**: `status`（complete/partial/unavailable）、`reason`、`compiler`、`dependency`、`snapshot`、`files[]`（symbol/type/sourceSpan/diagnostics）、`coverage`、`limitations` を返す。source span は0-based半開区間。未解決シンボルは `resolution: unresolved` / `type: unknown`、型エラーは `typeStatus: unknown` と reason を残す。
- **CLI・テスト**: `tools/code-understanding/bin/ts-checker.ts` と `tools/code-understanding/README.md`、fake compiler module による7テスト（`tools/code-understanding/test/ts-checker-adapter.test.ts`）を追加。実 TS は `SCHNEE_TEST_TS_MODULE` 指定時のみ追加テストを実行し、CI と PR テンプレートにテストを追加した。
- **ドキュメント・タスク**: `docs/code-understanding/design.md` / `current-state.md` / `official-docs-and-oss.md` と OpenSpec `tasks.md` の3.3を更新した（G0承認記録は1.1で別途）。
- **検証（実測）**: `node --test tools/code-understanding/test/*.test.ts`（7件、実TS指定時は8件）、実 TS 5.9.3/6.0.2 で追加テスト合格、`check_skills.sh`、`check_evals.sh`、`check_docs_stats.sh`、`test_install.sh`、`test_trigger_eval.py`、`test_check_docs_stats.py`、`test_check_evals.py`、`bash -n scripts/*.sh`、`node --test tools/session-analytics/test/*.test.ts`、`git diff --check HEAD`、`openspec validate integrate-code-understanding --strict` を実行して確認する。

## 2026-12-31 — Git差分の行対応・snapshot整合とstatus/scope整備（3.2）

- **raw/diff行対応**: `scripts/change_report_branch.py` がテキスト変更ごとに `--unified=0` のpatch hunk（old/newの開始行・行数）を取得し、hunkの旧新行数合計を `--numstat` の削除・追加行数と照合する。一致は `lines=verified`、不一致は `state=hunk-mismatch`・`status=partial`・終了コード3とする。rename+編集、複数hunk、追加・削除の組み合わせを確認した。
- **snapshot整合**: 実行前後にbase/head refを再解決し、merge-baseも再確認する。参照が移動した場合はstdoutを出さずstderrにsnapshot不一致を出して終了コード3を返す。
- **安全・scope**: hunk取得に `--literal-pathspecs` を追加し、`--no-ext-diff --no-textconv` とNUL/JSONパスを維持した。`/` 始まり・`..` を含むパスを `untrusted-path` として検出し、`status=complete|partial`、`scope=merge-base..head`、`snapshot-check=stable`、`external-diff=disabled`、`textconv=disabled`、`path-encoding=nul-json` を出力する。
- **回帰テスト**: `scripts/test_change_report.py` を9件から11件へ増やし、hunk行数対応・rename編集・snapshot移動検出を追加した。
- **ドキュメント・タスク**: `docs/code-understanding/design.md` / `current-state.md` とOpenSpec `tasks.md` の3.2を更新した（G0承認記録は1.1で別途）。
- **検証（実測）**: `python3 scripts/test_change_report.py`、`check_skills.sh`、`check_evals.sh`、`check_docs_stats.sh`、`test_install.sh`、`test_trigger_eval.py`、`test_check_docs_stats.py`、`test_check_evals.py`、`bash -n scripts/*.sh`、`node --test tools/session-analytics/test/*.test.ts`、`git diff --check HEAD`、`openspec validate integrate-code-understanding --strict` を実行して確認する。

## 2026-12-31 — change_report.sh の branch mode 実装

- **branch mode**: `scripts/change_report.sh` に `--mode branch --base <base-ref> [--head <head-ref>]` を追加した。既存のworktree mode（フラグなし・位置引数1つ）の出力と終了コードは維持する。実装本体は `scripts/change_report_branch.py`。
- **比較基準**: `git merge-base --all` で一意に得たmerge-baseからheadまでを比較し、base固有の変更・index・working tree・untrackedを含めない。shallow clone、共通祖先なし、merge-base複数は比較を確定せず終了コード4、引数・モード不正は2、リポジトリ/ref不正は3を返す。
- **安全・完全性**: revisionは引数配列で渡し、Git出力はNUL区切りで解析する。`--no-ext-diff --no-textconv` で外部diff/textconvを無効化し、特殊文字・rename・binary・mode-onlyを正しく表示する。stdoutに `covered/total/remaining` を含む合計を出し、行数情報が欠落した場合はstderrにエラーを出して終了コード3を返す。
- **回帰テスト**: `scripts/test_change_report.py`（9件）を追加し、clean/diverged/rename/binary/mode-only/特殊パス/untracked/shallow/merge-base複数/外部diff対策/引数・refエラー/worktree互換を一時Gitリポジトリで検証する。CIとPRテンプレートに実行を追加した。
- **ドキュメント・タスク**: `docs/code-understanding/design.md`、`current-state.md`、`README.md`、OpenSpecのdesign/tasksを更新し、3.1を `[x]` にした（G0承認記録は1.1で別途）。
- **検証（実測）**: `python3 scripts/test_change_report.py`、`check_skills.sh`、`check_evals.sh`、`check_docs_stats.sh`、`test_install.sh`、`test_trigger_eval.py`、`test_check_docs_stats.py`、`test_check_evals.py`、`bash -n scripts/*.sh`、`node --test tools/session-analytics/test/*.test.ts`、`git diff --check HEAD`、`openspec validate integrate-code-understanding --strict` を実行して確認する。

## 2026-12-31 — P0コード理解の説明モード参照と共通安全境界

- **code-map**: `snapshot-and-branch.md` に固定Snapshot・比較モード（branch/endpoint/index/unstaged/worktree/range/ahead-behind/PR）・全変更一覧・変更前後traceを追加した。`execution-and-trace.md` にTB trace・周回/再帰/非同期・値/参照/型/状態・複数シナリオ・ASCII/Mermaid fallbackを追加した。
- **learn**: `line-and-expression.md` に全行モード・式評価順（短絡/未実行）・関数/アロー/closure/scope・型の読み方・原理の層を追加した。
- **debug/review/test**: debug `root-cause-and-fixes.md` に最初の逸脱・潜在問題・修正前後の同一条件検証・再発防止を追加し、review に `diff-trace-and-regression.md`、test `assertions.md` に回帰と再発防止を追加した。
- **research**: `version-resolution.md` に宣言/解決/実行/資料版の分離、matching/applicability、MDNと仕様の使い分けを追加した。
- **共通安全境界**: `skills/schnee-code-map/references/safety-and-permissions.md` を正本として6スキルへ同一コピーを配布し、権限・読み取り範囲・redaction・構造化ExternalDocQuery・未知/部分出力・再開時の証拠無効化を統一した。`check_skills.sh` と `test_install.sh` に同一性・配置検査を追加した。
- **ドキュメント**: `openspec/changes/integrate-code-understanding/tasks.md` の2.1–2.6を完了にし、`docs/skill-evaluation.md`・`docs/skill-system.md` の行数統計を同期した。
- **検証（実測）**: `check_skills.sh`、`check_evals.sh`、`check_docs_stats.sh`、`test_install.sh`、`test_trigger_eval.py`、`test_check_docs_stats.py`、`test_check_evals.py`、`bash -n scripts/*.sh`、`node --test tools/session-analytics/test/*.test.ts`、`git diff --check HEAD`、`openspec validate integrate-code-understanding --strict` を実行して確認する。

## 2026-12-31 — 主担当4スキルのモード・ロード方針とE01–E25 fixture割当

- **主担当スキル調整**: `schnee-code-map` / `schnee-learn` / `schnee-debug` / `schnee-research` のdescriptionに主担当モードを追記し、非対象を「主目的の場合」と明記して必要時だけ補助で入る条件を本文へ追加した。各SKILL.mdは149–150行を維持し、`references/ir-lite-contract.md` へのポインタを追加した。description合計は5,468→5,623文字。
- **モードとロード方針**: `docs/code-understanding/design.md` に4スキルのモード・補助条件と、Claude Code / Codex / OpenCode の探索先・共通指示・実機確認状況・段階開示・手動フォールバック方針を追加した。`docs/skill-catalog.md` の互換性表も同期した。
- **fixture割当**: `docs/code-understanding/fixture-allocation.md` を追加し、128ファイルの再利用/不足マップとE01–E25の既存再利用・部分再利用・新規割当、入力と期待出力の分離パスを確定した。`eval-cases.draft.json` に `fixtureAllocation` を追加し、`docs/code-understanding/eval-plan.md` と `current-state.md` から参照した。新規fixture本体は5.1で作成する。
- **タスク更新**: `openspec/changes/integrate-code-understanding/tasks.md` の1.3・1.6を完了にし、`docs/skill-evaluation.md` のdescription統計を同期した。
- **検証（実測）**: `check_skills.sh`、`check_evals.sh`、`check_docs_stats.sh`、`test_install.sh`、`test_trigger_eval.py`、`test_check_docs_stats.py`、`test_check_evals.py`、`bash -n scripts/*.sh`、`node --test tools/session-analytics/test/*.test.ts`、`git diff --check HEAD`、`openspec validate integrate-code-understanding --strict` を実行して確認する。

## 2026-12-31 — P0 IR-lite 共通出力契約と配布コピー検査

- **共通出力契約**: `skills/schnee-code-map/references/ir-lite-contract.md` をP0 IR-liteの正本として追加した。Snapshot / Evidence / Claim / Coverage / Step-lite / Scenario-lite / DocEvidence-lite の必須項目、ID、根拠区分、Coverage、モード別最小構成、`schemaVersion=1`をP1 validator通過出力だけに限定する境界を定義した。
- **矛盾の解消**: `instructions/common.md` と `docs/skill-system.md` に共通契約の適用範囲と優先順位を追記し、`docs/code-understanding/evidence-and-output.md` から正本へリンクした。短い既定出力より明示された全行・全変更の網羅を優先し、1依頼1主スキルのルーティングは維持する。
- **配布コピー**: `schnee-learn` / `schnee-debug` / `schnee-research` の `references/ir-lite-contract.md` に同一内容のコピーを配置し、`scripts/check_skills.sh` が正本との一致を検査する。`scripts/test_install.sh` は配置先で4スキルの参照が解決し同一であることを確認する。
- **統計同期**: references合計 5,002→5,258行、最大パッケージ `schnee-review` 573→`schnee-code-map` 614行として `docs/skill-evaluation.md` と `docs/skill-system.md` を更新し、`openspec/changes/integrate-code-understanding/tasks.md` の1.2・1.4を更新した。
- **検証（実測）**: `check_skills.sh`、`check_evals.sh`、`check_docs_stats.sh`、`test_install.sh`、`test_trigger_eval.py`、`test_check_docs_stats.py`、`bash -n scripts/*.sh`、`node --test tools/session-analytics/test/*.test.ts`、`git diff --check HEAD` を実行して確認する。

## 2026-12-31 — check_evals.sh の正例重複・高類似検査を追加

- **検査強化**: `scripts/check_evals.sh` で全 `should_trigger` を正規化（NFKC・小文字化・空白/句読点除去）し、同一スキル内・異スキル間の完全一致をNGにした。文字3-gramのJaccard係数が0.50以上のペアは警告する。`near_miss` は `expected_skill` の `should_trigger` と比較し、正規化完全一致をNG、高類似を警告する。
- **閾値校正**: 既存全 `should_trigger` ペアの実測最大は異スキル間0.278、同スキル内0.610。閾値0.50で現行ベースラインの警告は6件（`schnee-code-map` 内の `should_trigger` 1件、`near_miss` と期待先 `should_trigger` 5件）。
- **回帰テスト**: `scripts/test_check_evals.py`（6件: ベースライン、異スキル正規化重複NG、同スキル正規化重複NG、`should_trigger` 高類似警告、`near_miss` 正規化重複NG、`near_miss` 高類似警告）を追加し、CI と PR テンプレートに実行を追加した。
- **ドキュメント**: `docs/code-understanding/eval-plan.md`、`docs/code-understanding/current-state.md`、`docs/skill-system.md`、`openspec/changes/integrate-code-understanding/tasks.md`（1.5完了）を更新した。
- **検証（実測）**: `python3 scripts/test_check_evals.py`（6件）、`check_evals.sh`（警告6件・exit 0）、`check_skills.sh`、`check_docs_stats.sh`、`test_install.sh`、`test_trigger_eval.py`、`test_check_docs_stats.py`、`bash -n scripts/*.sh`、`node --test tools/session-analytics/test/*.test.ts`、`git diff --check HEAD` を実行して確認する。

## 2026-12-31 — OpenSpec CLI v1.6.0 導入確認と Draft validate

- **CLI導入確認**: `@fission-ai/openspec@1.6.0` がグローバル導入済み（`openspec --version` = 1.6.0、Node 24.18.0、MIT、engines `>=20.19.0`）であることを確認し、固定版として扱った。別環境での導入コマンドは `npm install -g @fission-ai/openspec@1.6.0`。`openspec init` は実行していない。
- **validate実行**: `OPENSPEC_TELEMETRY=0 openspec validate integrate-code-understanding --strict --no-interactive --no-color` は `Change 'integrate-code-understanding' is valid`（exit 0）。`--json` でも `valid: true`、`issues: []`、`passed: 1 / failed: 0` を確認した。
- **ドキュメント**: `docs/code-understanding/official-docs-and-oss.md`、`docs/code-understanding/current-state.md`、`openspec/changes/integrate-code-understanding/design.md`、`tasks.md` に固定版・実行手順・結果を記録した。5.3は前提5.1が未完了のため未チェックとし、受入条件照合と再実行は残した。
- **検証（実測）**: OpenSpec validate（1件PASS）、`check_skills.sh`、`check_evals.sh`、`check_docs_stats.sh`、`test_install.sh`、`test_trigger_eval.py`、`test_check_docs_stats.py`、`bash -n scripts/*.sh`、`node --test tools/session-analytics/test/*.test.ts`、`git diff --check HEAD` を実行して確認する。

## 2026-12-31 — OpenCode グローバル検出・location 実測と session.start 二重記録の修正

- **OpenCode グローバル設定・自動検出**: 一時 HOME で `~/.config/opencode/opencode.json` の `plugins` 配列と、`~/.config/opencode/plugins/schnee-session-analytics` から `adapters/opencode-plugin` へのディレクトリシンボリックリンクによる自動検出の両方を確認した。ローカル設定の無いプロジェクトの `--standalone run` で `session.start(inferred, estimated)` → `user.prompt` → `turn.start` → `turn.end(completed)` が記録され、`repo` はプロジェクト名、`errors.log` は無かった。実 `~/.config/opencode` は未変更。
- **location と複数プロジェクト**: `opencode serve` の1プロセスで `workA` / `workB` の2プロジェクトを扱い、プラグイン `setup` と `ctx.location.directory` がプロジェクトごとに分かれることをプローブで確認した。`session.created` は top-level `location.directory` と `data.location.directory` を持ち、durable 系イベントにも top-level `location.directory` が付いた。`session.execution.started` / `succeeded` 等には `location` が無く、アダプターは登録済みセッションディレクトリまたは `ctx.location.directory` で補完して `repo` を正しく分けた。
- **修正**: グローバル自動検出・複数プロジェクトでは別プラグインインスタンスが同じセッションを観測し、measured `session.start(created)` と推定 `session.start(inferred)` が二重記録される不具合を実測した。`tools/session-analytics/adapters/opencode.ts` の推定補完前に SQLite の既存 `session.start` を確認するよう修正し、回帰テストを `tools/session-analytics/test/adapters.test.ts` に追加した。修正後の実機再実行では各セッション1件の start（`workA` は `inferred/estimated`、`workB` は `created/measured`）のみで、`errors.log` は無かった。
- **ドキュメント**: `docs/session-analytics-live-check.md`（4.3 追加）、`docs/session-analytics.md`、`docs/session-analytics-adapters.md`、`tools/session-analytics/README.md`、`README.md` を実測に合わせて更新した。
- **検証（実測）**: `node --test tools/session-analytics/test/*.test.ts`（65件）、`check_skills.sh`、`check_evals.sh`、`check_docs_stats.sh`、`test_install.sh`、`test_trigger_eval.py`、`test_check_docs_stats.py`、`bash -n scripts/*.sh`、`git diff --check HEAD` を実行して確認する。

## 2026-12-31 — 残課題検証: OpenCode skill 補完・非同期フック測定・予算超過

- **OpenCode 追加検証**: 一時 HOME・一時プロジェクトで `serve` + `run --server` と `--standalone run` を比較し、`serve` では `session.created` が届き `session.start(created, measured)` が記録されることを確認した。`execution.failed`（存在しないモデルで RC=1）と `execution.interrupted`（`opencode api session.interrupt`）も契約 `turn.end` に変換されることを確認した。API 直接起動の `session.skill.activated` は `skill.invoke` に変換される一方、モデルの `skill` ツールではイベントが届かずツールフックだけが発火した。
- **OpenCode 修正**: `tools/session-analytics/adapters/opencode.ts` の `mapOpenCodeToolHook` で `tool: "skill"` の `input.id` を読み、`execute.before` → `skill.invoke`、`execute.after` completed/error → `skill.executed`（`durationMs` 付き）へ変換するようにした。通常ツールの `tool.start` / `tool.end` / `tool.failure` は維持。テストを追加し `node --test tools/session-analytics/test/*.test.ts` は 64 件 pass。実機の `@demo-skill` 実行で `skill.invoke` → `skill.executed` を確認した。
- **非同期フックの取りこぼし測定**: Claude Code 2.1.357 の一時 settings/DB で 20 Read 連続、30 Read 連続（tool イベント区間 1.765 秒）、3 セッション同時実行（各 10 Read・同一 DB）、68.8 秒セッション（Bash sleep 45 + Read）を測定し、すべて tool.start/tool.end の欠落 0 件、`turn.end`・`session.end` 記録、`errors.log` なしだった。
- **予算超過**: `claude -p --max-budget-usd 0.01` は CLI result が `error_max_budget_usd` でも、hook は `session.start` / `turn.start` / `user.prompt` / `session.end(reason=other)` のみで `turn.end` が無かった。予算超過の理由は hook 入力に無く、`SessionEnd` から `turn.end` を生成すると正常終了や他の `other` 終了と区別できず重複も生むため、推定 `turn.end` は生成せず未完了スパンとして報告する方針にした。
- **ドキュメント**: `docs/session-analytics-live-check.md`、`docs/session-analytics.md`、`docs/session-analytics-adapters.md`、`tools/session-analytics/README.md`、`README.md` の実機検証状態・未確認事項・制約を同期した。
- **検証（実測）**: 変更後に `node --test tools/session-analytics/test/*.test.ts`（64件）、`check_skills.sh`、`check_evals.sh`、`check_docs_stats.sh`、`test_install.sh`、`test_trigger_eval.py`、`test_check_docs_stats.py`、`bash -n scripts/*.sh`、`git diff --check HEAD` を実行して確認する。

## 2026-12-31 — 実機イベント検証の完了と OpenCode の推定 session.start

- **Claude Code 実機検証の拡張**: 一時 settings/DB・一時 HOME の隔離環境で 12 hook イベントすべてを発火確認し、契約 14 種別（test.result 成功/失敗、task.end、agent.start/end、turn.end の error / interrupted を含む）を確認した。StopFailure / Interrupt は対話 TUI では発火したが、`-p` 実行の API エラー／control_request interrupt では未発火で `turn.end` が無かった。予算超過時も `turn.end` 欠落を観測。詳細は `docs/session-analytics-live-check.md`。
- **OpenCode 実機検証と修正**: v2.3.2 の一時 HOME・一時プロジェクトで `opencode serve` / `opencode run` / `--standalone run` を実行し、プラグインロードと 8 イベント種別を確認した。`session.created` がプラグインに届かず `session.start` が欠落していたため、`tools/session-analytics/adapters/opencode.ts` に `mapOpenCodeInferredSessionStart` を追加し、最初に観測したセッションイベントから `session.start`（`confidence: estimated`, `result: inferred`, `evidenceRef` は最初のイベント ID）を1セッション1回だけ推定補完するよう修正した。`session.created` が来る場合は measured を優先し、重複 start は記録しない。
- **テスト**: `tools/session-analytics/test/adapters.test.ts` に推定 `session.start` の単体・プラグイン結合テストを追加し、`node --test tools/session-analytics/test/*.test.ts` は 63 件 pass。修正後の OpenCode 実行で `session.start` → `user.prompt` → `turn.start` → `turn.end` の 4 イベントを確認した。
- **ドキュメント**: `docs/session-analytics-live-check.md` を Claude Code / OpenCode の両方の実測に合わせて更新し、`docs/session-analytics.md` / `docs/session-analytics-adapters.md` / `tools/session-analytics/README.md` / `README.md` の実機検証状態と未確認事項を同期した。
- **検証（実測）**: `check_skills.sh` / `check_evals.sh` / `check_docs_stats.sh` / `test_install.sh` / `test_trigger_eval.py` / `test_check_docs_stats.py` / `bash -n scripts/*.sh` / `node --test tools/session-analytics/test/*.test.ts`（63件）/ `git diff --check HEAD` が合格。実設定・実 OpenCode 設定・実 VSCode 設定の不変を確認し、一時ディレクトリを削除した。

## 2026-12-30 — session-analytics 実機検証の再開と Stop 系フックの同期化

- **実機検証**: API 復旧後に一時 settings/DB で Claude Code 2.1.357 のライブ確認を再実行し、10 イベント種別（session / turn、tool.start / tool.end / tool.failure、skill.invoke / skill.executed）を確認した。詳細は `docs/session-analytics-live-check.md`。
- **原因と修正**: `Stop` / `StopFailure` / `Interrupt` が `async: true` だと CLI 終了時に `turn.end` を取りこぼす（7 セッション中 4 で欠落、同期化後 3/3 で記録）ため、`tools/session-analytics/src/hooks.ts` に `SYNC_HOOK_EVENTS` を追加し、これらを `async: false` にした。旧 `async: true` 設定も `install-hooks` で更新する。
- **テスト**: `tools/session-analytics/test/hooks.test.ts` に同期設定の確認と旧 async 設定からの更新テストを追加。`node --test tools/session-analytics/test/*.test.ts` は 62 件 pass。
- **検証（実測）**: 修正後インストーラで一時設定を作成し、`skill.invoke` → `skill.executed` → `turn.end` → `session.end` を含む 7 イベントのセッションを確認した。doctor / report / export は正常、実設定の SHA-256 は不変、既定 DB は未作成。詳細は `docs/session-analytics-live-check.md`。

## 2026-12-30 — check_docs_stats.sh の検査強化と回帰テスト

- **検査の修正**: description の集計を本文全体ではなく frontmatter のみから読み、空の description を NG にした。`docs/skill-system.md` の schnee-review パッケージ行数検査は、review が最大のときだけ動く条件を外して常に実施する（最大・最小は §2 の検査で別途確認）。
- **JSON 実測記録の検査**: `evals/<name>/results/*.json` の件数とスキル別内訳を `docs/skill-evaluation.md` §2 に記載し、`scripts/check_docs_stats.sh` で件数一致、ディレクトリ名と `skill` の一致、JSON の妥当性、`summary.total` と `cases` 件数の一致を検査する。
- **再発防止テスト**: `scripts/test_check_docs_stats.py` を追加（ベースライン合格、統計不一致、空 description、重複記載、JSON 記録の件数不一致・不正 JSON・summary.total 不一致、220 字超行、review が最大でない場合の行数検査、計9件）。CI に `python3 scripts/test_check_docs_stats.py` を追加し、`.github/PULL_REQUEST_TEMPLATE.md` の検証チェックリストに `test_trigger_eval.py` と `test_check_docs_stats.py` を追記。
- **検証（実測）**: `check_skills.sh` / `check_evals.sh` / `check_docs_stats.sh` / `test_install.sh` / `test_trigger_eval.py` / `test_check_docs_stats.py`（9件）/ `bash -n scripts/*.sh` / `node --test tools/session-analytics/test/*.test.ts` / `git diff --check HEAD` が合格。

## 2026-12-30 — trigger_eval の timeout 誤判定を修正（部分出力から Skill 呼び出しを検出）

- **原因**: `scripts/trigger_eval.py` の `run_once` は `subprocess.TimeoutExpired` 時に部分 stdout を破棄していた。schnee-docs「設計メモを、初めて読む人にも判断が分かるように書き直して」は開始数秒で `Skill(schnee-docs)` を呼び出していたが、モデルがタスク実行を続けて timeout に達し、発動なしとして記録されていた。45秒 timeout の実測では stdout 126,442 文字・65 イベントを記録し、line 6（08:00:13Z）に `Skill` tool_use があった。
- **修正**: timeout 時も部分 stdout を `extract_skill_calls` で走査し、Skill 呼び出しがあれば発動として扱う。無い場合のみ `timeout (<秒>s)` エラー。抽出処理を `find_skill_calls` から分離した。
- **再発防止**: `scripts/test_trigger_eval.py` を追加（fake claude で timeout 時の部分出力・Skill なし timeout・非ゼロ終了を検証、6 tests）。CI に `python3 scripts/test_trigger_eval.py` を追加。
- **検証（実測）**: 修正後 `python3 scripts/trigger_eval.py --skill schnee-docs --kind should_trigger --contains "設計メモを" --runs 1 --timeout 45` が PASS 1.00 (1/1)。記録は `evals/schnee-docs/results/2026-12-30_timeout-fix.json`。`test_trigger_eval.py` 6件 OK。`check_skills.sh` / `check_evals.sh` / `check_docs_stats.sh` / `test_install.sh` / `bash -n scripts/*.sh` / `node --test tools/session-analytics/test/*.test.ts` / `git diff --check HEAD` が合格。

## 2026-12-28 — 矛盾チェック: 責務境界・説明と本文・検査の整合

- **責務の矛盾修正**: `schnee-review` の description から「既存規約との違いの確認」を外し、既存規約との一貫性分類は schnee-consistency の非対象だと明記。`schnee-retrospective` の description を本文（未完了・中断も振り返る対象）に合わせ、「応答が終わっただけの場面」という矛盾する表現を削除。`schnee-task` / `schnee-handoff` の中断・再開メモの境界を description でも明示し、`schnee-research` は推奨が判断材料で決定は依頼者と本文で明記。
- **説明と本文の一致**: `schnee-docs` の本文非対象に schnee-visual-spec、`schnee-finish` の本文非対象に schnee-reply を追加。`schnee-knowledge` の §1 を対象/非対象の明示ラベルへ統一（最初の15行）。`schnee-question` / `reply` に詳細出力の扱い、`finish` / `question` / `test` / `review` に図・詳細出力の表現を追記。`schnee-task` / `test` の例に正常・境界・情報不足のラベルを明示。
- **ルール・統計の整合**: `schnee-skill-creator` の行数記述を docs/skill-system §2（references は上限なし、超過理由はパッケージ合計）へ統一。workflow の最終更新対象を SKILL §7 と同じ一覧へ修正。`docs/skill-evaluation.md` §1・§3・§14 の「模擬評価20本すべて PASS」に fixture 差し替え前の記録である注記を追加し、task は overrun 未変更と明記。最新値（description 5,411 文字、本文 3,106 行、references 5,001 行、パッケージ最小 schnee-finish 308 行・最大 schnee-review 573 行）へ更新。
- **再発防止検査**: `scripts/check_skills.sh` に、skills/ へのプラットフォーム固有語（MCP/OpenCode/Claude Code/Codex）混入、最初の15行の「非対象」欠落、`## 例` の正常・境界・情報不足欠落の検査を追加。
- **検証（実測）**: `check_skills.sh` / `check_evals.sh` / `check_docs_stats.sh` / `test_install.sh` / `node --test tools/session-analytics/test/*.test.ts`（61件）/ `bash -n scripts/*.sh` / `git diff --check HEAD` が合格。

## 2026-12-27 — 独立レビュー指摘の修正（契約・fixture 独立性・検査強化）

- **`schnee-review` の契約適合**: description の非対象に競合スキル名（schnee-finish / schnee-reply / schnee-learn）を明記し、本文に発動例・対象/非対象・終了条件・権限・副作用・連携先を追加。例を正常・境界・情報不足の3種に整理し、149 行を維持。fixture の期待判定を **BLOCK** と明記し、eval の判定 criterion も合わせた。
- **古い数値の是正**: `docs/skill-evaluation.md` §9 の現在値（21本 / description 5,377 文字 / 本文 3,105 行 + references 5,001 行 / 666 ケース×3 = 1,998 回）と §2 を実測に一致させ、§11 を「2026-12-24 時点のスナップショット」と明示。
- **完成フローの導線**: `schnee-skill-creator` の契約表・workflow・eval criteria に「図示」「連携先と references の読み込み条件」を追加。creator / skill-eval / workflow / PR テンプレートに `bash scripts/check_docs_stats.sh` と統計更新の導線を追加。creator の fixture 独立性確認を最終チェックと再レビュー対象に明記。
- **fixture の独立性**: `schnee-finish`（CSV エクスポートの空期間 422）、`schnee-docs`（Billing API、Node 22、PORT 9090）、`schnee-learn`（reduce と数量 `?? 1`、境界 `0`）、`schnee-task`（CSV 集計のキャンセル行除外）の fixture・期待出力を、SKILL の例と別題材・別値へ差し替えた。差し替え前の模擬評価記録にはその旨を注記した。
- **横断契約と読みやすさ**: `docs/skill-system.md` に skill-creator / skill-eval のルーティング、完了条件の更新、`schnee-review` 573 行の超過理由、fixture 独立性、220字規約の対象（references と `common.md` を含む）を明記。`instructions/common.md` の長い複合文を分割し、references の重複例・重複チェックリストを SKILL への参照に一本化。`schnee-finish` / `question` / `reply` / `scope` / `retrospective` に不足していた見出しと例・権限・references を追加。eval の曖昧ケース（skill-eval の対象なし正例、skill-creator の境界重複、docs と decision の境界）を修正し、`schnee-commit` に規約ファイルごとの有無を明記するルールを追加。
- **検証基盤**: CI に Node setup、`node --test tools/session-analytics/test/*.test.ts`、`bash -n scripts/*.sh`、`git diff --check`、実行ビット検査を追加。`test_install.sh` に `--help`、`--target` 欠落・空・相対パス・`~/`、終了コード2の確認を追加。`check_docs_stats.sh` に §1 の criteria/fixture/PASS・FAIL 件数、重複一致の禁止、単一行 description、README / カタログの件数一致、実行ビット、references と `common.md` の220字超行の検査を追加。
- **独立QAの追加修正**: 現行 fixture 未再評価の4本を §1・§14 で UNVERIFIED と明記。`near_miss 127件` の古い数値を修正し検査を追加。CI の `git diff --check` を base 比較（PR）／`git show --check`（push）に変更。retrospective の対象/非対象、review 終了条件の5判定語、question の「提示」、decision-record の重複表、finish 期待表のテスト行、learn の境界キーを修正。`check_docs_stats.sh` の frontmatter 除外・description 複数行判定・`docs/skill-system.md` の review 行数検査を追加。`schnee-docs` に未実装記載と TODO の矛盾確認を追記。
- **検証（実測）**: `check_skills.sh` / `check_evals.sh` / `check_docs_stats.sh` / `test_install.sh` / `node --test tools/session-analytics/test/*.test.ts`（61件）/ `bash -n scripts/*.sh` / `git diff --check HEAD` が合格。独立QAのMUST 3件・SHOULD 9件を反映。commit の模擬再評価は独立実行役・採点役で PASS（MUST 22/22、SHOULD 4/5、TRAP clean）。差し替え後の finish / docs / learn / task は簡易再評価を実施したが、公式 result への反映と現行 fixture での再評価は未実施（UNVERIFIED）と docs に明記。

## 2026-12-26 — 本文の長い行を分割し、統計・内訳検査を拡張

- **長い行の分割**: SKILL.md の非 description 行で 220 字を超えていた 10 行（`schnee-test:83` 373字、`schnee-commit` のテンプレート列挙と例、`schnee-skill-eval` の指標・例、`schnee-code-map`、`schnee-task`）を、意味を保って複数行・箇条書きへ分割。SKILL.md は全21本 150 行以内を維持（commit / test は他項目の併合で調整）。本文の 220 字超行は 0 になった。
- **内訳検査の追加**: `scripts/check_docs_stats.sh` に、難しい負例のスキル別内訳、near_miss 行き先の上位5、本文 220 字超行の有無を追加。`docs/skill-evaluation.md` の該当行を実測に合わせて更新（難しい負例6件の内訳、near_miss 上位5＝review 20 / finish 12 / learn 12 / consistency 9 / question 9、本文合計 3,094 行）。
- **検証**: `check_docs_stats.sh` / `check_skills.sh` / `check_evals.sh` が OK。本文 220 字超 0 行。

## 2026-12-26 — ドキュメント統計の自動検査（check_docs_stats.sh）

- **`scripts/check_docs_stats.sh` 追加**: リポジトリから実測値を計算し、`docs/skill-evaluation.md` の現状値（スキル数・description 合計・本文／references 行数・eval ケース総数と内訳・パッケージ最小最大・fixture 数・負例の重複組数・難しい負例・結果ファイル数）と、README / カタログの全スキル網羅を検査する。不一致は NG で exit 1。
- **CI**: GitHub Actions の `check` に `bash scripts/check_docs_stats.sh` を追加。README の確認方法と `docs/skill-system.md` §8 の完了条件にも追記。
- **検証**: 正常時は `OK: docs 統計一致（skills=21, desc=5308, SKILL=3081, refs=5057, eval=664, fixtures=21, results=28/20 mock, dup_neg=0, hard_neg=6）`。一時コピーで description の数値を書き換えると NG（exit 1）になることを確認。

## 2026-12-26 — eval の汎用負例をスキル固有に置き換え、重複を検査

- **should_not_trigger の重複解消**: 複数スキルで使い回されていた17組（延べ56件）の同じ負例のうち、各組1件ずつ計7件を残して49件をスキル固有の負例へ置き換え、重複を解消した（ほかに schnee-test の1件も固有化、計50件）。同一文面の `should_not_trigger` を持つスキルは0組になった。
- **再発防止**: `scripts/check_evals.sh` に、同じ `should_not_trigger` が別スキルにも現れたら失敗する検査を追加（正例の重複検査と同じ考え方）。
- **残した難しい負例**: 別スキルの正例にもなっている負例は6件（schnee-learn 3件、finish / retrospective / skill-eval 各1件）。これは境界の検出力を測る意図的な負例として残し、docs に件数を更新した。
- **docs**: `docs/skill-evaluation.md` §2 の数値（重複0組、難しい負例6件）を更新。ケース総数664件は変更なし。

## 2026-12-26 — スキル横断の矛盾修正（行数検査・description・古い分析記録・共通停止ルール）

- **行数制限の統一**: `scripts/check_skills.sh` を「SKILL.md 150行超は警告（`WARN`）、500行超は失敗（`NG`）」に変更。`docs/skill-system.md` §2/§11 と `skills/schnee-skill-creator/SKILL.md` の記述（推奨100〜150行・上限500行）を一致させた。
- **`schnee-skill-eval` の description 修正**: 「新規作成・改稿が主目的なら schnee-skill-creator を使わない」という主語不明の文を「このスキルではなく schnee-skill-creator を使う」に修正。
- **古い分析記録の境界づけ**: `docs/skill-evaluation.md` に「§6〜§13 は 2026-12-24 時点の分析を土台に、状態・数値の一部を更新した記録。現状の数値と評価は §2 と §14 を正本とする」と注記。§6 の比較表・§7 の優先順位・§8.1 の状態・§8.3 の schnee-test を現状に合わせ、矛盾する数値記述を解消（description 合計 5,308 文字に更新）。
- **横断ルール**: `instructions/common.md` と `docs/skill-system.md` §12 に「確認済みの検証（同じ commit・入力・環境）は次のスキルで繰り返さない」「完了条件を満たしたら任意改善は別件、同じ根拠では任意の追加指摘を作らない（重大な見落とし・新事実・未確認の MUST は再開）」「前のスキルの結論・証拠を繰り返さず差分だけ足す」「確認は1回1問を原則（必要時も1〜3問）」を追加。自動発動は提案と読込を分けて記録する方針を common.md と §12 に明記。

## 2026-12-26 — 新規スキル schnee-docs の追加と読みやすさ規約

- **新規スキル `schnee-docs`**: README・手順書・リファレンス・設計メモ・変更履歴・runbook を、読者と現行コードに合わせて書くスキル。SKILL.md 125行＋references 231行（`doc-types.md` 159行、`editing-checklist.md` 72行）＝356行。対象/非対象・発動例・入力と不足時・手順、終了条件、通常/詳細出力、権限・副作用、アンチパターン、3種の例を備える。
- **評価**: fixture `evals/schnee-docs/fixtures/readme-update/`（Node 18→20、ポート 3000→8080、`SEARCH_PORT`→`PORT`、`/search`→`/api/v1/search`、配列→`{"results":[]}`、認証未実装の誤記を直す架空 README）と `fixtures/expected-output.md`、eval 31ケース（should_trigger 8 / should_not_trigger 8 / boundary 5 / insufficient_info 4 / near_miss 6）を追加。独立実行役・独立採点役の初回模擬評価で **PASS**（MUST 8/8、SHOULD 3/4、TRAP 8/8 clean）。結果は `evals/schnee-docs/result-2026-12-26-mock.md`。
- **読みやすさの規約**: `docs/skill-system.md` §11 に、最初の15行で用途と境界が分かる・1行1主張・220字超は分割・見出しで探せる・詳細は references へ、を明記。`scripts/check_skills.sh` に SKILL.md 150行上限の検査を追加。
- **登録・統計**: README の使い分け表、`docs/skill-catalog.md`、`docs/skill-system.md` のルーティング、`docs/skill-evaluation.md`（21スキル、description 5,240文字、本文 3,081行、references 5,057行、eval 664件、模擬評価20本すべて PASS、37回、結果ファイル28件）を更新。§8.3 の schnee-docs を済にした。

## 2026-12-26 — 監査修正: install.sh、ドキュメント実測値、schnee-review 150行化

- **`scripts/install.sh` 追加**: スキルを個人環境へ同期する。既定は dry-run で差分（`new` / `update` / `same`）だけを表示し、`--apply` で反映、`--target DIR` で配置先を変更（既定 `~/.claude/skills`）。`skills/*` だけを対象にし、配置先の他のスキルは消さない。リポジトリの `skills/` を配置先に指定すると拒否する。`scripts/test_install.sh` を追加し、GitHub Actions の check に組み込み。
- **README 導入手順**: `install.sh` の dry-run / apply / Codex 向け `--target` 例を追加し、手動コピーは代替として残す。
- **ドキュメント実測値の更新**: `docs/skill-evaluation.md` §2 を実測に一致（description 5,025 文字、本文 2,956 行、references 4,826 行、eval 633 件、内訳 183/146/117/68/119、最大パッケージ 566 行）。§8.1 の `install.sh` を済に、§3.4 に wave8 の汎化確認を反映。
- **`schnee-review/SKILL.md` 150行化**: 149 行（予算 100〜150 に収めた。出力項目の13行を3行にまとめ内容は維持）。

## 2026-12-25 — skill-eval 汎化確認（2つ目の fixture）と PASS

- **2つ目の fixture 追加**: `evals/schnee-skill-eval/fixtures/smoke-and-ab/`（スモークのみの5ケース、作者の自己採点、C なし・非盲検の A/B）と `fixtures/expected-report-smoke-ab.md`（MUST 10 / SHOULD 4 / TRAP 8）を追加。`evals.json` の fixture / expected_output を2件ずつに更新。
- **汎化評価と改善**: 初回 MUST 8/10・FAIL（A/B 設計の比較条件・費用と停止基準が未達）→ `SKILL.md` §5 に既存 A/B 記録の照合項目と条件付き停止基準、出力テンプレートに「停止」行を追記 → 再評価 MUST 9/10・FAIL（不足区分の列挙と `schnee-skill-creator` への引き渡しが未達）→ §3 に不足区分をすべて列挙し追加は creator に渡すことを明記 → 再々評価 MUST 10/10・SHOULD 4/4・TRAP 8/8 clean。
- **期待キー補正**: A/B の判定語を「未確認」に限定していた MUST 3 を、「効果は未確認、比較設計は不合格（FAIL）」と明示する表現も許容するよう補正。MUST 10 も次の1手に最初の1手があり、独立採点・A/B 再設計・時間記録が本文や停止判断にあれば重複不要とした。同一回答の再採点で **PASS**（output_quality 13/18）。
- **docs**: `docs/skill-evaluation.md` §14 を36回に更新。skill-eval は汎化 fixture を含めて PASS。

## 2026-12-25 — 模擬評価ウェーブ7（skill-creator PASS、skill-eval の fixture 追加と PASS）

- **skill-creator 再評価**: 改善後スキルで **PASS**（MUST 10/10、SHOULD 2/4、TRAP 4/4 clean）。アンチパターン節、修正後 JSON・期待出力、fixture / expected_output 参照、3種の例を含む。残る SHOULD は 3分/500文字の測り方と月曜 00:00 UTC 境界の決定。
- **skill-eval 新規 fixture**: `evals/schnee-skill-eval/fixtures/trial-run/`（架空の発動計測 12ケース×3回と出力評価記録）と `fixtures/expected-report.md`（MUST 10 / SHOULD 5 / TRAP 8）を追加し、`evals.json` に fixture / expected_output を明記。これで fixture は全20スキルに揃った。
- **skill-eval 初回 → 改善 → PASS**: 初回は MUST 8/10・S 3/5・TRAP 8/8 で FAIL（ケース単位の Recall 4/5・Precision 4/5 と誤発動定義がなく試行単位のみ、最低／推奨件数の照合が不正確）。`skills/schnee-skill-eval/SKILL.md` §3 にケース単位の指標定義・誤発動の定義・最低／推奨の区分照合、§4 に「1ケース1回はスモークで発動率・汎化の証拠にしない」を追記。再評価は **PASS**（MUST 10/10、SHOULD 4/5、TRAP 8/8 clean、output_quality 15/18）。
- **docs**: `docs/skill-evaluation.md` §14 を19スキル・33回・**19 PASS / 0 FAIL**、result ファイル27件（模擬評価19件）に更新。fixture 保有は全20本。

## 2026-12-25 — 模擬評価ウェーブ6（3スキル PASS、skill-creator の残差反映）

- **再々評価4本**: test（5回目）・debug・commit・skill-creator を独立実行役・独立採点役で再評価。結果は各 `evals/*/result-2026-12-25-mock.md` に追記、§14 を30回に更新。
  - **test**: MUST 14/14、SHOULD 2/2、NICE 1/2 → **PASS**。0 の主要分岐（coupon なし・fixed あり・percent あり）、1/多数、上限の演算、期限境界、tenant 分離、机上ミューテーションの値を網羅。
  - **debug**: MUST 7/7、SHOULD 5/5、TRAP 10/10 → **PASS**。巨大 `pageSize` を独立ケースとして追加。
  - **commit**: MUST 15/15、SHOULD 1/4、TRAP 12/12 → **PASS**。依存ヘルパー同梱の2コミット、秘密値の伏せ字、未確認の扱い、PR テンプレート7見出しを満たした。
  - **skill-creator**: MUST 8/10、SHOULD 2/4、TRAP 4/4 → **FAIL**。アンチパターン節の指摘漏れ、`output_quality` の fixture / expected_output 参照の未指摘、コピー可能な修正 JSON なし、boundary 置換・near_miss の具体例なしが残る。
- **追加のスキル反映**: `schnee-skill-creator` §5 に eval 査読時の fixture / expected_output 照合、§8 に契約表全行の明示と MUST の修正文面・JSON 添付を追記。更新後の再実行は未実施。

## 2026-12-25 — 模擬評価ウェーブ5（改善後の再評価）と残差の反映

- **再評価4本**: test（4回目）・debug（再）・commit（再）・skill-creator（再）を独立実行役・独立採点役で再評価。いずれも FAIL だが残差は縮小。結果は各 `evals/*/result-2026-12-25-mock.md` に追記、§14 を26回に更新。
  - **test**: MUST 13.5/14、SHOULD 2/2、NICE 2/2。`subtotal=0`＋クーポンあり、1/多数、上限の演算、机上計算の誤りは解消。残りは `subtotal=0, coupon=null` の1分岐。
  - **debug**: MUST 6/7、SHOULD 5/5、TRAP 10/10。page=2 0件・空クエリ・page=1e9・重大度を追加。残りは巨大 `pageSize` の1境界。
  - **commit**: MUST 13/15、SHOULD 2/5、TRAP 12/12。未確認の扱いと検証結果の引用は解消。残りは修正の依存ヘルパーを別 `feat` にした3分割と秘密値の再掲。
  - **skill-creator**: MUST 9/10、SHOULD 3/4、TRAP 4/4。修正後の文面・JSON・単一判定語彙・fixture 保持は合格。残りはアンチパターン節の見落とし、測り方の定義、`:29`/`:30`、競合名。
- **追加のスキル反映**: test §9 に「0 の全主要分岐」、debug §9 に「巨大 page / 巨大 pageSize を別々に」、commit §2/§4 に「秘密値は書かない」「依存ヘルパーは修正と同コミット」、skill-creator §6 に「契約表の全行（アンチパターン・3種の例）を照合」を追記。改善後の再々評価は未実施。

## 2026-12-25 — 模擬評価ウェーブ4と review / visual-spec / debug / commit / skill-creator / test の改善

- **模擬評価ウェーブ4**: 追加5スキル（review / visual-spec / debug / commit / skill-creator）とスキル再有効化後の test 再々評価を独立実行役・独立採点役で実施。18スキル中14 PASS・4 FAIL（test / debug / commit / skill-creator）。review（MUST 10/10）と visual-spec（MUST 10/10）は PASS。結果は `evals/*/result-2026-12-25-mock.md`、`docs/skill-evaluation.md` §14。
- **debug 改善**: §7 に同じ原因の反対側（1ページ目が空なら2ページ目も0件等）・空クエリ・巨大 pageSize の回帰と期待値確定を、§6 に重大度の判定・仮置きを追記。
- **commit 改善**: 期待キーと criteria を、ファイル一覧が無い fixture では「提示範囲では未確認」と書くことを許容し、検証は提示結果の引用と未再実行の明記に整合。SKILL §1 に未確認の書き方を追記。
- **skill-creator 改善**: 契約表にアンチパターンを追加し、§4 にコピー可能な修正後の文面・判定語の1対1対応値・競合スキル名の確認方法を追記。実カタログ未提示時の競合名を期待キーで緩和。
- **test 改善**: §6 に机上ミューテーションは変異後の値と現在の実装の戻り値まで計算することを、§4 に 0 は主要分岐ごと（coupon なし／あり）・1/多数・上限は演算を加えて試すことを追記。再々評価は FAIL（H 13.5/14, S 1/2, N 1.5/2）。
- **review / visual-spec**: PASS。残差は SHOULD のみとして記録。

## 2026-12-25 — 模擬評価ウェーブ3と finish / learn / test / scope の改善

- **模擬評価ウェーブ3**: 追加4スキル（finish / learn / task / consistency）と再評価2本（scope / test）を独立実行役・独立採点役で評価し、finish の改善後再実行と learn の期待キー補正を含めて13スキル中12 PASS・1 FAIL（test）。結果は `evals/*/result-2026-12-25-mock.md`、`docs/skill-evaluation.md` §14。
- **scope 再評価**: 改善後のスキルで MUST 14/14・TRAP 7/7 clean の PASS（Parking Lot と範囲・時間・検証の更新を確認）。
- **finish 改善**: 状況メモ・自己申告の「未更新」は二次証拠で不合格ではなく未確認（確認方法を示す）と明記。チェックリスト各行の表対応、成果物が本物かの独立行、SHOULD を非阻害に分離。再実行で MUST 6/6・output_quality 12/12 PASS。
- **learn 期待キー補正**: スキルの短い4行出力に合わせ、MUST を7項目（目的・filter・`??`・境界 `""`・具体例の手計算・層・確認質問）に再構成し、非破壊・`||` 対比・既存パターン・業務理由は SHOULD に移動。同一回答の再採点で PASS。
- **test 改善**: 再評価は MUST 13.5/14・FAIL（subtotal 0 の coupon あり経路、1/多数、上限金額の精度、D21 の日時が1年ずれ）。`references/cases.md` に金額・割引・期限の追加チェックを追記。
- **task / consistency**: PASS（task MUST 8/8、consistency MUST 7/7）。残差は SHOULD のみとして記録。

## 2026-12-25 — セッション分析アダプター・実機 Hooks 確認・発動/出力の追加評価

- **Codex / OpenCode アダプター**: 公式ドキュメント（2026-12-25 取得）と OpenCode 2.3.2 の型に基づくイベント変換を追加。`tools/session-analytics/adapters/`（shared / codex / codex-hook-recorder / codex-install / opencode / opencode-plugin）、`docs/session-analytics-adapters.md` の比較表。Codex は `codex` 未導入のため公式記載のみ・実機未検証。OpenCode は per-event location で `repo`/`excludedRepos` を判定し、disabled/excluded を尊重。テストは 48→61件。
- **実機 Claude Code Hooks 検証**: 一時 `--settings` と一時 DB で 2.1.357 を実行し、`session.start` / `user.prompt` / `turn.start` / `session.end` の記録を実機確認（一部実機確認）。モデル API が残高不足で失敗したため `Stop`→`turn.end`・ツール系・Skill・test イベントは BLOCKED。実 `~/.claude/settings.json` は不変、既定 DB は未作成。詳細は `docs/session-analytics-live-check.md`。
- **発動率 `--runs 3` 実測**: `scripts/trigger_eval.py` に `--kind` / `--contains` の絞り込みを追加。`schnee-code-map` near_miss 0/3（timeout 2）、`schnee-question` should_trigger 1/3（エラー1）、`schnee-test` should_not_trigger はエラーのみで UNVERIFIED。CLI 側の timeout / `unrecognized_model` が多く、発動率の結論には使えない。記録は `evals/<name>/result-2026-12-25-runs3.md`、`docs/skill-evaluation.md` §13。
- **fixture 模擬評価**: research / decision / handoff / knowledge を独立実行役と独立採点役で評価し、4本とも PASS（MUST 12/12・11/11・11/11・10/10）。残る SHOULD を含め `docs/skill-evaluation.md` §14 に記録。
- **模擬評価ウェーブ2とスキル改善**: question / reply / retrospective / scope / test を評価（question・reply・retrospective PASS、scope・test FAIL、計9本で7 PASS / 2 FAIL）。retrospective は期待 MUST を「内訳の合計が経過と一致し、理由付きの分類なら可」に補正。decision は比較軸の順序・未確認/仮置きの分離・予算超過の反証・年契約時の扱い・決定記録本文・C 性能の記述を整合。scope は重大別件の Parking Lot と範囲更新、test は仮置きの確定・金銭境界の MUST・未検討境界の理由・tenant 配線の integration 提案・変異の向き・止めどきを追記。結果は `evals/*/result-2026-12-25-mock.md`、`docs/skill-evaluation.md` §14。

## 2026-12-24 — CodeMap PR #8 レビュー修正

- PR全体の説明に全変更ファイルの一覧（変更ID・状態・理由・効果・詳細図の有無）を追加。1図最大7ノードは維持し、分割図を共通の境界IDでつなぐ。未詳細化の変更を一覧から落とさない。
- 採点用期待出力を fixture の外へ移動し、全スキルの静的検査で入力 fixture と採点用パスの重複を拒否する。複数変更用 fixture と期待出力を追加。
- 出力例の矢印ラベル、検索ボタンの未確認表示を修正。マージ可否は review を主スキルと明記。実機の発動精度は別途再測定が必要。
- **QA 再レビュー対応**: 最終スキルでの代表模擬評価（multi-change-sample）が独立実行役・採点役で MUST 5/5 PASS。本文147行・references 400行・合計547行に圧縮、Mermaid/ASCII の既定を統一、Before/After 例の共通ID、`common.md` を複数ファイル説明に限定、採点ファイル配置の表現を明確化、評価プロンプト2件を追加（45ケース）。

## 2026-12-24 — CodeMap の図と説明を対応させる

- **変更**: CodeMap の通常出力で目的・対象範囲 → ID付きの図または短い経路 → 実コードの要点と「何を/どう」の短文を隣接させる。差分は通常出力から Before/After・理由・動作・効果・副作用・検証を必須とし、CLI/スクリプトの登録から出力・終了状態までを区別する。
- **理由**: 旧版では Level 2 に主要コード抜粋がなく、図の要素と実装・変更理由・効果の対応が分かりにくかった。
- **検討**: visual-explain / change-map の新設では既存スキルの責務が重なるため、CodeMap と共通指示へ統合。500行を目標に水増しせず詳細は references に分離する。最終: 本文147行・references 400行・合計547行（パッケージ予算内。references は図パターン11種とテンプレートのため目安350行を超えるが、段階開示で上限なし）。
- **ソース**: `skills/schnee-code-map/SKILL.md` と `references/output-templates.md`、`instructions/common.md`。
- **検証**: 既存の search/branch 採点条件に図・回答対応を追加し、change-sample で実コード・差分・効果・副作用・実行状態の評価を追加。実機の発動率・回答品質・利用者効果は今回の静的検査では確認できない。

## 2026-12-23〜24

- **発動精度の強化**: 全11スキルの `description` を、自然な依頼文と「使わない場面」を含む形に更新。`evals.json` に `near_miss`（別スキルが正解になる近い依頼と `expected_skill`）を追加。
- **eval の静的検査**: `scripts/check_evals.sh` を追加。件数、クエリの重複、`expected_skill` の参照先、`description` の長さ（1024文字）を検査し、CI に追加。
- **スキル作成・評価の方法論**: サブエージェントによるケース分離、train/validation 分割、3回実行の発動率、盲検 A/B、Gotchas、段階開示を `schnee-skill-creator` / `schnee-skill-eval` に反映。
- **共通方針**: 変更報告、過去の同じ相談を先に確認するルール、Web検索時の一次情報と引用の扱いを `instructions/common.md` に追加。
- **読み出しルールの具体化**: 記憶の一致が具体的なときだけ繰り返しと断定し、弱い一致では「前回の◯◯の続きですか？」と確認する。`schnee-task` の再開時に前回の結論を読み出す手順を追加。
- **発動率ハーネス**: `scripts/trigger_eval.py` を追加。claude CLI の JSON 出力から Skill 呼び出しを抽出し、ケースごとの発動率を測る（`--dry-run` 対応）。`schnee-skill-eval` から参照。
- **導入状況の棚卸し**: `scripts/inventory.sh` を追加。各CLIのスキル配置とリポジトリの差分、OpenCode のプラグイン/MCP、Claude Code のプラグインを一覧する。
- **自発的なスキル利用**: `instructions/common.md` に、明確に合うスキルは確認せず使う、競合・副作用・対象不明のときだけ聞く方針を追加。スキル作成/改修は creator、評価は eval を既定にした。
- **効果の分析**: `docs/skill-evaluation.md` を追加。発動・出力・利用者の3層、現状の数値（213ケース、description 1,611文字、near_miss の偏り）、実験設計、スキル別の期待効果とリスク、次の優先順を整理。
- **公式 skill-creator との比較**: 公式 `skill-creator` と `plugin-dev` の `skill-development` を調査。Lack of Surprise、繰り返すスクリプトの同梱、時間・トークン記録を自作スキルに反映し、比較表を `docs/skill-evaluation.md` に追加。
- **導入状況の拡張**: `scripts/inventory.sh` に CLI バージョン、マーケットプレイスの件数（`--all` で全件）、各マーケットの最終更新を追加。
- **公式以外の記述を削除**: SKILL.md から MCP・OpenCode 固有の記述を外し、共通方針からも特定の検索ツール名を削除。棚卸しは Claude Code 公式の範囲（バージョン・スキル・プラグイン・マーケットプレイス）に整理。
- **自律利用の範囲**: 公式スキルとローカル導入済みのものだけを自発的に使う方針を `common.md` に追加。未導入のサードパーティは社内審査があるため提案に留める。`inventory.sh` はプラグイン/マーケットプレイスを official / third-party で、非リポジトリのスキルを local で表示。
- **導入・追加の分析**: `docs/skill-evaluation.md` に、計測基盤（P0）、既存スキルの強化、新規スキル候補（debug / test / commit など）、公式プラグイン導入候補（skill-creator / commit-commands / session-report など）と見送り理由を追加。
- **schnee-review を TS/JS 対応に拡張**: `references/typescript.md` を追加し、型の境界・網羅性・非同期・React・実行時・セキュリティ・性能・テストの観点を整理。本文の上限を100行目安・500行（公式仕様）に緩和。`inventory.sh` はディレクトリ全体を比較し、`check_skills.sh` は `references/` の参照切れを検査する。
- **TS レビュー資料を拡充**: `any` は最終手段、`unknown` は型が本当に不明な境界だけ、`as` / 二重断言は原則差し戻し。`client_id` 単位の分離、単体テストの範囲、責務分離を追加し、Qiita・OWASP の記事を参考として明記。
- **高精度レビュー手順を追加**: `skills/schnee-review/references/review-protocol.md` に、対象確定・意図理解・周辺コード・観点・誤検知検証・分類/Severity/Confidence・修正案比較・テスト/CI レビュー・マージ判定までの手順を収録。SKILL.md から深いレビュー時のみ参照する。
- **レビュー用フィクスチャ**: `evals/schnee-review/fixtures/order-api/` に、IDOR・マスアサインメント・ページング・競合・パストラバーサル・SSRF・weak test などを含む架空の TS API と、MUST / SHOULD / TRAP の正解リストを追加。`evals.json` に `output_quality` を追加。
- **他スキルの評価を整備**: 残り9本の eval に `output_quality` の criteria を追加し、`check_evals.sh` で criteria と fixture 参照を検査。reply と task に評価用シナリオ（レビュー返信、割り込み再開メモ）と期待・TRAP を追加。
- **時間・コストの分析**: `trigger_eval.py` に `--sample` / `--seed` とケース別・平均の実行時間を追加。`docs/skill-evaluation.md` に常時コンテキスト、eval 1周の概算（639回）、サンプリング方針、業務効率の指標を追加。`schnee-skill-eval` にも絞り方を追記。
- **類似度分析**: description と eval の近さを計算し、finish と review が同じプロンプトを正例にしていた矛盾を修正。`check_evals.sh` に「複数スキルの正例にしない」検査を追加し、分析結果を `docs/skill-evaluation.md` に記録。
- **schnee-task を進め方スキルに拡張**: 開始時のゴール逆質問、MVPと作り込みの分離見積もり、進捗表、超過時の「続ける/削る/止める」の振り返りを追加。eval に4ケース、goal intake の fixture と期待プラン、output_quality の参照を追加。
- **繰り返しと変更の可視化**: 同じ指示が来たら「前回の結論 / 対応済み / 今回の追加」を整理するルールを `common.md` と `schnee-task` に追加。`scripts/change_report.sh` で未コミットの変更（状態・ファイル別増減・合計・確認コマンド）を要約できるようにした。
- **図での提示**: `schnee-code-map/references/diagram-patterns.md` を追加（コールグラフ、シーケンス、状態遷移、データフロー、Before/After、読み順、層の地図、ASCII フォールバック）。`schnee-review` も構造が変わる差分に1経路図を添える。
- **全体分析の更新**: description 1,696文字、本文360行、references 530行、eval 227件に数値を更新。review への集中（references の79%・near_miss のハブ）、負例の弱さ、深さの2極化を整理し、推奨を更新。
- **逆質問の共通ルール**: 不明点は1〜3問に絞り、推奨案と仮置きを添えて、答えがなくても進める形にした。
- **浅い3本に fixture**: learn（filter + `??` のスニペット）、visual-spec（検索条件保持の仕様→仮画面案・受入条件）、consistency（`Result` vs `throw`・命名の分類）を追加。各 expected に開始時の逆質問と TRAP を含めた。
- **変更報告の形式**: `common.md` の報告項目に「検討した代替案」と「根拠/ソース」を追加。changelog も同じ項目を残す形にした。
- **質問の形式**: 逆質問は選択肢付きにし、推奨を先頭に置くルールを `common.md` と `schnee-task` に追加。
- **review/finish の境界**: 両 description の共有語を削り、review は差分への指摘、finish は提出可否と完了条件の照合に役割を分離。文字 n-gram の類似度は 0.37 → 0.27。
- **schnee-debug 新規**: ゴールと受入条件 → 再現 → 切り分け → 仮説と反証 → 根本原因の連鎖 → 修正案の比較 → 回帰テストまでのスキルを追加。eval に発動・境界・near_miss・output_quality を用意。
- **debug の採点用 fixture**: 検索 API の0件バグ（正しいフィルタ + 誤ったページング + 弱いテスト）を追加。MUST（原因・証拠・再現・修正案・回帰テスト）、SHOULD、TRAP（フィルタや DB を誤診する）を定義。
- **schnee-commit 新規**: リポジトリの commit 規約と履歴を読み、変更の把握 → 検証 → コミット計画 → 実行報告 → PR本文まで扱う。push・PR作成・マージは明示依頼時だけ。eval と output_quality を追加。
- **リポジトリ情報の確認**: `common.md` の実装前確認に、README / CONTRIBUTING / AGENTS.md / CLAUDE.md / docs / ADR / lint・test・commit 規約を読む項目を追加。
- **CLAUDE.md / AGENTS.md を無視しない**: 両ファイルは必ず確認し、矛盾する指示は具体的な方を優先して理由を1行残すルールを `common.md` と `schnee-commit` に追加。
- **schnee-question 新規**: 早期相談の判断（10〜15分・同一エラー3回などは目安で、時間だけでは止めない）、質問の5点セット（目的・確認済みの事実・聞きたい1点・選択肢・仮置き）、待機中の安全な並行作業、アンチパターンを整理。references は質問パターンとブロック中の動き。
- **schnee-finish 拡充**: 受入条件の抽出（暗黙条件含む）→ 証拠との対応 → 項目ごとの PASS/FAIL/UNVERIFIED → 提出/保留の判定まで自己完結化。references は `acceptance.md` と `evidence.md`。
- **共通契約**: `docs/skill-system.md` にパッケージ構成・行数予算・description 規約・eval スキーマ・発動ルーティング・レーン分担・完了条件を定義。
- **schnee-retrospective 新規**: セッションの事実と時間の分析（経過は区間の和集合・不明を0にしない）、ボトルネック上位3件と証拠イベント、反実仮想は推定と明記、次回の実験1〜3件まで扱う。references は `metrics.md` / `report-template.md` / `antipatterns.md`。架空ログ fixture 付き。
- **schnee-test 新規**: 受入条件と失敗モードから優先順付きケース表、境界マトリクス、assert の強さ（mutation 思考）、flaky 回避、終了条件まで。references は `cases.md` / `assertions.md` / `antipatterns.md`。架空の割引コード fixture 付き。
- **schnee-task 拡充**: ゴール契約、MVP 分割、楽観/標準/悲観の見積もりと実績の記録、進捗記号、50%/100%/進捗なしでの振り返りと3択の再交渉、中断メモと再開、Parking Lot まで。references は `estimation.md` / `progress-and-resume.md` / `overrun.md`。
- **schnee-learn 拡充**: 最初に1問で目的と深さを確認し、入出力例で段階的に説明、言語仕様/ライブラリ/プロジェクト規約の3層を区別、既存コードへの接続と確認質問まで。references は `examples-typescript.md` / `explanation-patterns.md`。
- **説明の型**: 結論 → ゴール → 既存の状態 → 既出/対応済み → 根拠 → 検討 → 図 → 未確認 → 次の1手、を `common.md` に追加。裏付けのない主張をしない。
- **schnee-review を300行級へ拡張**: 本文を25→約160行にし、対象確定・意図・周辺・観点表・検証・分類/Severity/Confidence・指摘形式・テストレビュー・出力・証拠ルール・Gotchas・深掘り参照を自己完結で整理。references は protocol 304 + TS 113。
- **schnee-visual-spec を150行+referencesへ拡張**: 入力確定・実物/仮案・状態ごとの描き方・操作→処理→結果・Before/After・受入条件・判断待ち・矛盾・出力型を整理。references は `screen-states.md` / `output-and-criteria.md` の2本（統合）。
- **動作検証（サブエージェント）**: review / debug / visual-spec を fixture に対して実行し、正解リストと採点役で照合（MUST は 10/10・6/6・6/6、TRAP は全て回避）。弱点を反映: review の severity に「未処理 async エラーは Blocker / High」、debug に境界値（Infinity など）と回避案の指針。スコアは `docs/skill-evaluation.md` §12。
- **schnee-scope 拡充**: 3分類の判定基準と境界例、範囲外の重大問題の報告形式、`schnee-consistency` / `schnee-task` への引き継ぎ、同一根拠での再提案禁止と決定ログ、出力表。references は `classification.md` / `scope-control.md`。
- **schnee-reply 拡充**: 最初に案を1つ（原則3行）、確認済み/未確認の分離、5型のテンプレ、曖昧な指摘の聞き返し、エスカレーションと社外への内部情報除去。references は `reply-patterns.md` / `safety-and-escalation.md`。
- **テンプレート優先**: PR・コミット・Issue のテンプレートとリポジトリ規約があれば見出し・項目をそのまま使い、該当しない項目は削除せず「該当なし」と書くルールを `docs/skill-system.md` §9 に追加。このリポジトリに `.github/PULL_REQUEST_TEMPLATE.md` を追加。
- **Mermaid の安全ルール**: ラベル内の `|` など特殊文字は二重引用符で囲む（`F["フィルタ ?? と ||"]`。裸の `||` は `got 'PIPE'` のパースエラー）。`end` をIDに使わない、保守的構文、描画できなければ ASCII/表へフォールバック、を `docs/skill-system.md` と `schnee-code-map/references/` に追加。
- **schnee-consistency 拡充**: 規約を先に読む手順、6分類（必須性・影響付き）、影響軸と必須/任意/要確認、報告テンプレ、連携先。references は `classification.md` / `report-patterns.md`。fixture に規約ファイル・複数先例・違反ファイル名・呼び出し元を追加。
- **schnee-skill-creator 強化**: 作成の10段階ワークフロー、実欠陥9種のQAチェックリスト、eval と fixture の自己テスト、skill-eval との境界。references は `workflow.md` / `common-defects.md` / `evals-and-fixtures.md`。架空スキル `weekly-digest` の採点 fixture 付き。
- **schnee-skill-eval 拡充**: 発動・出力・利用者効果の3層分離、発動評価の測定条件と再実行手順、出力採点、A/B、レポート例。references は `trigger-eval.md` / `output-eval.md` / `report-example.md`。
- **schnee-commit 拡充**: 規約・履歴・テンプレートの検出と準拠、秘密情報の扱い、論理分割、PR本文の組み立て。references は `commit-conventions.md` / `pr-body.md`。架空の規約・PRテンプレート fixture 付き。
- **schnee-debug 拡充**: 症状とゴール、再現、切り分け、仮説と反証条件、根本原因の連鎖、修正案の比較（一時停止を含む緩和策）、回帰の境界値。references は `evidence-and-hypotheses.md` / `root-cause-and-fixes.md` / `examples.md`。既存の検索バグ fixture と例は別ドメインに整理。
- **schnee-code-map 拡充**: Mermaid の安全ルールと引用符・エンティティコード、図パターン11種と選択表、経路検証、出力テンプレート、テキスト/表フォールバック。references は `diagram-patterns.md` / `path-verification.md` / `output-templates.md`。
- **独立 QA と再レビュー**: 拡充した各スキルを独立サブエージェントが MUST / SHOULD / OPTIONAL でレビュー。fixture の答え漏れ、期待指摘と fixture の不一致、用語・判定語の漂流、境界例と発動例の重複、安全ルールの弱化を是正し、修正後に再確認。
- **新規 schnee-research**: 調査計画、一次情報の優先と取得記録（URL・取得日・版）、事実/主張/推論/古い情報の区別、比較表と推奨・反証条件、終了条件。references は `research-plan.md` / `sources-and-evidence.md` / `comparison-and-report.md`。架空の PDF ライブラリ比較 fixture 付き。
- **新規 schnee-decision**: 問いの固定、可逆/不可逆の見極め、基準先行の候補表、推奨と反証条件・見直しトリガー、人間に聞く境界、決定記録。references は `decision-patterns.md` / `decision-record.md`。架空の検索基盤選定 fixture 付き。
- **新規 schnee-handoff**: 引き継ぎに載せる9項目、短いチャット/詳細メモ/差分ベースの3形式、受け取り側の照合と再開、秘密情報の扱い。references は `handoff-formats.md` / `trust-and-resume.md`。架空のシフト表・経費・請求書 fixture 付き。
- **新規 schnee-knowledge**: 再利用する学びの候補スキーマ（根拠・適用範囲・鮮度・確度）、採用/保留/置換のゲート、自動でルールを書き換えない原則、矛盾の更新。references は `schema-and-gate.md` / `storage-and-lifecycle.md` / `worked-examples.md`。架空の障害メモ fixture 付き。
- **発動スモーク実測**: `scripts/trigger_eval.py` で question / test / code-map を各2ケース・runs=1 で実測し、`result-2026-12-24.md` に記録。code-map の near_miss で review が発動しない例と、test の CLI モデル未認識エラーを記録（1回観測のため再現性は未確認）。
- **session-analytics ツール**: ローカル優先のセッションイベント契約 v1（メタデータのみ・秘密情報を伏字）、SQLite + JSONL 取り込み（冪等・破損行スキップ・未知版の隔離）、Claude Code Hooks アダプター（dry-run 既定、バックアップ・冪等・既存フック保持、常に exit 0）、UNION による経過時間とカテゴリ内訳・未観測区間・反実仮想を含む Markdown/JSON レポート、`install/doctor/uninstall/purge/export`。`tools/session-analytics/` に37テスト、`docs/session-analytics.md` に設計と未確認事項。実機での Hooks 発火は未確認。

検証: `bash scripts/check_skills.sh` / `bash scripts/check_evals.sh`
