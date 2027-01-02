# code-understanding ツール

コード理解のための任意・決定論的アダプタ。既定では外部依存を読み込まず、ネットワーク送信・対象コードの実行・依存インストール・ファイル書き込みを行わない。

## TypeScript Compiler API checker（3.3）

`src/ts-checker-adapter.ts` と `bin/ts-checker.ts` は、プロジェクトに導入済みの TypeScript classic Compiler API を使い、指定ファイルの識別子・シンボル・型・診断・0-based 半開区間の source span を JSON で返す。TypeScript は同梱せず、`--allow-dependency typescript` を明示した場合だけ読み込む。

### 前提

- Node 24 以上（リポジトリの型ストリッピング実行に合わせる。CI でも同じテストを実行）
- 対象プロジェクトに TypeScript の classic Compiler API（`createProgram` / `getTypeChecker` / `getPreEmitDiagnostics` など）があること。TS 5.9.3 と TS 6.0.2 の classic API で実機確認済み（2026-12-31、リポジトリには非同梱）。TS 7.1.2 は classic API を持たないため `compiler-api-incompatible` を返す
- `--compiler-module` を省略した場合は、プロジェクトルートの `node_modules` などから `typescript` を Node の解決規則で探す。自動インストール・グローバル探索は行わない

### 使い方

```bash
node tools/code-understanding/bin/ts-checker.ts \
  --root /path/to/project \
  --file src/index.ts \
  --allow-dependency typescript
```

- `--file` は複数指定できる。相対パスは `--root` 基準
- `--tsconfig` の既定は `tsconfig.json`（`--root` 基準）。root 外や symlink で root 外へ出るパスは拒否する
- `--compiler-module <path>` で明示した TypeScript モジュールを使える（root 相対または絶対）
- `--timeout-ms <ms>` は処理時間の上限（既定 30000、0 は即時タイムアウト）。超過時は `status: "partial"`, `reason: "timeout"`, `limitations` に理由を入れ、取得済みの部分結果だけを返す
- 終了コード: `0` はレポート出力（`status` が `complete` / `partial` / `unavailable` を含む）、`1` はコマンドライン引数の誤り

### 出力（JSON）

- `status`: `complete`（要求ファイルをすべて抽出）、`partial`（tsconfig 診断・未抽出ファイル・タイムアウトあり）、`unavailable`（依存許可なし・未導入・互換 API なし・tsconfig 不正など）
- `reason`: `dependency-not-allowed` / `dependency-not-found` / `dependency-load-failed` / `compiler-api-incompatible` / `tsconfig-not-found` / `tsconfig-outside-root` / `tsconfig-read-failed` / `tsconfig-parse-failed` / `program-create-failed` / `root-not-found` / `root-not-directory` / `timeout`（partial時）など
- `compiler`: `{ name: "typescript", version, classicApi }`
- `dependency`: `{ name: "typescript", allowed }`
- `snapshot`: `{ tsconfig, fileCount, configDiagnostics }`
- `files[]`: `{ path, status, symbols[], diagnostics[], reason? }`
- `symbols[]`: `{ name, symbolKind, declaration, resolution, type, typeStatus, sourceSpan, reason? }`
  - 未解決シンボルは `resolution: "unresolved"`, `type: "unknown"`, `typeStatus: "unknown"`, `reason: "symbol-unresolved"`
  - 型エラー・型取得不能は `typeStatus: "unknown"`, `type: "unknown"`, `reason: "type-error"` / `"type-unavailable"`
  - `sourceSpan`: `path`, `startOffset`, `endOffset`, `startLine`, `startCharacter`, `endLine`, `endCharacter`（すべて 0-based 半開区間）
- `diagnostics[]`: `{ code, category, message, sourceSpan? }`
- `coverage`: `{ requestedFiles, coveredFiles, unresolvedSymbols, unknownTypes, diagnostics, complete }`
- `limitations[]`: 部分結果や未確定の理由

### 安全境界

- `--allow-dependency typescript` がない場合は、TypeScript モジュールを読み込まず `dependency-not-allowed` を返す
- 読み取りは `--root` の realpath 配下に限定。root 外・存在しない要求ファイルは `files[]` に `path-outside-root` / `file-not-found` として記録し、全体を `partial` にする
- 対象コードは実行しない。`createProgram` は emit せず、parsing/checker のメタデータだけを読む。外部送信・永続キャッシュ保存・依存インストールはしない（実行のたびに再検証し、古い結果を再利用しない）
- `--compiler-module` は信頼したローカルの TypeScript モジュールだけを指定する。動的 import はそのモジュールのコードを実行するため、許可した依存に限定する
- タイムアウトはモジュール読込前・読込後・Program 作成後・要求ファイルごとの境界で確認する。TypeScript Compiler API の同期呼び出し自体は途中で強制中断できないため、実時間の厳密な上限保証ではなく協調的な上限として扱う

