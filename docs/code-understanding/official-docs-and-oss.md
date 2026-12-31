# 公式情報・バージョン解決・OSS採用設計

調査日 2026-12-30 JST。以下は一次情報で機能を確認した結果であり、実機導入・料金・SLA・全ライセンスの検証結果ではない。調査の探索候補は Git, MDN, BCD, ECMAScript, Context7, LSP, Tree-sitter, TS Compiler API, ts-morph, Mermaid, Difftastic, delta, Shiki, Node docs, RFC Editor, GitHub Releases, OSV, OpenTelemetry, CDP, OpenSpec。対象は一般的なコード理解・版の根拠・差分表示であり、網羅的市場調査ではない。5以上の英日検索相当（Context7 version, BCD version_added, LSP call hierarchy, Tree-sitter syntax tree, TS checker, Git merge-base, Mermaid top-down, OpenSpec validate, MDN optional chaining）から公式ドメインへ絞り、検索結果の重複は同一公式URLごとに除く。検索取りこぼし対策は公式ページ直開き（LSP、Tree-sitter、MDN、Mermaid、ECMA、Node）。自己評価: Coverage=主要要件を扱う、Recall=全製品/言語未調査、Precision=公式一次情報を優先、Feasibility=実機PoCが必要。

## 確認済み / 採用候補
| 候補 | 公式資料（確認した範囲） | 強み・限界 | 判定 |
|---|---|---|---|
| Git | https://git-scm.com/docs/git-diff | commit/working tree/index比較、merge-base比較。意味差・動作は分からない | P0標準 |
| Context7 | https://github.com/upstash/context7/blob/master/docs/api-guide.mdx 、https://github.com/upstash/context7/blob/master/docs/tips.mdx | version付きlibrary IDをAPIで指定可能。存在しない版/索引の欠損、MCPでの版指定や取得結果の一致は保証としない。外部サービス、公開queryのみ、公式原文を照合。送信は下記の構造化クエリvalidatorを通した場合だけ許可（ローカルvalidator実装済み、実送信E2Eは2027-01-01に承認付きPoC実施済み） | P2任意 |
| MDN Browser Compat Data | https://github.com/mdn/browser-compat-data/blob/main/schemas/public.schema.md 、https://github.com/mdn/browser-compat-data/blob/main/release_notes/v6.md | version_added/removed/last、prefix等。v6でtrue/null廃止などスキーマ差あり。範囲表現・複数statement・flags/partial・mirrorを正規化。ブラウザー互換資料であり任意npm APIの版保証ではない | P1/P2ローカル固定データ |
| LSP 3.17 | https://microsoft.github.io/language-server-protocol/specifications/lsp/3.17/specification/ | 仕様とLanguage Featuresを確認。参照/定義/call hierarchy等はサーバーcapabilitiesと実装に依存し、全動的呼出しを確定しない。採用時に対象サーバーを実機検証。2026-12-31にinitialize結果のcapability/positionEncoding正規化とUTF-8/16/32変換を `tools/code-understanding/src/lsp-adapter.ts` / `src/position-encoding.ts` に実装（実サーバー未起動） | P2既設のみ |
| Tree-sitter | https://tree-sitter.github.io/tree-sitter/ | 具体構文木と差分更新、構文エラー時にも解析を試みる。言語grammar版が必要。型・実行値・評価順は別解析。2026-12-31にgrammar ABI/版/拡張子検証とCST byte位置正規化・構文エラー部分結果を `tools/code-understanding/src/tree-sitter-adapter.ts` に実装（ネイティブruntime/grammar未読込） | P2多言語CST |
| TypeScript Compiler API | https://github.com/Microsoft/TypeScript/wiki/Using-the-Compiler-API | Program/TypeCheckerからSymbolと型情報を取得。project tsconfig・解決済み依存と実バージョンを尊重。runtimeは未確定。2026-12-31に任意アダプタ（`tools/code-understanding/src/ts-checker-adapter.ts`）を実装し、TS 5.9.3/6.0.2のclassic APIで確認、TS 7.1.2はclassic API非対応として `compiler-api-incompatible` を返す | P1 TS/JS優先・3.3実装済み |
| Mermaid | https://mermaid.js.org/syntax/flowchart.html | flowchart図の表現。現行公式には新旧版本があるが既存5種に制限、TBとASCII fallback。2026-12-31に `tools/code-understanding/src/ir-render.ts` の `validateMermaidDiagram` で生成図を検証し、不正時はASCIIへフォールバックする実装を追加（レンダラ実機互換は未検証） | P1・3.4実装済み |
| Difftastic | https://github.com/Wilfred/difftastic | 構文に基づく差分の表示。ソース行の正本や完全な意味差の代用にはしない。2027-01-01: 理解時間改善の実測証拠がないため4.4は未採用（採用時のみHTMLのCSP/escape/オフライン試験を実施） | P2任意・未採用 |
| MDN | https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Operators/Optional_chaining | 実例と演算子の挙動、互換性情報への入口 | P0人向け |
| ECMAScript | https://tc39.es/ecma262/ | 言語の正式仕様・評価順序。live draftと確定版/対象ランタイムの差を区別 | P0必要時 |
| OpenSpec | https://github.com/fission-ai/openspec/blob/main/docs/cli.md 、https://github.com/Fission-AI/OpenSpec/blob/main/openspec/specs/cli-validate/spec.md | change delta/validate。CLI v1.6.0を固定版として導入済み（2026-12-31）。`openspec validate integrate-code-understanding --strict` は1件PASS（exit 0）。受入条件照合は5.1後 | 設計用 |

