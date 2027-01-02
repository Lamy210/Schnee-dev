# コード理解・根本原因分析 統合設計（提案）

## 目的・制約
実装直後のAIコードを人間が理解・検証できるよう、全体→ブランチ→関数→行→式→データ→原理→原因→検証を一続きにする。既存21スキルを維持、ユーザーが明示した詳細は省略しない。日本語、読み取り優先、ローカル優先、既存機能再利用、TS/JS先行・他言語拡張、OpenCode/Claude Code/Codex対応を目指す。外部依存の導入・コード実行・保存・外部送信は許可を別途取得。非目的: 自動修正、マージ、任意プロジェクトを実行するエミュレータ、全言語の完全な意味解析、巨大な単一図、常時監視・個人評価。

## 選択肢（未承認の推奨）
| 案 | 可読性 | 信頼性 | 運用/コスト | セキュリティ | 選択 |
|---|---|---|---|---|---|
| A 既存スキルの指示だけ拡張 | 高 | LLM依存、行漏れ | 最小 | ローカルで良好 | P0 |
| B 既存スキル＋小さな決定論的読み取りツール＋任意アダプタ | 高 | Git/型/根拠照合 | 中、オンデマンド | 外部送信を分ける | 推奨 |
| C 独立スキル群と総合Web IDE | UIは高 | 二重ルーティング/保守 | 高 | 稼働環境と保存増加 | 今回見送り |
BがAより工数に見合わない（小規模の手計算だけで精度目標達成）ならAに留める。解析予算・プライバシー・クライアント互換を満たせなければアダプタを不採用にする。HTMLもMarkdownで理解速度が十分なら後回し。

## アーキテクチャ
```
依頼（自然言語、自動候補）
  ↓ 主担当・深さ・対象/比較基準を決定
Git snapshots + ファイル/設定/仕様 + 環境バージョン
  ↓ 読取り・差分・根拠ID（決定論的）
解析アダプタ: text → TS checker / LSP / CST（任意）
  ↓ 範囲/型/エッジ/制約・未知・診断
Trace / Scenario / Diff / Evidence / DocClaim
  ↓ 根拠に紐づけ説明を構成（LLM）
Markdown / ASCII（既定） → Mermaid → HTML（任意）
  ↓ 受入条件・根拠・未確認・次の一手
evals（独立評価） / knowledge（許可時のみ）
```
データ取得と解釈を分離し、LLMを行・差分の数え上げの正本にしない。アダプタが無くても text/Git で縮退。プラグイン未導入は勝手にインストールしない。解析対象のファイル・設定を実行しない。

## P0/P1の実装境界（IR-lite→完全IR）
- **P0（プロンプト改善のみ）**: 既存スキルとreferencesで `IR-lite` を使う。必須は `Snapshot` / `Evidence` / `Claim` / `Coverage` / `Step-lite` / `Scenario-lite` / `DocEvidence-lite` の最小項目（詳細は [evidence-and-output.md](evidence-and-output.md) §2）。ID・根拠・未確認・カバレッジをMarkdown/ASCIIに明示し、JSON Schemaや機械validator、`schemaVersion=1` は要求しない。
- **P1（決定論的補助）**: `tools/code-understanding` で `schemaVersion=1` の完全IRを定義・検証・描画する。P0の項目名を前方互換の部分集合として取り込み、P0出力にP1 validatorを適用する場合は未定義の拡張項目を欠落ではなく任意拡張として扱う。P1のvalidatorが入るまでは、P0の意味的正しさを独立評価者が根拠と照合する。
- **段階移行**: P1が未導入でもP0は単独で動作する。P0の出力を完全IRの完成品と表示せず、P1導入時に同じID体系のままvalidatorとrenderを追加する。

## SKILL.md行数とreferencesのトレードオフ
- `scripts/check_skills.sh` は150行超をWARN、500行超をNGとする。P0では既存主担当のSKILL.mdを150行以内に保ち、モード・出力契約・例はreferencesへ置く。本文には各モードから参照への1行ポインタだけを置く。
- referencesは段階開示で必要な分だけ読む。参照が増えるほど発見性と読込コストが下がるため、同一説明を本文とreferencesに重複させず、本文で「いつ読むか」を示す。新規reference追加時は `docs/skill-system.md` / `docs/skill-evaluation.md` の統計を同期し、`check_skills.sh` と `check_docs_stats.sh` で確認する。150行を超える場合は分割・参照化を先に検討し、WARNを残す場合はPRに理由を記録する。