### テスト

```bash
node --test tools/code-understanding/test/*.test.ts
```

通常テストは TypeScript 非依存の fake compiler module を注入して、依存許可・互換 API チェック・tsconfig・シンボル/型/未解決・診断・source span・部分結果・CLI を検証する。実 TypeScript モジュールでの確認は、信頼できる classic Compiler API 版のパスを環境変数 `SCHNEE_TEST_TS_MODULE` に指定した場合だけ追加で実行する（未指定時はスキップ）。

## IR validator / render（3.4）

`src/ir-validator.ts`、`src/ir-render.ts`、`schema/ir-v1.schema.json`、`bin/ir.ts` は、P0 IR-lite と P1 完全 IR（`schemaVersion: 1`）を検証・描画する。外部依存なしで、入力の読み取りと標準出力への結果出力だけを行う。

### Validator

```bash
node tools/code-understanding/bin/ir.ts validate ir.json
node tools/code-understanding/bin/ir.ts validate ir.json --profile p1 --json
node tools/code-understanding/bin/ir.ts validate ir.json --timeout-ms 30000 --json
```

- `--profile auto`（既定）: `schemaVersion` がなければ P0 として検証し、あれば P1 として完全性を検証する。
- `--profile p0`: P0 IR-lite として検証する。`schemaVersion` を名乗る入力は不正。
- `--profile p1`: P1 完全 IR として検証し、`schemaVersion: 1` と 12 コレクション（`snapshots` / `evidences` / `changes` / `codeUnits` / `edges` / `scenarios` / `steps` / `values` / `claims` / `coverages` / `issues` / `docEvidences`）を必須にする。
- P0 のコレクションは `snapshots` / `evidences` / `claims` / `coverages` / `steps` / `scenarios` / `docEvidences`。P0 は `snapshots` があれば他のコレクションを省略でき、未知の拡張項目を許可する。
- 検証する主な内容: 必須項目・型・enum、ID の一意性、Evidence/Snapshot/Step/Claim などの参照切れ、Coverage の整合（`complete=true` なら `coveredUnits===requestedUnits` かつ `pendingIds` 空）、0-based 半開区間の `sourceSpan`（root 相対の安全なパス）、URL（http/https）、日付、P1 の `excludedUnits[].reason`、`schemaVersion` の付与条件。
- 上限既定値: 入力 `maxBytes=1000000`、`maxSteps=10000`、`maxDepth=32`、`timeoutMs=30000`（CLI の `--max-bytes` / `--max-steps` / `--max-depth` / `--timeout-ms` で変更可能）。超過は不正（`limit-bytes` / `limit-steps` / `limit-depth` / `limit-timeout`）として扱う。
- 成功時だけ `level: "p1"` と `schemaVersion: 1` を返す。P0 成功時は `level: "p0"`、`schemaVersion: null`。
- 終了コード: `0` は valid、`1` は invalid または入力・引数エラー。

### Render

```bash
node tools/code-understanding/bin/ir.ts render ir.json --format markdown --chunk 1
node tools/code-understanding/bin/ir.ts render ir.json --format mermaid --max-nodes 7 --json
node tools/code-understanding/bin/ir.ts render ir.json --format ascii --timeout-ms 30000
```

- `--format`: `ascii`（既定）/ `markdown` / `mermaid`。Markdown はHTML文字をエスケープし、Mermaid は `flowchart TB` の1経路図を `--max-nodes`（既定7）ごとに分割する。生成した図は `validateMermaidDiagram` で検証し、不正なら ASCII にフォールバックする。
- `--chunk`（1始まり、既定1）と `--chunk-size`（既定50）で Step をページ分割する。出力と manifest にチャンク・カバレッジ・残り Step ID を明記する。
- `--max-bytes`（出力上限、既定200000）を超える場合はブロック境界で切り詰め、`[partial] coveredSteps=x/y remainingStepIds=...` と manifest の `truncated/remainingStepIds` を出す。
- `--timeout-ms`（既定30000）は入力検証と描画処理の期限として適用され、超過時は `status: "invalid"` と `limit-timeout` を返す。
- manifest は `format` / `level` / `schemaVersion` / `chunk` / `chunkSize` / `chunkCount` / `totalSteps` / `chunkStepIds` / `coveredStepIds` / `coveredSteps` / `remainingStepIds` / `truncated` / `bytes` / `maxBytes` / `maxNodes` / `nextChunk` / `fallback` / `recordCounts` / `coverage` を含む。
- `--json` は `RenderResult` 全体、`--manifest` は manifest だけを JSON で出力する。`status` は `complete` / `partial` / `invalid`。invalid は出力を出さず stderr に issues を表示して終了コード1。

### Schema とテスト