未確認の探索候補: ts-morph (TS checkerラッパー), delta (terminal diff), Shiki (highlight), Nodeの版付きAPIページ（直開き失敗）, RFC Editor, Releases API, OSV, OpenTelemetry, CDP。後続PoCの候補で、現在版・ライセンス・機能・導入可否はunknown。利用目的や依存増加が正当化された場合だけ再調査。P0はGitと既存参照・ASCIIで完結。P1でTS checkerが不要なら導入しない。Context7等の外部API料金/データ保持・利用規約はunknown、許可前に審査。全候補のバージョン・ライセンス（Difftasticのリポジトリ表示はMIT）・脆弱性・配布方式は採用前に固定commitで照合。

## 環境検出
| 対象 | 宣言 | 解決 | 実行/設定 |
|---|---|---|---|
| Node/Bun/npm | engines/packageManager/.nvmrc/.tool-versions | lockfile・CI/Docker | 許可済み node/bun --version と実ログ |
| TS/React/Vite/Hono/Zod/ORM | package.json範囲 | bun.lock/package-lock/pnpm-lock等、workspace scope・peer/overrides | tsconfig target/module/lib/moduleResolution、installed package metadata（許可済みファイル読取り） |
| Web | browserslist/targets | 解決された対象一覧（ツール版も記録） | 実ブラウザー/OS、polyfill/transpileの有無 |
| Flutter/Dart | pubspec/SDK constraint | pubspec.lock・FVM設定 | SDK版、Android min/target/compile SDK、iOS deployment/SDK |
| PostgreSQL | Docker/CI/infra | image digest/migrations | 実DB版はユーザー提供または許可された読取り |
| CI・OS | workflow matrix/Dockerfile | runner/image | 実ジョブログ/OS/arch |

優先順位は実行>解決>宣言（矛盾があれば両方を見せる）。実行不可ならunknown。lockfileは各refで読み、monorepo/package importerとpeerを区別。同名ライブラリ複数版を混ぜない。CI・本番・開発を別env。対象ブランチで依存変更があればbase/headごとにenvIdを保持。latestの推測は禁止。

## 参照フロー
版検出→API名と対象環境→公式の版付きリファレンス・リリースノート・移行ガイド・タグ固定のソース・言語確定仕様・BCD→適合判定→実装/最小再現と照合。MDNは理解用、規範的仕様と別。Nodeの major-doc はpatchが一致しない場合exactとはしない。公式 docs が版無しの場合は release/tag/changelog/当時のdocで検証。Context7は任意検索支援（providerに送信できるのは公開ライブラリ名、版、一般的APIのみ）。得られたsnippetは公式原文に照合、原文が読めなければ候補扱い。取得日は現地日付、URL/title/section/version/source revision/引用箇所/適用範囲を保存し、対象版と最新の違いを表に。情報不一致は環境・edition・設定・polyfill・versionの差を調べ、解消不能はunknown。