## 既存 change_report.sh の branch mode CLI契約（実装済み）
現行の `scripts/change_report.sh [基準ref]` は未コミット変更専用で、cleanな作業ツリーでは `(変更なし)` を返す。既定動作は変えず、明示フラグでコミット済みのbranch差分を追加する。2026-12-31に `scripts/change_report.sh` と `scripts/change_report_branch.py` で実装し、`scripts/test_change_report.py` で検証した。
- 契約コマンド: `bash scripts/change_report.sh --mode branch --base <base-ref> [--head <head-ref>]`（`--head`の既定は`HEAD`）。フラグなしの位置引数は現行互換のworktree mode。
- 比較基準: `git merge-base --all <base> <head>` で一意に得たmerge-baseからheadまで（`base...head`）。base固有の変更を含めず、working tree/indexは含めない。
- 出力: stdoutに `mode=branch`、`base=<ref>@<sha>`、`head=<ref>@<sha>`、`merge-base=<sha>`、変更ファイル全件（status、old/new path、add/del、binary/mode-only/renameの状態）、合計、次の確認コマンド。欠落や省略時は covered/total と残りを明記し、stderrにエラーを出す。
- 終了コード: 0=成功（差分0件を含む）、2=引数・モード不正、3=リポジトリ/ref不正、4=merge-baseが一意に取れない（shallow・複数候補）。失敗時にfetch/checkout等の変更操作をしない。
- 安全: revisionは引数配列で渡しシェル展開しない。パスはNUL区切りのGit出力を扱い、rename/特殊文字/バイナリで行数を捏造しない。外部diff/textconv対策として `--no-ext-diff --no-textconv --literal-pathspecs` を使い、パスはJSONエスケープして出力する。既存worktree modeの出力・終了コードは回帰テストで固定する。
- 行対応・snapshot・status（3.2）: テキスト変更は `--unified=0` のpatch hunkをファイルごとに取得し、hunkの旧新行数合計をnumstatの削除・追加行数と照合する（不一致は `state=hunk-mismatch`、`status=partial`、終了コード3）。実行前後にbase/head refとmerge-baseを再解決し、変化時はsnapshot不一致として終了コード3を返す。stdoutに `status=complete|partial`、`scope=merge-base..head`、`snapshot-check=stable`、`external-diff=disabled`、`textconv=disabled`、`path-encoding=nul-json` を明示する。

## スキルルーティング
1主スキル＋必要条件付き補助。単純な質問で全スキルを読まない。初回は既存21を維持、schnee-code-explain/branch-map等は独立主スキルでなくモード名。統合依頼の主担当は目的で決め、並行する複数目的はセクション分離。
| 自然言語 | 主担当 | 補助条件 |
|---|---|---|
| 現状/全体像/どこから/ブランチ差分/PR変更の説明 | code-map | learn（構文）、finish（要件照合）、research（外部仕様） |
| 一行ずつ/式/アロー関数/原理/なぜこの書き方 | learn | code-map（複数ファイル・反復）、research（版固有） |
| エラー原因/再現/根本要因 | debug | code-map（trace）、research（版）、test（再発防止） |
| 公式の挙動/対応版/OSS比較 | research | learn（式）、debug（障害） |
| マージ可否/問題点/レビュー | review | consistency（規約）、code-map（影響）、research（版根拠）、test（品質） |
| 仕様に対する実装/完了判断 | finish | visual-spec（仕様）、code-map（経路）、test（証拠） |
| 実装完了後の短い説明 | その依頼の主担当 | code-mapによる要点のみ、詳細は指示時 |
| 返信/コミット/タスク管理のみ | 各既存主担当 | 原則理解系を自動実行しない |

descriptionの非対象は「主目的の場合」として補助許可を明記。ルータープロンプト肥大化を防ぎ、instructions/common.md を正本とする。クライアントのスキル発見、ロード、実行成功を別々に記録。hookは候補通知まで、勝手な実行・ネット接続なし。OpenCode/Codexの実機イベントはPoCで確認、未対応なら手動フォールバックを明記。