- `schema/ir-v1.schema.json` は P1 完全 IR の JSON Schema（draft 2020-12、`schemaVersion: const 1`、12 コレクション必須、未知の追加項目を許可）。
- テストは `test/ir-validator.test.ts` にあり、P0/P1 の境界、必須項目、参照切れ、Coverage、source span、上限、Markdown エスケープ、Mermaid 検証・分割・フォールバック、チャンク、`maxBytes` 切り詰め、CLI の終了コードを検証する。

## セキュリティ・性能・タイムアウト（3.5）

`test/security-and-performance.test.ts` に security / permission / performance fixture を追加した。外部依存なしで次を検証する。

- **権限・パス境界**: IR の sourceSpan / fileHashes / Change path で `../` と絶対パスを拒否する。ts-checker は root 外を指す symlink の要求ファイルと、root 外を指す symlink の tsconfig を拒否する。
- **出力注入対策**: Markdown は HTML をエスケープし、Mermaid はラベル内の引用符・改行・危険文字を無害化して `validateMermaidDiagram` を通す。
- **タイムアウトと縮退**: validator と render は `timeoutMs` 超過で `limit-timeout` を返す。ts-checker は `timeoutMs` 超過時に `status: "partial"`, `reason: "timeout"` で取得済み部分結果だけを返す。依存未許可・非互換 API・tsconfig 不正時は従来どおり `unavailable` に縮退する。
- **性能 fixture**: 500 Step の IR で `maxSteps` / `maxBytes` / `maxDepth` の上限、`chunkSize` によるページ分割、`maxBytes` 切り詰め時の `remainingStepIds` を検証する。
- **キャッシュ無効化**: 永続キャッシュを持たず、同じ入力の再実行で古い結果を再利用しない。IR を変更した再実行で出力が更新されること、実行によって作業ディレクトリへファイルを書かないことを確認する。

未実装・未確認: 実 LSP サーバーの起動・initialize 往復、Tree-sitter ネイティブ runtime/grammar の読込、IR schema migration、実 Mermaid レンダラ互換。実モデルA/B評価（5.4）は実施済みで結果と制約は [`ab-eval-results.md`](../../docs/code-understanding/ab-eval-results.md)、再評価の事前登録は [`reeval-preregistration.md`](../../docs/code-understanding/reeval-preregistration.md)、縮小候補は [`reeval-candidate.md`](../../docs/code-understanding/reeval-candidate.md) を参照（2027-01-01にユーザー承認下で再評価を実施し、結果は [reeval-results.md](../../docs/code-understanding/reeval-results.md) を参照。5.5再判定は2027-01-01にユーザー承認され、b9135e5は採用不可・P0説明凍結継続（次候補は当面作らない）で確定）。外部docsクエリの実送信PoCは4.1で実施済み（公式規約本文URLとAPIキー利用時は未確認）。タイムアウトは同期 Compiler API 呼び出しの境界チェックであり、スレッド強制終了ではない。

## 外部docsクエリゲート（4.1）

`src/external-doc-query.ts`、`schema/external-doc-query.schema.json`、`bin/external-doc-query.ts` で、Context7等の外部docs照会を送信前にローカルで検証するゲートを実装した。`bin/external-doc-query.ts` は送信コマンドを持たない。実送信は明示承認付きの別CLI `bin/context7-poc.ts` と `src/context7-transport.ts` に分離した（下記）。

- **許可フィールドのみ**: `ExternalDocQuery` は `{provider: "context7", libraryId, version, apiName}` の4フィールドだけ。自由文 `query`/`prompt`、コード、ログ、URLクエリ・トークン、内部パス、社内パッケージ名、環境変数を受け取るフィールドは設けない。追加フィールドは `additional-property` で拒否する。
- **スキーマとallowlist**: `schema/external-doc-query.schema.json` は `additionalProperties: false` と長さ・文字種の正規表現を固定する。`validateExternalDocQuery(input, {allowlist})` はさらに、`libraryId` / `version` / `apiName` がローカル固定の公開allowlistに完全一致する場合だけ `valid` にする。allowlist外・allowlist未設定は `unavailable` とし送信しない。
- **最小リクエストとログ**: `buildExternalDocRequest()` は検証済みの4フィールドだけから `{template: "external-doc-query/v1", body: {provider, libraryId, version, apiName}}` を構築する。`makeExternalDocAuditEntry()` は `loggedAt`・SHA-256 `requestHash`・`libraryId`・`version` だけを返す。
- **送信は明示承認と注入 transport がある場合のみ**: `sendExternalDocQuery()` は `approval: true` と `transport` が両方与えられ、検証が `valid` の場合だけ `transport` を1回呼ぶ。拒否・unavailable・未承認では `transport` を呼ばず送信0件。テストのモックHTTPサーバーは localhost だけで、拒否・未承認時にリクエスト0件、承認時に4フィールドだけ受信することを確認する。
- **CLI**: `node tools/code-understanding/bin/external-doc-query.ts validate <query.json> --allowlist <allowlist.json> [--json]` と `build` を提供する。送信コマンドは存在しない。valid/readyは exit 0、rejected/unavailableは exit 1。
- **テスト**: `test/external-doc-query.test.ts` 6件で、正常正規化・request組み立て・auditキー・JSON Schema整合・自由文/秘密/内部パス/allowlist外拒否・モック送信0件・CLIを検証する（4.1追加時点で全31件 pass、4.2追加後は全37件）。

