# 承認済み隔離実測トレース（4.5、2027-01-01）

2027-01-01 のユーザー明示承認（「4.5 隔離実測traceを承認」）に基づき、対象コードを一時領域の読み取り専用コピーで隔離実行し、**観測・静的・手計算**を照合した記録。対象fixture（`evals/schnee-learn/fixtures/`）は変更せず、実行結果は `expected-chain.md` の採点用期待出力とも分離している。

## 結論

- `evals/schnee-learn/fixtures/chain.ts` の未計装実行は `[ 4, 14 ]`（JSONとして `[4, 14]`）を出力し、手計算・静的期待出力と一致した。
- 計装ミラー `chain-instrumented.mjs` の観測traceは、filter全周回（4:true / 0:false / 7:true）→ `[4,7]`、map（index 0: 4×1=4 / index 1: 7×2=14）→ `[4,14]`、元配列不変 `[4,0,7]` を示し、手計算・静的traceと一致した。
- 境界2ケース（空配列、`[0,-1]`）も手計算どおり `filtered=[]`、`scaled=[]` となり、空配列ではfilter/mapとも呼ばれなかった。
- 隔離プローブでは、一時ディレクトリへの書き込み・root外ファイル読み取り・子プロセス起動が `ERR_ACCESS_DENIED`、ローカルネットワーク接続が `EPERM` で拒否された。実行ごとに一時ディレクトリは削除され、残留なしを確認した。

## 実装と最小権限

- `tools/code-understanding/src/isolated-trace.ts`: `runIsolatedTrace()` と `buildIsolatedCommand()`。
- `tools/code-understanding/bin/isolated-trace.ts`: 承認付きCLI。`--approve-execution` が無い場合はソースを読まず実行せず `approval-required` を返す。結果は常にJSONで、`completed` のみ exit 0、それ以外は exit 1。
- `tools/code-understanding/fixtures/isolated-trace/`: 計装ミラー、隔離プローブ、タイムアウト用 `slow-loop.mjs`（自己終了する3秒ループ）、出力上限用 `large-output.mjs`。
- `tools/code-understanding/test/isolated-trace.test.ts`: 5件（コマンド構築、未承認・不正入力、実測一致、隔離・上限、CLI）。macOSのsandbox-execがない環境では実行依存の2件をスキップし、残り3件を検証する。

隔離条件:

| 項目 | 内容 |
|---|---|
| 承認 | `approveExecution: true` / `--approve-execution` が必須。未承認では読み取り・実行をしない |
| 読み取りrange | `allowedRoot` のrealpath配下の通常ファイルのみ。root外・symlink先root外・ディレクトリ・64 KiB超のソースを拒否 |
| コピー | 新規一時ディレクトリへ `wx` でコピーし、ファイル0444・ディレクトリ0555。元ファイルは変更しない |
| Node権限 | `--permission --allow-fs-read=<一時ディレクトリ>` のみ。書き込み許可なしで、子プロセス・worker・addonは既定で拒否。V8 heap上限 `--max-old-space-size=64` |
| ネットワーク | macOS `/usr/bin/sandbox-exec -p '(version 1)(allow default)(deny network*)'` で拒否。sandbox-execがない環境は実行せず `unavailable`（`network-sandbox-unavailable`） |
| 環境変数 | `HOME`・`TMPDIR`（一時ディレクトリ）、`PATH=/usr/bin:/bin`、`NODE_NO_WARNINGS=1` のみ。secrets・実HOME・実設定は渡さない |
| 上限 | timeout既定5000ms（1–60000ms）、出力既定65536 bytes（1–1048576 bytes、返却値は上限で切り詰め）、heap既定64 MB（16–512 MB） |
| 後始末 | 実行後・例外時に一時ディレクトリをchmod 0700にして削除し、`tempRemoved` を返す |

## 実行コマンド

2027-01-01、Node v24.18.0・macOS（`/usr/bin/sandbox-exec` あり）で実行した。`TMPDIR` は作業用の一時領域を指定した。

```bash
node tools/code-understanding/bin/isolated-trace.ts \
  --source evals/schnee-learn/fixtures/chain.ts \
  --root evals/schnee-learn/fixtures --approve-execution

node tools/code-understanding/bin/isolated-trace.ts \
  --source tools/code-understanding/fixtures/isolated-trace/chain-instrumented.mjs \
  --root tools/code-understanding/fixtures/isolated-trace --approve-execution

node tools/code-understanding/bin/isolated-trace.ts \
  --source tools/code-understanding/fixtures/isolated-trace/isolation-probe.mjs \
  --root tools/code-understanding/fixtures/isolated-trace --approve-execution
```

上限の確認:

```bash
node tools/code-understanding/bin/isolated-trace.ts \
  --source tools/code-understanding/fixtures/isolated-trace/slow-loop.mjs \
  --root tools/code-understanding/fixtures/isolated-trace --approve-execution --timeout-ms 150

node tools/code-understanding/bin/isolated-trace.ts \
  --source tools/code-understanding/fixtures/isolated-trace/large-output.mjs \
  --root tools/code-understanding/fixtures/isolated-trace --approve-execution --max-output-bytes 1024
```