| 適用状態 | 条件 |
|---|---|
| exact | 対象版と資料版一致、設定・実行環境の制約も一致 |
| applicable-range | 公式release/仕様で対象版を含む範囲を確認済み |
| incompatible | 追加/削除/非対応の版根拠あり |
| ambiguous | 資料が版無し/範囲不明/矛盾 |
| unavailable | 取得不可/未導入/権限不可 |

BCDデータは datasetの固定versionを記録し、範囲/numeric比較は正規のbrowser version順を使う。文字列辞書順や removed-1 推論は禁止、flags/partial/複数support statement、ブラウザー派生、対象版なしは未知。利用可能性と動作の正しさは別。2026-12-31に `tools/code-understanding/src/bcd-compat.ts` でローカル互換判定（固定datasetVersion、数値版比較、v1/v2移行、flags/partial/range/removed/derived、優先順位、`correctness: "not-evaluated"`）と `schema/bcd-dataset-v2.schema.json`、`fixtures/bcd/dataset-v1.json` / `dataset-v2.json`、CLI `bin/bcd-compat.ts`、テスト6件を実装した。実BCDデータ・実レンダラとの照合は未実施。

## LSP/Tree-sitter の比較ハーネス（4.3）

2026-12-31に `tools/code-understanding/src/position-encoding.ts`、`src/lsp-adapter.ts`、`src/tree-sitter-adapter.ts`、`src/parser-benchmark.ts`、`fixtures/parsers/benchmark.json`、`bin/parser-compat.ts` を追加し、既存LSPのcapability/positionEncodingとTree-sitter grammar/CSTをローカルfixtureで比較する決定論的ハーネスを実装した。LSPは`definition` / `references` / `documentSymbol` / `callHierarchy`のprovider有無と`positionEncoding`（省略時`utf-16`、クライアント候補との交渉）を正規化し、UTF-8/UTF-16/UTF-32の位置を0-based半開区間のUTF-16 offset・UTF-8 byte offsetへ変換する。Tree-sitterは固定`version`・ABI（13–15）・`fileExtensions`のgrammarを検証し、UTF-8 byteのCST位置を検証して`ERROR`/`missing`を部分結果として扱う。`compareParsers()`はLSP単独・Tree-sitter単独・併用のrecall/precision/accuracyと宣言負荷（`elapsedMs`/`requests`/`responseBytes`/`parseBytes`/`nodesVisited`）を比較する。rootは正規化済み絶対パス、path/locationはNUL・制御文字・root外・別ファイルURIを拒否し、重複claimを除外する。LSPがpartialならcombinedもpartialとし、unavailableモードは`evaluated: false`・指標`null`、unavailableを含むtradeoff差分は`null`とする。LSP 3.17の範囲外clampは行わず厳格に拒否する。`test/parser-compat.test.ts` 8件で検証した（全45件 pass）。ただし実LSPサーバーの起動・実Tree-sitter runtime/grammarの読込は未実施で、負荷はfixture宣言値であり実測性能ではない。LSPは動的呼出しを網羅しないことがあり、Tree-sitterは構文構造だけを扱う。fixtureレベルの比較完了であり、実サーバー/実runtimeでの実測比較は未実施（別途承認後）。

## 外部docsクエリの機械的制約（P2・Context7等）