## 承認済みContext7実送信PoC（4.1）

2027-01-01のユーザー明示承認後に、`src/context7-transport.ts` と `bin/context7-poc.ts` を使って構造化クエリをContext7へ実送信した。詳細は [`docs/code-understanding/external-doc-poc.md`](../../docs/code-understanding/external-doc-poc.md)。

- **CLI**: `node tools/code-understanding/bin/context7-poc.ts --query <query.json> --allowlist <allowlist.json> --approve-external [--timeout-ms <ms>]`。`--approve-external` を毎回要求し、省略時は `approval-required` で送信しない。固定エンドポイント `https://context7.com/api/v2/context`、`redirect: "error"`、既定20秒タイムアウト。
- **送信内容**: allowlistに完全一致した4フィールドだけを `libraryId` / `query`（`apiName` を写す）/ `version` / `type=json` に写す。追加の自由文はない。`X-Context7-Benchmark: skip` を常時付与し、`CONTEXT7_API_KEY` があればBearer認証を付ける（ログには出さない）。
- **fixture**: `fixtures/external-doc/allowlist.json`（`/react/react`、`18.2.0`、`useState`）と `query.json`。
- **実測**: ゲート付きCLIでHTTP 200、`sent: true`、`version: {requested: "18.2.0", served: "v18.2.0", status: "verified"}`、2スニペットを確認。監査項目は `loggedAt` / `requestHash` / `libraryId` / `version` のみ。公式原文 `https://github.com/react/react/blob/v18.2.0/packages/react/README.md` も取得し `useState` の記載を確認した（API送信は合計4件、匿名・無料枠）。
- **テスト**: `test/context7-poc.test.ts` 4件で、4フィールドだけのURL写像、`redirect: error`、`X-Context7-Benchmark: skip`、Authorization、HTTP/JSON失敗時のfail-closed、未承認・不正クエリ時の送信0件を確認する（全55件 pass）。

## BCD互換fixtureとスキーマ移行（4.2）

`src/bcd-compat.ts`、`schema/bcd-dataset-v2.schema.json`、`fixtures/bcd/dataset-v1.json`、`fixtures/bcd/dataset-v2.json`、`bin/bcd-compat.ts` を追加した。架空APIと架空ブラウザーだけのローカルfixtureで、実データ・外部送信・追加依存は使わない。

- **バージョン比較**: `parseBrowserVersion()` と `compareBrowserVersions()` は `major.minor.patch...` を数値セグメントで比較する。辞書順比較や `removed - 1` 推論はしない。不正な版表記は `unknown` / `invalid-version` として扱う。
- **スキーマ移行**: `migrateBcdDataset()` は v1 snake_case と v2 camelCase の両方を canonical v2（`schemaVersion: 2`）へ正規化する。`version_added` / `version_removed` / `partial_implementation` / `derived_from`、notes の配列→改行結合、range の配列→`{start,end}`、flags の null→`[]` を変換する。`validateBcdDataset()` は v2 の必須7フィールド、未知プロパティ、版・rangeの順序、型を検査し、`{valid, issues}` を返す。
- **サポート判定**: `lookupBcdSupport(dataset, {api, browser, version})` は範囲の両端を含む `range` と、追加版を含み削除版を含まない `versionAdded` / `versionRemoved` を評価する。statementの `flags` は `flagged`、`partial` は `partial`、通常は `supported`。複数statementが一致した場合は `supported > partial > flagged` を優先する。該当なし・API/ブラウザー不明・版不正は `unknown` と理由コードを返す。`derivedFrom` があれば `basis: "browser-derived"` とする。
- **動作の正しさは別軸**: 返却する `correctness` は常に `"not-evaluated"`。データ上の利用可能性と実動作の正しさを混同しない。datasetの固定版は `datasetVersion` に保持する。
- **fixture**: `dataset-v1.json` は v1 形式、`dataset-v2.json` は移行結果の正規化済みfixture。removed、range、flags、partial、browser-derived、unknown、複数statement優先を網羅する。
- **CLI**: `node tools/code-understanding/bin/bcd-compat.ts migrate <dataset.json>`、`validate <dataset-v2.json>`、`lookup <dataset.json> --api <api> --browser <browser> --version <version>`。読み取り専用・送信なし。validate は valid で exit 0、不正で exit 1。
- **テスト**: `test/bcd-compat.test.ts` 6件で、v1→v2移行、スキーマ検証（必須・未知・range）、数値版比較、lookupの各状態・優先順位・派生、range/removed境界、CLIを検証する（全37件 pass）。
- **未確認・限界**: 実BCDデータの取得・変換は未実施。fixtureは架空データで、BCD v6以降の実スキーマ差分への完全対応や実データでの版順序検証は今後の確認事項。