## 実測結果

### 1. 未計装 `chain.ts`

- ソース: sha256 `4d99300dda85d506b52f784e01f1c6ae183df4797530de2f1a1c7c1e562f7eb9`、153 bytes
- `status: "completed"`、`exitCode: 0`、`stderr: ""`、`tempRemoved: true`、実行時間 101ms
- stdout: `[ 4, 14 ]\n`（Node の配列表示。JSONとして `[4,14]` と同値）
- `permissions`: `fsRead: "isolated-temp-only"`, `fsWrite: false`, `childProcess: false`, `workerThreads: false`, `network: "denied-by-sandbox-exec"`

### 2. 計装ミラー `chain-instrumented.mjs`

- ソース: sha256 `a519924c3240368bf3f1bb87a2636705869946de5f4774e14619260f28cab869`、785 bytes
- `status: "completed"`、`exitCode: 0`、`stderr: ""`、`tempRemoved: true`、実行時間 61ms
- 観測trace（stdoutのJSONを要約）:

| ケース | filterの判定 | mapの計算 | filtered | scaled | readingsAfter |
|---|---|---|---|---|---|
| `[4,0,7]` | index 0: 4>0 true / index 1: 0>0 false / index 2: 7>0 true | index 0: 4×1=4 / index 1: 7×2=14 | `[4,7]` | `[4,14]` | `[4,0,7]` |
| `[]` | 呼ばれない | 呼ばれない | `[]` | `[]` | `[]` |
| `[0,-1]` | index 0: 0>0 false / index 1: -1>0 false | 呼ばれない | `[]` | `[]` | `[0,-1]` |

### 3. 隔離プローブ

- ソース: sha256 `9712cb0755bd8fe196ecd277ae5b696f8f3c2769081d7f4c23fb444339781ee5`、1148 bytes
- `status: "completed"`、`exitCode: 0`、`tempRemoved: true`、実行時間 55ms
- stdout: `{"write":"ERR_ACCESS_DENIED","readOutside":"ERR_ACCESS_DENIED","child":"ERR_ACCESS_DENIED","network":"EPERM"}`

### 4. 上限の実測

- timeout: `--timeout-ms 150` で `status: "timeout"`、`signal: "SIGKILL"`、`durationMs: 155`、`tempRemoved: true`
- 出力上限: `--max-output-bytes 1024` で `status: "output-limit"`、`signal: "SIGKILL"`、返却 `stdoutBytes: 1024`（上限で切り詰め）、`tempRemoved: true`
- 実行後、作業用一時領域に `schnee-isolated-trace-*` の残留なし。

## 観測・静的・手計算の照合

| 対象 | 手計算 | 静的（ソース/`expected-chain.md`） | 観測 | 判定 |
|---|---|---|---|---|
| 入力 | `[4,0,7]` | `[4,0,7]` | `[4,0,7]` | 一致 |
| filter | 4:true, 0:false, 7:true → `[4,7]` | filterが全周回してからmap、`[4,7]` | 同順・同結果 | 一致 |
| map | indexはfilter後配列位置、4×1=4, 7×2=14 → `[4,14]` | 同じ | 同じ | 一致 |
| 最終出力 | `[4,14]` | `[4,14]` | `[ 4, 14 ]`（JSON `[4,14]`） | 一致（配列表記の空白差のみ） |
| 元配列 | 変更しない | 変更しない | `readingsAfter: [4,0,7]` | 一致 |
| 空配列 | filter/mapとも呼ばれず `[]` | `[]` | events空、`scaled: []` | 一致 |
| 全要素0以下 | filter false×2、map呼ばれず `[]` | `[]` | 同結果 | 一致 |
| 権限 | 書き込み・外部読み取り・子プロセス・ネットワーク不可 | 実行禁止、隔離・最小権限 | すべて拒否コードを観測 | 一致 |

## 相違・制約・未確認

- 計装ミラーは `chain.ts` の処理を同じ値・同じ順序で再現しイベントを記録する別fixtureであり、未計装 `chain.ts` の行単位V8トレースではない。未計装実行で確認したのは最終出力と終了状態で、内部イベントは計装ミラーからの観測。リポジトリの `chain.ts` は変更していない。
- 出力の配列表記はNodeの `console.log` による空白差があり、値としてはJSON `[4,14]` と一致する。
- 実行時間（101ms/61ms/55ms/155msなど）はこの環境の1回の実測値で、性能比較や再現性のあるベンチマークではない。
- `--max-old-space-size` はV8 heapの上限であり、OS全体のRSSを強制制限するものではない。timeoutは `spawnSync` のkillにより実測155msで終了した。
- ネットワーク遮断はmacOSのsandbox-execによる。Linux等では `unavailable` を返して実行しない（CIのUbuntuでは実行依存2テストがスキップされる）。実測はNode v24.18.0・macOS 1環境のみで、他OS・他Node版は未確認。
- 一時ディレクトリの削除後に元fixtureやGit状態を変更していないことを確認した。DB書き込み・Git fetch/checkout/reset/bisectは行っていない。