「公開ライブラリ名だけを送る」を運用上の注意にせず、送信前のvalidatorで強制する。実装され承認されるまでContext7等の外部docs providerを有効にしない。
- **許可フィールドだけの構造化クエリ**: `ExternalDocQuery` は `{provider:"context7", libraryId, version, apiName}` のみ。`libraryId` はローカルに固定した公開library allowlistのID、`version` は公開済みの版、`apiName` は公開API識別子に限定する。自由文の `query`/`prompt`、コード、ログ、URLのクエリ・トークン、内部パス、社内パッケージ名、環境変数はフィールド自体を設けない。
- **送信前ゲート**: JSON Schemaの `additionalProperties:false` と長さ・文字種検査に加え、`libraryId` が公開allowlistに完全一致しなければ失敗させる。allowlist外・検証不能は `unavailable` として送信しない。ソースやログから抽出した文字列をそのまま `libraryId`/`apiName` に自動転記しない。
- **最小化と検証**: リクエストは許可フィールドから `buildExternalDocRequest()` が構築し、テンプレート外の値を混ぜない。送信ログは日時・hash・allowlist ID・版だけを残し、応答snippetは公式原文と照合する。実装テストでは「自由文フィールド」「秘密を含む文字列」「内部パス」「allowlist外ID」を入力し、モックHTTPサーバーへのリクエストが0件であることを確認する。実送信のE2Eは明示承認後だけ行う。
- **失敗時**: validator失敗・allowlist外・権限なし・ネットワーク失敗はいずれも送信せずローカル分析へ戻し、ユーザーへ理由と代替確認方法を表示する。

**ローカルゲートの実装状況（2026-12-31）**: `tools/code-understanding/src/external-doc-query.ts` に `ExternalDocQuery` の完全キー検査・provider固定・文字種/長さ検査・公開allowlist完全一致・`buildExternalDocRequest()`・最小auditログ・明示承認+注入transport時だけ送る `sendExternalDocQuery()` を実装した。`schema/external-doc-query.schema.json`（draft 2020-12、`additionalProperties:false`）と `bin/external-doc-query.ts`（validate/build、送信コマンドなし）を追加し、`test/external-doc-query.test.ts` 6件で自由文・秘密・内部パス・allowlist外を拒否し、モックHTTPサーバーへ拒不承認時0件・承認時4フィールドだけ送ることを確認した。ゲートのCLI（`bin/external-doc-query.ts`）は送信コマンドを持たず、実送信は毎回 `--approve-external` を要求する別CLI（`bin/context7-poc.ts`）とトランスポート（`src/context7-transport.ts`）に分離した。

**実送信PoC（2027-01-01、ユーザー明示承認後）**: `src/context7-transport.ts` と `bin/context7-poc.ts`（毎回 `--approve-external` 必須）を追加し、allowlist fixture `/react/react` / `18.2.0` / `useState` を `GET https://context7.com/api/v2/context` へ送信した。`X-Context7-Benchmark: skip` を常時付与し、ゲート付きCLIでHTTP 200、`version: {requested: "18.2.0", served: "v18.2.0", status: "verified"}`、2スニペットを確認。応答の `codeId` から公式原文 `https://github.com/react/react/blob/v18.2.0/packages/react/README.md` を別途取得し `useState` の記載を確認した。API送信は準備確認2件を含む合計4件で、匿名・APIキー未使用・無料枠。公式のプライバシー文書（`docs/security/data-privacy.mdx`）で `GET /api/v2/context` が `X-Context7-Benchmark: skip` によりベンチマーク匿名保存を回避できること、料金ページで Free 1,000 calls/月・Pro $10/seat/月を確認した。規約本文の正式URLは未確認。詳細は [external-doc-poc.md](external-doc-poc.md)。

## OpenSpec CLIの導入とvalidate

OpenSpec CLIは `@fission-ai/openspec@1.6.0` を固定版として導入した（2026-12-31確認、Node 24.18.0、MIT、engines `>=20.19.0`）。別環境での導入コマンドは `npm install -g @fission-ai/openspec@1.6.0`。プロジェクト初期化（`openspec init`）は行わず、既存の `openspec/changes/integrate-code-understanding/` のみを対象にした。

実行コマンドと結果:

```bash
OPENSPEC_TELEMETRY=0 openspec validate integrate-code-understanding --strict --no-interactive --no-color
# Change 'integrate-code-understanding' is valid (EXIT=0)
```

`--json` でも `valid: true`、`issues: []`、`passed: 1 / failed: 0` を確認した。validateは変更の構文・構造の検査であり、受入条件照合（tasks 5.3）は 5.1 の評価ケース整備後に改めて行う。同じ作業環境で再実行できない場合は未確認として扱う。