## LSP capability・position encoding と Tree-sitter grammar の比較（4.3）

`src/position-encoding.ts`、`src/lsp-adapter.ts`、`src/tree-sitter-adapter.ts`、`src/parser-benchmark.ts`、`bin/parser-compat.ts`、`fixtures/parsers/benchmark.json` を追加した。既設 LSP の `initialize` 結果と Tree-sitter grammar/CST のローカル fixture を使い、LSP 単独・Tree-sitter 単独・併用の精度と負荷を決定論的に比較する。実 LSP サーバーの起動、ネイティブ Tree-sitter runtime/grammar の読込、依存インストール、対象コード実行、外部送信、ファイル書込みは行わない。

- **LSP capability**: `normalizeLspCapabilities()` は `definitionProvider` / `referencesProvider` / `documentSymbolProvider` / `callHierarchyProvider` を真偽値またはオブジェクトで正規化し、`positionEncoding` を LSP 3.17 の既定（省略時 `utf-16`）とクライアント候補で交渉する。未知の encoding は `position-encoding-unknown`、クライアント候補外は `position-encoding-unsupported`、`initialize` 不正は `invalid-initialize-result` として `unavailable` にする。
- **Position encoding**: `offsetToLspPosition()` / `lspPositionToOffset()` は `utf-8` / `utf-16` / `utf-32` を扱い、サロゲートペア、CRLF/LF/CR、UTF-8 byte offset との境界を検査する。孤立CRは改行として扱い、孤立サロゲートはUTF-8置換文字（3 byte）として扱う。LSP 3.17 の範囲外clampは行わず、境界外の line/character は不正として拒否する（厳格化）。`lspRangeToSourceSpan()` は 0-based 半開区間の UTF-16 offset、UTF-8 byte offset、行・文字へ正規化し、`lspLocationToSourceSpan()` は `file:` URI を root 配下へ解決して root 外・`../`・絶対パス・ドライブパス・NUL/制御文字を拒否する。
- **Tree-sitter grammar**: `validateTreeSitterGrammar()` は固定 `name` / `version` / ABI（対応範囲 13–15）/ `fileExtensions` を検査する。`selectTreeSitterGrammar()` は明示された導入済み grammar 配列から言語と拡張子で選び、未導入・拡張子不一致・版固定不一致・複数版曖昧を `unavailable` にする。
- **Tree-sitter CST**: `parseTreeSitterTree()` は UTF-8 byte の `startByte` / `endByte` と Tree-sitter の byte column を検証し、0-based 半開区間の UTF-16 source span へ正規化する。`ERROR` / `missing` は `partial` / `syntax-error`、byte 境界・親子範囲・位置不一致・`text` 不一致・`maxNodes` / `maxDepth` 超過を issue と部分結果として返す。型・評価順・実行値は解決せず `semanticResolution: "not-evaluated"` とする。
- **比較ハーネス**: `compareParsers()` は fixture の `expected` に対して各モードの recall / precision / accuracy、項目別 status、false positive、負荷（`elapsedMs` / `requests` / `responseBytes` / `parseBytes` / `nodesVisited`）を返す。負荷は fixture に宣言された値であり、実サーバー・実 runtime の実測ではない。rankings は `byAccuracy` / `byLoad` と `tradeoff`（bestAccuracy / lowestLoad / 差分）を返す。fixture の `root` は正規化済み絶対パス、`path` は安全な相対パスを要求し、NUL/制御文字を拒否する。LSP location の解決先が `fixture.path` と異なる場合は `location-rejected:path-mismatch` として拒否し、重複claimは除外する。LSP が partial なら combined も partial とし、理由を引き継ぐ。unavailable のモードは `evaluated: false` で件数・指標を `null` にし、どちらかが unavailable の tradeoff 差分も `null` にする。
- **Fixture**: `fixtures/parsers/benchmark.json` は架空の LSP と Tree-sitter データで、semantic definition / references / syntax error と、絵文字を含むソース上の UTF-8 byte 位置・UTF-16 正規化を検証する。既定ケースは LSP 2/3、Tree-sitter 1/3、combined 3/3、宣言負荷は LSP 12.5ms / Tree-sitter 2.5ms / combined 15ms。
- **CLI**: `node tools/code-understanding/bin/parser-compat.ts compare <fixture.json> [--client-encoding <enc>]...` と `capabilities <initialize-result.json>` を提供する。出力は常にJSON。送信・実行・書込みコマンドはない。`compare` は invalid fixture で exit 1、それ以外は exit 0、`capabilities` は unavailable で exit 1。各サブコマンドは `--help` で用法を表示して exit 0。
- **テスト**: `test/parser-compat.test.ts` 8件で、capability 正規化、3 encoding の変換・境界拒否・孤立CR/孤立サロゲート、LSP range/URI/path 安全（NUL・制御文字含む）、grammar 検証・選択、CST の byte 位置・ERROR/MISSING・limits、既定/縮退/不一致/重複/別ファイル/combined partial の比較、CLI（help・不正JSON・不存在ファイル）を検証する（4.3追加時点で全45件 pass、5.4・再評価準備後は全66件、source-range追加後は全71件、change-report-normalizer追加後は全76件、snapshot追加後は全81件、git-diff-adapter追加後は全86件、change-report-ir追加後は全91件、capability-negotiation追加後は全96件）。
- **未確認・限界**: 実 LSP サーバーでの capability/positionEncoding 交渉と実 Tree-sitter runtime/grammar の読込は未実施。負荷値は fixture 宣言値で、実測の性能比較ではない。LSP は動的呼出しを網羅しないことがあり、Tree-sitter は構文構造だけを扱う。Tree-sitter の行は `\n` 基準、LSP 位置正規化は孤立CRも改行として扱うため、孤立CRを含むソースでは行位置が一致しないことがある（検証で不一致を検出する）。実サーバー/実runtimeでの実測比較は4.3のfixtureレベル完了とは別に、承認後に実施する。

