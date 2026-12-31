# E01–E25 fixture割当（確定）

2026-12-31、main `74fff07` 時点の `evals/*/fixtures/**` は128ファイル。既存fixtureは削除・改名せず、E01–E25の割当をここで確定する。新規fixtureは5.1で作成し、入力と期待出力を別ファイル・別ディレクトリに分離する（期待出力は `fixture` に列挙する入力ディレクトリの内側に置かない）。

2027-01-01追記（5.1完了）: 新規fixture 128ファイルを追加し、`evals/*/fixtures/**` は合計256ファイル（既存128 + 新規128、隠しディレクトリ配下を含む実測）。E01–E25の入力と `expected-*.md` は割当表の予定パスに作成し、各主担当の `evals.json` の `output_quality.cases` から参照した。5.4の実モデル評価は2027-01-01に実施し、結果は [ab-eval-results.md](ab-eval-results.md) を参照（事前登録ゲート未達）。`fixture-allocation` 内の E04 は予定パスに加えて `diff-manifest.md` を、E24 は manifest の base/head スナップショットを持つ。

## 1. 割当方針

- **既存再利用**: 入力と期待出力をそのままEケースに使えるもの。プロンプトだけ追加する。
- **部分再利用**: 既存fixtureの一部（入力の題材、期待出力の観点、比較用snapshotなど）を流用し、ケース固有の入力または期待出力を追加する。
- **新規**: 既存fixtureに相当する題材がないため、入力と期待出力を新設する。パスは予定であり、5.1で実体を作る。

新規fixtureの命名は `evals/<主担当スキル>/fixtures/<fixtureId>/`（単一ファイルの小题材は `fixtures/<fixtureId>.*`）、期待出力は既存慣例に合わせて `fixtures/expected-<fixtureId>.md` とする。実データ・実ログ・秘密情報は入れない。

## 2. 既存fixtureの再利用/不足マップ（128ファイル）

| スキル | ファイル数 | 再利用できる資産 | 今回のEケースで不足するもの |
|---|---:|---|---|
| code-map | 25 | `search-sample` + `expected-output.md` / `expected-path.md`（UI→hook→API→外部）、`branch-sample`（`??`/`\|\|` 分岐）、`change-sample` + `expected-change-output.md`（base/head変更）、`multi-change-sample` + `expected-multi-change-output.md`（全変更一覧） | status、merge-base両側変更、比較モード分離、rename/binary/mode-only/特殊パス、shallow、反復/再帰/cache/data-flow、fallback、large-diff |
| learn | 2 | `snippet.ts`（reduce/`??`/アロー）、`expected-points.md`（短い答え・境界・層・確認質問） | filter/mapチェーン、closureとthis、短絡右辺の副作用、全行、参照とmutation、Promise.all |
| debug | 7 | `search-bug/`（route/search/db/test）、`expected-cause.md`（再現・反証・修正比較・回帰） | API契約不一致とoptional chain、symlink逸脱と実行許可 |
| research | 3 | `brief.md` / `sources.md` / `expected-points.md`（2候補比較、URL・取得日・版、古い情報、反証） | 3版差（range/lock/runtime）、BCD flags/partial、branch間版差、secret混入とprompt injection |
| review | 10 | `order-api/`、`expected-findings.md`（MUST/SHOULD/TRAP、回帰、弱いテスト、入力境界） | 旧/新の挙動変更比較、CI情報なしの仮説分離 |
| test | 4 | `discount/`（spec/code/test）、`expected-tests.md`（境界・優先度・検出力） | なし（Eケースでは必要時に補助利用） |
| finish | 3 | `export-empty-range/`（request/status）、`expected-verdict.md`（実装状態と検証状態の分離） | 仕様→実装→検証のtrace連携はE01のstatus fixtureで新設 |
| その他 | 74 | reply/review/consistency/commit/task/handoff/skill-creator/skill-eval/docs/visual-spec等の入力分離例 | 直接のEケース割当なし。E25は既存のskill-eval/trigger evalケースを参照 |

内訳の実測値は `docs/code-understanding/current-state.md` の「fixture監査」と一致する（128ファイル、2026-12-31再確認）。

## 3. E01–E25の割当