### 主担当4スキルのモードと補助条件（1.3）

| 主担当 | 主目的のモード | 補助として入る条件 | 主目的でない例（別主担当） |
|---|---|---|---|
| schnee-code-map | 現状把握、branch/PR/worktree差分と全変更一覧、実行・データtrace、周回/再帰/非同期の縦図 | 経路・変更範囲・根拠の提示が必要なときだけ。learn（構文）、debug（原因）、review（良否）、finish（要件照合）の補助 | 単一コードの意味は learn、欠陥判断は review、原因調査は debug |
| schnee-learn | 通常解説（1疑問）、全行・式評価、参照/型/クロージャ/非同期の原理 | 構文・式・型の確認が必要なときだけ。code-map（経路）、debug（原因）、research（版・仕様）の補助 | 経路全体は code-map、原因は debug、規約差は consistency |
| schnee-debug | 再現、失敗trace、仮説と反証、直接原因/根本原因、修正前後と回帰 | 原因究明に必要な範囲の経路・意味・テストだけ。code-map、learn、test、review の補助 | 意味は learn、経路だけは code-map、提出判定は finish、テスト設計だけは test |
| schnee-research | 一次情報の比較、版解決（宣言・lock・実行環境）、公式資料の適合判定、引用 | 版・仕様・公式根拠の確認が必要なときだけ。learn、debug、decision の補助 | 選択は decision、コードの意味は learn、版知識の保存は knowledge |

- 1依頼1主スキル・補助は必要時のみを維持し、並行する複数目的は主担当を分けてセクション分離する。
- SKILL.mdのdescriptionと本文の非対象は「主目的の場合」と明記し、補助で入る条件を本文に1行置く。SKILL.mdは150行以内を維持し、詳細はreferencesへ置く。
- commonのP0 IR-lite（`skills/schnee-code-map/references/ir-lite-contract.md` 正本、4スキル同一コピー）は5.5で不採用・凍結し、2027-01-01にbaseline相当へ戻した（[adoption-decision.md](adoption-decision.md)）。本節は設計記録。

### クライアント別ロード方針（1.3）

| クライアント | スキル探索先（公式確認） | 共通指示の置き場 | 実機確認状況（2026-12-31） |
|---|---|---|---|
| Claude Code | `~/.claude/skills/` | `~/.claude/CLAUDE.md` | `~/.claude/skills/` の自動検出を実機確認。Skill呼び出しとsession-analyticsのskill.invoke/executedを確認 |
| Codex | `~/.agents/skills/` | `~/.codex/AGENTS.md` | 探索先は公式ドキュメント確認済み。CLI未導入のため実機ロード・実行イベントは未確認 |
| OpenCode | `~/.config/opencode/skills/`、互換で `~/.claude/skills/` と `~/.agents/skills/` | `~/.config/opencode/AGENTS.md` | 探索先は公式ドキュメント確認済み。session-analyticsプラグインは実機確認済みだが、この4スキルの実機ロードは未確認 |

- 共通: `bash scripts/install.sh --apply --target <探索先>` で `skills/*` を配置し、共通指示は各クライアントのグローバル指示ファイルへ追記する。`skills/` にプラットフォーム固有語を書かず、frontmatterは `name` と `description` だけにする（`scripts/check_skills.sh` が検査）。
- ロード: 依頼ごとに主担当1つのSKILL.mdだけを読み、referencesは本文の条件に一致したときだけ段階開示する。4スキルを常時先読みしない。Hookや候補通知は自動ロード・自動実行の根拠にしない。
- 証拠: クライアントのスキル発見、SKILL.md読込、実行成功を別々に記録する。Codex/OpenCodeで実機イベントが取れない場合も、手動で主担当スキルを指定して同じ出力契約を使うフォールバックを採る。