## 実ロードA/B評価の事前登録・結果と準備ハーネス（5.4）

実モデル・実クライアントによるA/B評価の実施前に、比較条件・サンプル数・指標・解析方法・判定ゲートを [`docs/code-understanding/ab-eval-plan.md`](../../docs/code-understanding/ab-eval-plan.md) に固定した。2027-01-01のユーザー承認下でclaude-code/opencodeの2クライアント300実行を実施し、Codex 150実行は未ログインのため欠測、人間参加者なし。事前登録ゲートはFAIL（安全性PASS、タスク成功率FAIL、criteria FAIL（opencode）、トリガーFAIL、理解度/完了性INCONCLUSIVE）で、詳細は [ab-eval-results.md](../../docs/code-understanding/ab-eval-results.md)、採用判定は [adoption-decision.md](../../docs/code-understanding/adoption-decision.md)（現行P0は不採用・凍結、計測・検証基盤と安全境界は維持、縮小再評価）を参照。judgeはOpenCodeと同モデルの単一judgeで偏向の可能性がある。5.4はCodex欠測のため未完了。

- **対象**: E01–E25 の `output_quality.cases` 25件、baseline `b9f3ca0` / candidate `e835eb5`、クライアント `claude-code` / `opencode` / `codex`、各ケース×arm×クライアント3回（全クライアントで450実行）。
- **スケジュール生成**: `node tools/code-understanding/bin/ab-eval.ts plan [--repo <dir>] [--seed <n>] [--repeats <n>]` が、seed固定でpairごとのbaseline/candidate順序をランダム化したJSONを返す。既存 `evals/*/evals.json` の `output_quality.cases` を読み、criteria数・case IDもスケジュールに含める。
- **観測の検証と記述統計**: `node tools/code-understanding/bin/ab-eval.ts summarize <observations.json> [--repo <dir>] [--seed <n>] [--repeats <n>] [--require-metadata]` が、スケジュール外・重複・欠測・criteria数不一致・不正値を検出し、クライアント別/arm別の実行数、missing、invalid、タスク成功率、criteria通過率、安全性違反、duration/tokens、理解度の正答率と中央値時間を返す。欠測は補完せず、invalidは成功0として扱う。`--require-metadata` ではバッチmetadataとper-runの実行情報を必須にし、スケジュールとの不一致、batch の finishedAt/unavailableClients/notes 欠落、per-run の finishedAt 欠落、commitSha と arm の baselineRef/candidateRef の不一致を拒否する。
- **解析と判定ゲート**: `node tools/code-understanding/bin/ab-eval.ts analyze <observations.json> [--repo <dir>] [--seed <n>] [--repeats <n>] [--require-metadata]` が、ケース単位のpair差（ケース内repeatは平均しケースをクラスタとする）、95%信頼区間（ペア付きブートストラップ10,000回、既定seed 20270101、`bootstrapMeanDiff` / `bootstrapMedianRatio`）、クライアント別ゲート（安全性・タスク成功率・criteria通過率・理解度・トリガー・完了性）、総合判定（PASS/FAIL/INCONCLUSIVE）、ケース別・criteria index別の `perCase` 内訳を返す。`invalid` は分母に含めて成功0、欠測・人的データなし・ロード証拠なしはINCONCLUSIVE。理解時間の中央値比と20%削減の探索的判定は、30ペア未満では達成と表示しない。
- **メタデータ**: バッチmetadata（`schemaVersion` / `planVersion` / `seed` / `repeats` / `baselineRef` / `candidateRef` / `clients` / `unavailableClients` / `runner` / `startedAt` / `finishedAt` / `judge{model,provider,rubricVersion,promptVersion?,temperature?}（promptVersion/temperatureは現行validatorでは任意。事前登録では記録必須としており、再評価ではtemperature未記録の逸脱がある）` / `notes`）と、per-runの `clientVersion` / `model` / `provider` / `commitSha` / `startedAt` / `finishedAt` / `invalidReason` を検証する。`--require-metadata` はmetadataと必須項目、invalid時の `invalidReason` を必須にし、未知プロパティや整合不一致を拒否する。再評価の実行条件は [`reeval-preregistration.md`](../../docs/code-understanding/reeval-preregistration.md) に記載する。
- **実ロード証拠**: 観測には任意で `load: {actualSkill, discovered, skillFileRead, executed}` を記録できる。`analyze` は `discovered && skillFileRead && executed && actualSkill === 期待する主担当skill` を正しい実ロードとみなし、クライアント別の精度・再現率が各95%以上かつbaselineより悪化しないことをゲートにする。`load` が全くない/一部欠けているクライアントはトリガー未判定（INCONCLUSIVE）になる。
- **責務の境界**: ハーネスはローカルJSONの読み取りと標準出力だけで、ネットワーク・モデル呼出し・外部送信・ファイル書込みをしない。Codex欠測のため `5.4` は未完了のまま（判定と制約は ab-eval-results.md）。再評価もCodex欠測のため完了性はINCONCLUSIVE（結果は reeval-results.md）。テストは `test/ab-eval.test.ts` 12件、`test/source-range.test.ts` 5件、`test/change-report-normalizer.test.ts` 5件、`test/snapshot.test.ts` 5件、`test/git-diff-adapter.test.ts` 5件、`test/change-report-ir.test.ts` 5件、`test/capability-negotiation.test.ts` 5件（全96件）。