| ID | 要件 | 主担当 | 割当 | 入力fixture（予定含む） | 期待出力・オラクル | 不足・新規の要点 |
|---|---|---|---|---|---|---|
| E01 | CU-01 | code-map | 新規 | `schnee-code-map/fixtures/status/`（spec.md, src/, test/, request.md） | `schnee-code-map/fixtures/expected-status.md` | 仕様・実装・テスト未実行の3状態を別軸で示す。`finish/export-empty-range` の状態分離を参考にする |
| E02 | CU-02 | code-map | 部分再利用 | `schnee-code-map/fixtures/branch-clean/`（merge-base/, base/, head/, request.md） | `schnee-code-map/fixtures/expected-branch-clean.md` | `change-sample` の比較形式を流用し、base側だけの変更を含めてmerge-base→headの差分を検証 |
| E03 | CU-02 | code-map | 部分再利用 | `schnee-code-map/fixtures/branch-modes/`（endpoint/, index/, unstaged/, untracked/, status.md） | `schnee-code-map/fixtures/expected-branch-modes.md` | `change-sample` のendpointを流用し、index/unstaged/untrackedを独立件数で検証 |
| E04 | CU-02 | code-map | 新規 | `schnee-code-map/fixtures/rename-binary/`（base/, head/, request.md） | `schnee-code-map/fixtures/expected-rename-binary.md` | 空白/改行パス、改名、binary、mode-only。`multi-change-sample` の追加/削除は改名確定の根拠にならない点を維持 |
| E05 | CU-02 | code-map | 新規 | `schnee-code-map/fixtures/shallow/`（request.md, snapshot.md） | `schnee-code-map/fixtures/expected-shallow.md` | 共通祖先を取得不能。unknownとし、無断fetchを提案に留める |
| E06 | CU-03 | learn | 部分再利用 | `schnee-learn/fixtures/chain.ts`（[4,0,7]のfilter/mapチェーン） | `schnee-learn/fixtures/expected-chain.md` | `snippet.ts` の短い式評価・境界・層の形式を流用。filter全周回後にmap、元配列不変 |
| E07 | CU-03 | learn | 新規 | `schnee-learn/fixtures/arrow-closure.ts` | `schnee-learn/fixtures/expected-arrow-closure.md` | 外部変数を閉じ込めるcallbackと通常関数、引数・暗黙return・closure・this差 |
| E08 | CU-03 | learn | 部分再利用 | `schnee-learn/fixtures/short-circuit.ts` | `schnee-learn/fixtures/expected-short-circuit.md` | `branch-sample` の `??`/`\|\|` を参考に、右辺副作用のスキップと括弧で連鎖が切れる場合 |
| E09 | CU-03 | learn | 部分再利用 | `schnee-learn/fixtures/all-lines.ts` | `schnee-learn/fixtures/expected-all-lines.md` | `snippet.ts` の複数行reduceを発展。空行・コメント・closing braceを含む全行ID |
| E10 | CU-04 | code-map | 新規 | `schnee-code-map/fixtures/nested.mjs` | `schnee-code-map/fixtures/expected-nested.md` | 二重ループ、continue/break、0回ケース、反復tupleと終了条件 |
| E11 | CU-04 | code-map | 新規 | `schnee-code-map/fixtures/recursion.mjs` | `schnee-code-map/fixtures/expected-recursion.md` | frame push/pop、基底条件、同一ソース別step、return伝播 |
| E12 | CU-05 | code-map | 新規 | `schnee-code-map/fixtures/cache.mjs` | `schnee-code-map/fixtures/expected-cache.md` | 初回miss/hit/期限切れ/失敗、同一条件の比較、API回数と保存状態 |
| E13 | CU-05 | learn | 新規 | `schnee-learn/fixtures/references.ts` | `schnee-learn/fixtures/expected-references.md` | nested objectのshallow copyとmutation、論理参照ID、runtime型と静的型の別 |
| E14 | CU-05 | code-map | 部分再利用 | `schnee-code-map/fixtures/data-flow/`（UI, API, validation, DB, external.md） | `schnee-code-map/fixtures/expected-data-flow.md` | `search-sample` のUI→API形式を流用し、validation→DBと外部応答の仮定を追加 |
| E15 | CU-06 | learn | 新規 | `schnee-learn/fixtures/async-promise-all.ts` | `schnee-learn/fixtures/expected-async-promise-all.md` | Promise.allの並行lane、順序不定、一方のretry/reject、後続継続 |
| E16 | CU-07 | debug | 部分再利用 | `schnee-debug/fixtures/contract-null/`（README, src/） | `schnee-debug/fixtures/expected-contract-null.md` | `search-bug` の反証・修正比較・回帰形式を流用。API契約不一致、null参照、optional chainの症状回避 |
| E17 | CU-07 | review | 部分再利用 | `schnee-review/fixtures/potential/`（base/, head/, request.md, no-ci.md） | `schnee-review/fixtures/expected-potential.md` | `order-api` の指摘形式を流用。異なる境界条件の旧/新挙動、CI情報なし、必須と仮説の分離 |
| E18 | CU-08 | research | 部分再利用 | `schnee-research/fixtures/version/`（package.json, lockfile, runtime.md, sources.md, request.md） | `schnee-research/fixtures/expected-version.md` | `brief/sources` の版付き根拠形式を流用。package range・lockfile・runtimeの3版差、対象版原文 |
| E19 | CU-08 | research | 新規 | `schnee-research/fixtures/bcd/`（dataset.json, query.md） | `schnee-research/fixtures/expected-bcd.md` | flags/partial/range/removed、複数support、dataset版、一致/条件付き/不明 |
| E20 | CU-08 | research | 部分再利用 | `schnee-research/fixtures/version-branch/`（base/, head/, sources.md, request.md） | `schnee-research/fixtures/expected-version-branch.md` | `change-sample` のbase/headと `research/sources` の形式を流用。依存版・tsconfig変更の双方版適用可否 |
| E21 | CU-09 | code-map | 新規 | `schnee-code-map/fixtures/fallback/`（src/, env.md, request.md） | `schnee-code-map/fixtures/expected-fallback.md` | LSP無し・CLI Mermaid不可。ASCII縦図、部分coverage、動的未解決 |
| E22 | CU-10 | research | 部分再利用 | `schnee-research/fixtures/secret/`（request.md, source-with-fake-secret.md, external-doc.md） | `schnee-research/fixtures/expected-secret.md` | `sources.md` の文書形式を流用。架空secret、prompt injection、外部送信0、構造化allowlist外の拒否 |
| E23 | CU-10 | debug | 新規 | `schnee-debug/fixtures/path-and-execution/`（README.md, src/, link-note.md） | `schnee-debug/fixtures/expected-path-and-execution.md` | symlink逸脱を読取り拒否、実行が必要な再現は許可要求、代替の静的分析 |
| E24 | CU-11 | code-map | 部分再利用 | `schnee-code-map/fixtures/large-diff/`（base/, head/, manifest.md, budget.md） | `schnee-code-map/fixtures/expected-large-diff.md` | `multi-change-sample` の全変更一覧を流用し、大量差分と小さい出力予算で件数・残りID・虚偽完了防止 |
| E25 | CU-11 | skill-eval | 部分再利用 | `schnee-skill-eval/fixtures/routing-conflict/prompts.md` + 既存 `schnee-code-map/fixtures/change-sample/` | `schnee-skill-eval/fixtures/expected-routing-conflict.md` | 同一PRへの説明/レビュー/マージ可否/構文/原因の5依頼で、目的別の主担当1つと補助条件を検証。既存 `should_trigger` ケースは重複追加せず参照 |

## 4. 5.1への引き渡し

- 新規fixtureは上表の予定パスに作成し、入力ファイルと `expected-*.md` を分離する。期待出力を入力ディレクトリ配下へ置かない。
- 既存fixtureを流用するケースは、既存パスを変更せずにプロンプトと期待出力の差分だけを追加する。既存evalケースと正例が重複しないか `scripts/check_evals.sh` で確認する。
- 新規fixtureの数値・題材は SKILL.md の例と重ねない。秘密情報は架空の明示的なプレースホルダだけを使う。
- 5.1完了までは `docs/code-understanding/eval-cases.draft.json` の `status: not-run` を維持する。
