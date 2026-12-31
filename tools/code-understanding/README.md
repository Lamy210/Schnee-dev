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
- 終了コード: `0` はレポート出力（`status` が `complete` / `partial` / `unavailable` を含む）、`1` はコマンドライン引数の誤り

### 出力（JSON）

- `status`: `complete`（要求ファイルをすべて抽出）、`partial`（tsconfig 診断や未抽出ファイルあり）、`unavailable`（依存許可なし・未導入・互換 API なし・tsconfig 不正など）
- `reason`: `dependency-not-allowed` / `dependency-not-found` / `dependency-load-failed` / `compiler-api-incompatible` / `tsconfig-not-found` / `tsconfig-outside-root` / `tsconfig-read-failed` / `tsconfig-parse-failed` / `program-create-failed` / `root-not-found` / `root-not-directory` など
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
- 対象コードは実行しない。`createProgram` は emit せず、parsing/checker のメタデータだけを読む。外部送信・キャッシュ保存・依存インストールはしない
- `--compiler-module` は信頼したローカルの TypeScript モジュールだけを指定する。動的 import はそのモジュールのコードを実行するため、許可した依存に限定する

### テスト

```bash
node --test tools/code-understanding/test/*.test.ts
```

通常テストは TypeScript 非依存の fake compiler module を注入して、依存許可・互換 API チェック・tsconfig・シンボル/型/未解決・診断・source span・部分結果・CLI を検証する。実 TypeScript モジュールでの確認は、信頼できる classic Compiler API 版のパスを環境変数 `SCHNEE_TEST_TS_MODULE` に指定した場合だけ追加で実行する（未指定時はスキップ）。