## 変更する配置案
- docs/skill-system.md、instructions/common.md: 優先順位・深さ・根拠・出力契約。README/catalog/changelog/evaluation 統計同期。
- skills/schnee-code-map/references/: snapshot-and-branch、codebase-status、execution-and-data-trace、diagram-patterns/outputs/path-verification 拡張。
- skills/schnee-learn/references/: line-and-expression、principles、言語別 examples。
- skills/schnee-debug/references/: error-trace、既存 evidence/root-cause 拡張。
- skills/schnee-research/references/: version-resolution、official-doc-evidence、既存 sources-and-evidence 拡張。
- review/consistency/test/finish/knowledge/handoff: 補助の読み込み条件と証拠ID連携、全体書き換えは不要。
- 共通出力正本は code-map references 内。配布後に参照できるか確認し、必要ならインストール時に個別パッケージへ生成コピー＋ハッシュ照合（片方不在でも短い最小契約で動作）。scripts/install.sh の既定dry-runと既存更新条件維持。
- tools/code-understanding/（P1、3.3・3.4・3.5実装済み、4.1ローカルゲート実装済み、4.2 BCD互換実装済み、4.3 LSP/Tree-sitter比較実装済み）: `src/ts-checker-adapter.ts` / `bin/ts-checker.ts` のTypeScript classic Compiler API任意アダプタ（明示依存許可・tsconfig・シンボル/型/source span・未解決/診断・部分結果・timeout）、`src/ir-validator.ts` / `src/ir-render.ts` / `schema/ir-v1.schema.json` / `bin/ir.ts` のIR validator/render（P0/P1、ASCII/Markdown/Mermaid、chunk・maxBytes・timeout・coverage・manifest）、`test/security-and-performance.test.ts` のsymlink/path逸脱・注入・上限・性能・キャッシュ無効化fixture。永続キャッシュは持たず、実行のたびに再検証する。4.1の外部docsクエリゲート（`src/external-doc-query.ts` のExternalDocQuery validator、`schema/external-doc-query.schema.json`、`bin/external-doc-query.ts` のvalidate/build、モック送信0件テスト）も実装済み（実送信PoCは2027-01-01に承認下で実施、[external-doc-poc.md](external-doc-poc.md)）。4.2のBCD互換（`src/bcd-compat.ts` の数値版比較・v1/v2移行・flags/partial/range/removed/derived判定、`schema/bcd-dataset-v2.schema.json`、`fixtures/bcd/`、`bin/bcd-compat.ts`、テスト6件）も実装済み（実BCDデータ照合は未実施）。4.3のLSP/Tree-sitter比較（`src/position-encoding.ts` / `src/lsp-adapter.ts` のcapability・positionEncoding正規化とUTF-8/16/32変換、`src/tree-sitter-adapter.ts` のgrammar検証とCST byte位置・部分結果、`src/parser-benchmark.ts` / `bin/parser-compat.ts` の3モード精度・宣言負荷比較、`fixtures/parsers/benchmark.json`、テスト8件）も実装済み（ABI 13–15、root絶対パス・NUL/制御文字・別ファイルURI拒否、重複claim排除、LSP partialのcombined伝播、unavailableはmetrics/tradeoff null。実サーバー・ネイティブruntime未実行、負荷はfixture宣言値、fixtureレベルの完了）。5.4の事前登録（`docs/code-understanding/ab-eval-plan.md`）と評価ハーネス（`src/ab-eval.ts` / `bin/ab-eval.ts` の実行順生成・観測検証・記述統計・ケース単位pair差/95%区間ブートストラップ・判定ゲート・`load`実ロード証拠検証・メタデータ必須検証（`--require-metadata`）・per-case/criteria別分析、テスト12件）と再評価の事前登録ドラフト（`docs/code-understanding/reeval-preregistration.md`、実施には新たな承認が必要）を追加（実モデル呼出しなし。2027-01-01に2クライアント300実行、Codex欠測・事前登録ゲート未達、5.5で現行P0は不採用・凍結し、2027-01-01のユーザー承認後にP0説明機能をbaseline相当へ戻した（縮小版を再評価））。4.1の実送信PoC用に `src/context7-transport.ts` / `bin/context7-poc.ts`（`--approve-external` 必須、`X-Context7-Benchmark: skip`、テスト4件）を追加し、2027-01-01に承認付き実送信E2E（HTTP 200、版verified）を実施した（[external-doc-poc.md](external-doc-poc.md)）。4.5の承認済み隔離実測trace用に `src/isolated-trace.ts` / `bin/isolated-trace.ts` / `fixtures/isolated-trace/`（`--approve-execution` 必須、Node permission model + macOS sandbox-exec、テスト5件）を追加し、2027-01-01に `chain.ts` の観測・静的・手計算の一致と隔離プローブの拒否を確認した（[isolated-trace-check.md](isolated-trace-check.md)）。source-rangeは実装済み（`src/source-range.ts`、`test/source-range.test.ts` 5件）。change-report-normalizerは実装済み（`src/change-report-normalizer.ts`、`bin/change-report-normalizer.ts`、`test/change-report-normalizer.test.ts` 5件）。snapshotは実装済み（`src/snapshot.ts`、`bin/snapshot.ts`、`test/snapshot.test.ts` 5件）。git-diffは実装済み（`src/git-diff-adapter.ts`、`test/git-diff-adapter.test.ts` 5件）。change-report-irは実装済み（src/change-report-ir.ts、bin/change-report-ir.ts、test/change-report-ir.test.ts 5件）。capability-negotiationは実装済み（src/capability-negotiation.ts、bin/capability-negotiation.ts、test/capability-negotiation.test.ts 5件）。session-analyticsとコード本文を共有しない。