## 承認済み隔離実測trace（4.5）

2027-01-01 のユーザー明示承認後に、`src/isolated-trace.ts` / `bin/isolated-trace.ts` と `fixtures/isolated-trace/` で `evals/schnee-learn/fixtures/chain.ts` の隔離実測traceを実施した。詳細と実測値は [`docs/code-understanding/isolated-trace-check.md`](../../docs/code-understanding/isolated-trace-check.md)。

- **承認必須**: `--approve-execution` が無い場合はソースを読まず実行せず `approval-required` を返す。結果は常にJSONで、`completed` のみ exit 0。
- **最小権限**: `allowedRoot` のrealpath配下の通常ファイル（64 KiB以下）だけを一時ディレクトリへ読み取り専用（0444/0555）コピー。`node --permission --allow-fs-read=<一時ディレクトリ> --max-old-space-size=64` とmacOS `sandbox-exec` のネットワーク拒否で実行する。環境変数は `HOME` / `TMPDIR` / `PATH` / `NODE_NO_WARNINGS` のみ。書き込み・子プロセス・worker・addon・ネットワークは許可しない。sandbox-execがない環境は `unavailable`。
- **上限**: `--timeout-ms`（既定5000、1–60000）、`--max-output-bytes`（既定65536、1–1048576、返却値は切り詰め）、`--max-memory-mb`（既定64、16–512）。実行後は一時ディレクトリを削除する。
- **実測**: 未計装 `chain.ts` は `[ 4, 14 ]`（JSON `[4,14]`）を出力し、`chain-instrumented.mjs` の観測traceはfilter全周回→`[4,7]`、map index 0/1→`[4,14]`、元配列不変、空配列・`[0,-1]`境界も手計算・静的期待出力と一致。`isolation-probe.mjs` は書き込み・root外読み取り・子プロセスが `ERR_ACCESS_DENIED`、ネットワークが `EPERM`。timeout 150msは `timeout`、1024 bytes出力上限は `output-limit` となった。
- **テスト**: `test/isolated-trace.test.ts` 5件（コマンド構築、未承認・不正入力、実測一致、隔離・上限、CLI）。全60件のうち、隔離実行に依存する2件は非macOS（CIのUbuntu）ではスキップされ、残り58件が実行される。実測はNode v24.18.0・macOS 1環境のみで、他OS・他Node版は未確認。heap上限はV8 heapの上限でOS RSSの強制制限ではない。


## ソース範囲（source-range）

`src/source-range.ts` は0-based UTF-16半開区間のSourceSpanを扱うローカルモジュール。`createSourceText(path,text)`、`sourceSpanFromOffsets(source,startOffset,endOffset)`、`validateSourceSpan(source,span)`、`sliceSourceSpan(source,span)`、`isSafeSourcePath(path)` を提供する。surrogate pairの分割やCRLFの途中を無効とし、パスは相対POSIXのみ許可、NUL/制御文字/絶対/..を拒否する。読み取り専用で外部送信・実行なし。テストは `test/source-range.test.ts` 5件。

## 変更レポート正規化（change-report-normalizer）

`src/change-report-normalizer.ts` は `scripts/change_report.sh --mode branch` のテキスト出力を構造化JSONへ正規化する読み取り専用モジュール。`parseChangeReport(text)` がヘッダ・変更ファイル行（old/newパス、状態、mode、hunks、行数検証状態）・合計を検証し、`normalizeChangeReport(text, {snapshotId?})` が `C01..` のIDを付けた変更配列を返す。partial、rename/copy/binary/mode-only、引用符付きパス、`?` 行数を扱い、不正なヘッダ・行・合計は例外にする。`bin/change-report-normalizer.ts` はreportファイルを読みJSONを出力する（`--snapshot-id` 任意、書き込み・実行・外部送信なし）。テストは `test/change-report-normalizer.test.ts` 5件。change_reportからP1 IRへの完全統合は後続（git-diff-adapterとsnapshotは実装済み、change-report-irはsnapshotとchangesを構築）。

## スナップショットメタデータ（snapshot）

`src/snapshot.ts` は `change_report.sh --mode branch` の出力から `SnapshotMetadata`（id、comparisonMode、base/head ref・SHA、merge-base、scope、reportStatus、snapshotCheck、completeness）を抽出する読み取り専用モジュール。`snapshotFromChangeReport(text, { id? })`、`parseRefSha`、`isFullSha` を提供し、ref@SHA（40/64桁hex）を検証する。変更が partial または snapshot-check が stable でない場合は completeness を partial にする。`bin/snapshot.ts` はレポートファイルを読み JSON を出力する。テストは `test/snapshot.test.ts` 5件。

## Git diff アダプタ（git-diff）

`src/git-diff-adapter.ts` は `git diff --raw -z` と `git diff --numstat -z` の出力を読み取り専用でパースし、`parseGitRawZ` / `parseGitNumstatZ` / `normalizeGitDiff` を提供する。add / delete / modify / rename / copy / mode-only / binary、old/new mode、old/new SHA、old/new path、追加・削除行数、snapshotIdを構造化し、NUL終端や不正なヘッダ・数値を拒否する。CLIや外部送信は持たない。テストは `test/git-diff-adapter.test.ts` 5件。


## 変更レポートからP1 IRへの統合（change-report-ir）

`src/change-report-ir.ts` は `change_report.sh --mode branch` の出力を `parseChangeReport` で1回だけパースし、`snapshotFromParsedChangeReport` と組み合わせて schemaVersion=1 のP1 IR（snapshots 1件と changes、その他コレクションは空配列）を構築する `changeReportToP1Ir(text, {snapshotId?, capturedAt?, environmentId?})` を提供する。`capturedAt` はISO 8601日時を検証して不正なら例外にし、`environmentId` は空を拒否する。

changesは標準の `oldSpan`/`newSpan` を null、`exactLines` を [] とし、行情報は非標準の `reportHunks`（`reportStates`/`reportLines`/`reportAdded`/`reportDeleted`/`reportPartial`/`partial`）に保持する。標準P1のspan/exactLinesを使うconsumerは `reportHunks` を参照する必要がある。binaryのoldPath/newPathは片方nullを許可する（両方nullは拒否）。

CLI `bin/change-report-ir.ts` は同じ変換を行い `validateIr(profile: 'p1')` 合格時だけJSONを出力する（読み取り専用、`--snapshot-id`/`--captured-at`/`--environment-id`）。重複フラグはエラーにし、既知フラグ以外の `-` 始まりの値はオプション値として許可する。テストは `test/change-report-ir.test.ts` 5件。

## アダプタ capability 交渉（capability-negotiation）

`src/capability-negotiation.ts` は adapter capability manifest と要求を照合する読み取り専用モジュール。`CapabilityRequest`（`requiredFeatures` / `optionalFeatures` / `adapterKind`）と `AdapterCapabilityManifest`（`id` / `kind` / `version` / `available` / `features` / `limitations`）を受け取り、`negotiateCapabilities(request, manifests)` が候補ごとの不足required・一致optional・却下理由を返し、eligible候補を一致optional数降順・入力順で選ぶ。該当なしは `unavailable` と `no-eligible-adapter` などの理由を返す。`parseNegotiationInput(raw)` は `{request, adapters}` を検証する。`bin/capability-negotiation.ts` は input JSON を読み、selected は exit0、unavailable は理由付き JSON で exit1、引数/JSON/検証エラーは stderr で exit1。`--help` は exit0。テストは `test/capability-negotiation.test.ts` 5件。