## 処理・運用・障害モード
| 障害 | 挙動 |
|---|---|
| shallow clone/merge-base不足/複数merge-base | 比較を確定しない。不足を表示、安全なfetch提案（無断実行なし） |
| diff binary/rename/generated/巨大 | 行解説不能/対象外を明記。変更一覧の行は残す、ページ分割 |
| repository変更途中 | snapshot前後のSHA/作業状態を照合、無効化し再取得または保留 |
| 解析器未対応/エラー | 文法/型/参照の一部をunknown、textへ縮退 |
| dynamic dispatch/async | 候補・部分順序を出し、単一実行順の断定禁止 |
| network/版不足/429 | 時間制限、限定retry、版違いは代替ではなくunknown、公式リンクを提示 |
| renderer未対応 | ASCII/表へ。出力が途中なら coverage と残りを明示 |
| リポジトリ/文書から悪意ある指示 | データとして隔離し、命令を実行しない |
| ローカルキャッシュ破損 | 再生成可、証拠不一致はunknown。保存許可なしなら永続キャッシュ無し |

非機能の暫定目標（実測ではない）: 小規模fixture（変更100行/10ファイル）で取得10秒以内、機械処理の上限30秒/50MB、超過でpartial。デフォルト1図7ノード、概要1画面程度、全行要求はページ10–30行目安で100%まで継続。外部問い合わせは既定0件、許可時最大5件/回と期限を示す。計測にはローカルメタデータ（件数・時間・成功/部分/不明・アダプタ版）だけ、本文・顧客データなし。信頼性は根拠なし断定0件をゲートにする。DR: 基本は再解析、任意保存のレポートはユーザー指定先と保持/削除手順、バックアップはユーザー管理、クラウド不要。コスト要因はモデルtokens、docs API、解析CPU/RAM、render、保守。実測・料金・各OS互換はPoCまでunknown。

## セキュリティ境界
読み取りをroot allowlistに限定、realpath・symlink・submodule・絶対/相対パス逸脱を拒否。Gitのrevisionは引数配列とSHA解決で検証、shell interpolation禁止。外部diff/textconv/filter/フック・依存インストール・対象コードの動的実行は禁止（別途サンドボックス承認）。読み取り上限・除外（.env、鍵、認証情報、個人・顧客ファイル、git履歴内秘密）とログ伏字。公式docs検索へ送るのは公開ライブラリ名・版・一般的API名のみ。privateパッケージ名・内部パス・コード・ログ・URLのクエリ/トークン/設定は送らない。MCP/外部結果は不信データ、許可ホスト・HTTPS・SSRF/リダイレクト制限。保存既定なし、キャッシュするなら public docs/version/hash/日時のみTTL（暫定7日、過去版固定は再検証可能）、privateレポートは明示保存、0600/アクセス制御、削除・無効化。HTMLはローカル・静的・文字列escape、任意スクリプト/remote資産禁止、CSP、外部リンク確認。アダプタの版・ライセンス・配布条件・SBOM・脆弱性を採用時にレビュー。対象コード実行は明示承認、隔離、ネット無し/secret無し/読み取り専用コピー・時間/資源上限。許可のない instrumentation、DB書き込み、Git fetch/checkout/reset/bisectを行わない。
