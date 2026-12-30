# セッション時間分析（session analytics）設計メモ

最終更新: 2026-12-31

ローカル優先でセッションのメタデータイベントを集め、elapsed（観測区間の UNION）・内訳・ボトルネック・推定原因・反実仮想を Markdown / JSON で出す仕組み。実装は `tools/session-analytics/`、薄いラッパーは `scripts/session_analytics.sh`。ネットワーク送信は一切しない。プロンプト本文・ツール入力引数・ファイル内容は保存しない。

対象外: 個人の評価・責任追及、会話本文の保存、クラウド集計、実ホストでの自動テスト。Claude Code は実機確認（2026-12-31: 実 CLI 2.1.357・一時 settings/DB で 12 hook イベント・契約 14 種別を確認。StopFailure / Interrupt は対話 TUI で確認し、`-p` では未発火を観測。非同期フックの取りこぼしは測定範囲で 0 件、予算超過時の `turn.end` 欠落は既知の制約。詳細: [docs/session-analytics-live-check.md](session-analytics-live-check.md)）。OpenCode は一部実機確認（v2.3.2 でプラグインロード・契約 11 種別を確認。`serve` では `session.created`、`--standalone run` では `session.start` を推定補完、skill はツールフックから生成。グローバル設定・自動検出・複数プロジェクトの location と start 二重記録防止も確認）、Codex は未検証（後述）。

## 1. 構成

```
scripts/session_analytics.sh            # CLI ラッパー（node で TS を直接実行）
tools/session-analytics/
  bin/session-analytics.ts              # CLI 本体
  bin/hook-recorder.ts                  # Claude Code hooks 用レコーダー（stdin JSON → イベント）
  src/contract.ts                       # 契約 v1 の検証・秘密情報の伏字・フィールド allowlist
  src/config.ts                         # DB パス・無効化・リポジトリ除外
  src/storage.ts                        # SQLite・JSONL ingest・同期位置・隔離・purge/export
  src/recorder.ts                       # hook payload → 契約イベント変換・spool/SQLite 書き込み
  src/hooks.ts                          # settings.json の install/uninstall/diff/backup
  src/report.ts                         # UNION 集計・カテゴリ分割・レポート（md/json）
  test/*.test.ts                        # node --test（外部依存なし）
  adapters/                             # Codex / OpenCode 用の分離アダプター（Claude Code 本線とは別）
  fixtures/fictional-events.jsonl       # 架空イベントログ（実データなし）
  fixtures/hook-payloads/*.json         # 架空の Claude Code hook 入力
  fixtures/expected-report*.md          # 期待レポート（fictional）
  README.md                             # 使い方・プライバシー・未検証事項
```

## 2. イベント契約 v1

JSONL の1行 = 1イベント。SQLite に保存するときも同じフィールドだけを保存する（未知の追加フィールドは破棄する）。

### 必須フィールド

| フィールド | 型 | 内容 |
|---|---|---|
| `schemaVersion` | `1` | 契約バージョン。1 以外は隔離（quarantine）し、処理を落とさない |
| `eventId` | string | 重複排除用の安定 ID（SQLite の主キー、`INSERT OR IGNORE`） |
| `ts` | string | ISO 8601。保存時に UTC の ISO 文字列へ正規化 |
| `sessionId` | string | セッション ID |
| `cli` | string | 例: `claude-code` |
| `cliVersion` | string | 不明なら `unknown`（0 扱いしない） |
| `type` | string | 下記のイベント種別 |
| `confidence` | `measured` / `estimated` / `unknown` | そのイベントの信頼度 |

### 任意フィールド

`taskId?`, `turnId?`, `repo?`, `branch?`, `commit?`, `tool?`, `skill?`, `result?`, `durationMs?`, `errorClass?`, `evidenceRef?`。

追加の任意メタデータ（v1 の後方互換な追加。本文は持たない）: `agentId?`, `agentType?`, `tokens?`, `costUsd?`。

- `durationMs` は 0 以上の有限数。**不明なときは入れない**（0 にしない）。
- `repo` はレコーダーでは `cwd` の basename だけを保存する（フルパスは保存しない）。
- `tokens` / `costUsd` はイベントに存在するときだけ集計し、なければレポートは「不明」と表示する。公式 Claude Code hooks の入力には含まれない。

### イベント種別（`type`）

| 種別 | 意味 | 主な発生元 |
|---|---|---|
| `session.start` / `session.end` | セッション開始・終了 | `SessionStart` / `SessionEnd` |
| `user.prompt` | ユーザー入力があったこと（本文は保存しない） | `UserPromptSubmit` |
| `turn.start` / `turn.end` | ターン開始・終了（`result`: completed / error / interrupted） | `UserPromptSubmit` と `Stop` / `StopFailure` / `Interrupt` |
| `agent.start` / `agent.end` | サブエージェント等の開始・終了（`agentId`, `agentType`） | `SubagentStart` / `SubagentStop` |
| `tool.start` / `tool.end` / `tool.failure` | ツール呼び出し（引数・出力は保存しない） | `PreToolUse` / `PostToolUse` / `PostToolUseFailure` |
| `skill.invoke` | **実際のスキル発動**（Skill ツール呼び出し）。提案ではない | `PreToolUse`（`tool_name: "Skill"`） |
| `skill.executed` | スキル実行の完了・失敗。`skill.invoke` とは別種別 | `PostToolUse` / `PostToolUseFailure`（Skill） |
| `proposal.shown` | スキル提案の表示・却下（`result` に proposed/accepted/rejected 等）。**発動に数えない** | 他ホストからの JSONL 取り込みのみ（Claude Code hooks では未観測） |
| `hook.failure` | hook 失敗の記録（`errorClass`, `durationMs?`） | 他ホストからの JSONL 取り込みのみ（レコーダー内部エラーは `errors.log`） |
| `test.result` | テスト結果（`result`: passed / failed）。ツール結果からの推定を含む | Bash のテストコマンド判定（`confidence: estimated`） |
| `task.end` | タスク完了 | `TaskCompleted` |
| `estimate.set` | 見積もり時間（`durationMs` を見積もり値として使う。`confidence: estimated`） | JSONL 取り込み（見積もり比較用） |

提案（`proposal.shown`）→ 発動（`skill.invoke`）→ 実行完了（`skill.executed`）は別種別。提案イベントを `skill.invoke` として記録・集計することはない。

### 伏字（redaction）

保存前に全文字列フィールドへ適用する（`src/contract.ts`）:

- 秘密鍵ブロック、`sk-...` / `sk-ant-...`、`ghp_...` / `github_pat_...`、`AKIA...`、`xox...`、`sk_live_...`、`AIza...`、JWT、`Bearer ...`、`password|secret|token|api_key|authorization` の代入らしき文字列 → `[REDACTED...]`。
- 改行・制御文字は空白に置換し、フィールド長を切り詰める（メタデータのみのため）。

## 3. 保存・取り込み・削除

- 既定 DB: `$HOME/.local/share/schnee-dev/session-analytics/events.sqlite`。
- 上書き: `--db <path>` または環境変数 `SCHNEE_ANALYTICS_DB`。spool・設定・エラーログは DB と同じディレクトリに置く。
- テーブル: `events`（主キー `event_id`）、`quarantine`、`sync_state`、`meta`。WAL + `busy_timeout=3000` + `secure_delete=ON`。
- 値が必要な CLI フラグ（`--db`, `--settings`, `--format`, `--before`, `--session`, `--out`）は空文字・値なしを **exit 1** で拒否する。`--settings ''` / `--db=` のような指定が既定の `~/.claude/settings.json` や既定 DB にフォールバックすることはない。例外は文書化済みの `report --session`（値なし = 最新セッション）のみ。
- `ingest <file|->`:
  - 同一 `eventId` は `INSERT OR IGNORE` で無視し、`duplicates` に数える（冪等）。
  - 壊れた JSON 行・空行（空白のみの行を含む）はスキップして `badLines` に数える（落ちない）。stdin/text とファイル取り込みで同じ規則（末尾の改行は最終行の終端であり空行を1行増やさない）。
  - `schemaVersion !== 1` や契約違反・未知種別は `quarantine` に保存して `quarantined` に数える。隔離には理由・schemaVersion・許可したメタデータだけの伏字済み要約を残し、本文や引数は残さない。同じ `(source, reason, raw 要約)` の再取り込みは隔離行を重複させない。
  - ファイル取り込みは `sync_state` に path / inode / size / offset / 累計件数を記録する。前回の offset から増分だけ読む。末尾の改行で終わっていない部分行は「途中行」として数え（当回の `badLines` と `partialTrailing=skipped`）、offset を進めずに次回取り込みへ回す（クラッシュ・追記中の部分行に耐える）。途中行は後で再試行されるため **累計の `sync_state.lines_total` / `lines_bad` には加算しない**。
  - 取り込み時に `repo` が除外対象なら保存しない（`excluded` に数える）。
- `purge --before <ISO8601>` / `--session <id>` / `--all`。`--all` は `events`・`quarantine`・`sync_state` を全削除する。誤って全削除しないよう、いずれかの指定が必須。削除件数があるときは `secure_delete` に加えて `VACUUM` と `PRAGMA wal_checkpoint(TRUNCATE)` を実行し、削除した内容が WAL・メインファイルに残らないようスクラブする（ベストエフォート）。
- `export [--out <file>]`: 保存イベントを契約 v1 の JSONL として出力（`--out` なしは stdout）。
- `config.json`（DB と同じディレクトリ）:
  ```json
  { "disabled": false, "excludedRepos": ["my-secret-repo", "/abs/path/to/repo"] }
  ```
  - 総合無効化: `disabled: true` または環境変数 `SCHNEE_ANALYTICS_DISABLED=1`。レコーダーは何も書かず、CLI `ingest` もスキップする（既存データの report/export/purge は動く）。
  - リポジトリ除外: `excludedRepos` にリポジトリ名（basename）または絶対パス（prefix）。レコーダーは `cwd` で判定し、ingest はイベントの `repo` で判定する。

## 4. Claude Code hook アダプター

### 根拠にした公式ドキュメント

- https://code.claude.com/docs/en/hooks （2026-12-24 取得）
- https://code.claude.com/docs/en/tools-reference （2026-12-24 取得。`Skill` ツールの存在確認）
- https://code.claude.com/docs/en/skills （2026-12-24 取得）

イベント名・入力フィールドは上記 hooks reference の記載だけを使った（推測でイベント名を作っていない）。

### 導入するイベントと変換

| Claude Code hook（公式記載） | レコーダーが作るイベント | 主に読む入力フィールド |
|---|---|---|
| `SessionStart` | `session.start` | `session_id`, `source`, `cwd` |
| `SessionEnd` | `session.end` | `session_id`, `reason`, `cwd` |
| `UserPromptSubmit` | `user.prompt` と `turn.start` | `session_id`, `prompt_id`, `cwd`（`prompt` は読まない・保存しない） |
| `Stop` | `turn.end`（completed） | `session_id`, `prompt_id`, `cwd` |
| `StopFailure` | `turn.end`（error、`errorClass` は `error` の許可リスト） | `session_id`, `prompt_id`, `error` |
| `Interrupt` | `turn.end`（interrupted、`errorClass: interrupt:<source>`） | `session_id`, `prompt_id`, `source`, `reason` |
| `PreToolUse` | Skill なら `skill.invoke`、それ以外は `tool.start` | `session_id`, `prompt_id`, `tool_name`, `tool_input.skill`（Skill のときだけ）, `tool_use_id`, `cwd`, `agent_id`, `agent_type` |
| `PostToolUse` | Skill なら `skill.executed`、それ以外は `tool.end`。テストコマンド判定時は `test.result` も | 同上 + `duration_ms`, `tool_input.command`（Bash のテスト判定のみ、保存しない）, `tool_response`（失敗判定の真偽のみ） |
| `PostToolUseFailure` | Skill なら `skill.executed`(failed)、それ以外は `tool.failure`。テスト判定時は `test.result`(failed) も | 同上（`error` 本文は保存しない） |
| `SubagentStart` | `agent.start` | `session_id`, `agent_id`, `agent_type` |
| `SubagentStop` | `agent.end` | `session_id`, `agent_id`, `agent_type`（`last_assistant_message` は読まない） |
| `TaskCompleted` | `task.end` | `session_id`, `task_id`（`task_subject` 等は読まない） |

- matcher: `PreToolUse` / `PostToolUse` / `PostToolUseFailure` は公式の全ツール一致 `"*"`。matcher 非対応のイベント（`UserPromptSubmit` / `Stop` / `TaskCompleted` 等）は matcher を付けない。`StopFailure` / `Interrupt` 等は matcher なし（全件）。
- handler: `{ "type": "command", "command": "node '<repo>/tools/session-analytics/bin/hook-recorder.ts' --tag schnee-session-analytics", "timeout": 5, "async": <bool> }`。`Stop` / `StopFailure` / `Interrupt` は終了時の取りこぼしを防ぐため `async: false`（同期）、それ以外は `async: true`。`--tag` がこのツールの目印。
- `duration_ms` が hook 入力にあるときだけ `durationMs` を入れる。無いときは `durationMs` を省略し（0 にしない）、解析側で `tool.start`→`tool.end` や `skill.invoke`→`skill.executed` の境界から区間を計算する。
- `cliVersion` は hook 入力に無いため、環境変数 `SCHNEE_ANALYTICS_CLI_VERSION` があればそれ、無ければ `unknown`。
- `ts` はレコーダー実行時刻（ISO 8601）。hook 入力に公式のタイムスタンプフィールドは無い。
- レコーダーは必ず exit 0。stdout/stderr に何も書かない。まず DB ディレクトリの `incoming.jsonl` に1行追記し、次に SQLite へ `INSERT OR IGNORE` する。SQLite 失敗時は JSONL spool を残して `errors.log` に伏字済みの短いエラーを追記し、処理を継続する（後で `ingest <data-dir>/incoming.jsonl` で再取り込み可能）。
- `eventId` は `session_id` + hook 名 + 種別 + 識別子（`tool_use_id` / `task_id` / `prompt_id`、無ければ時刻）の SHA-256 先頭。同じ `tool_use_id` の再送は同じ ID になり重複排除される。

### 観測できないもの・生成しないもの

- **スキル提案の表示・却下**: 公式 hooks 一覧に「スキル提案が表示された」ことを示すイベントは無い。`UserPromptExpansion` はスラッシュコマンド等の展開、`PreSkillShellCommand` はスキル読み込み時の注入シェルコマンド前フックであり、提案表示ではない。したがってレコーダーは `proposal.shown` を生成しない。提案・却下は JSONL 取り込みで他ホストから供給された場合だけ集計する（発動には数えない）。
- **hook 失敗イベント**: 公式 hook 入力に「hook が失敗した」ことを通知する種別は無い。レコーダー自身の失敗は `errors.log` に記録し、`hook.failure` イベントは生成しない。`hook.failure` は他ホストが報告する場合の契約種別として取り込み可能。
- **実スキル発動と実行**: `Skill` ツールの `PreToolUse` を `skill.invoke`、`PostToolUse` / `PostToolUseFailure` を `skill.executed` として記録する。Skill ツールは権限確認で承認待ちになることがあるが、`PreToolUse` 時点の発動要求を `skill.invoke` とし、結果は `skill.executed` を見る。
- **tokens / costUsd**: 公式 hook 入力に無いためレコーダーは作らない。レポートでは「不明」。
- **テスト成否**: `Bash` のコマンド文字列をメモリ上でテスト実行パターン（`npm test` / `node --test` / `pytest` / `go test` / `cargo test` / `vitest` / `jest` / `scripts/check_*.sh` 等）に照合し、`PostToolUse` / `PostToolUseFailure` と `tool_response` の失敗らしさから判定するヒューリスティック。`confidence: estimated` とし、コマンドや出力本文は保存しない。PostToolUseFailure は公式に「ツール失敗後」なので failed とする。
- 実ホストでの発火・実セッション取り込み: Claude Code は実機確認（2026-12-31: 実 CLI 2.1.357・一時 settings/DB で 12 hook イベント・契約 14 種別を確認。StopFailure / Interrupt は対話 TUI で確認し、`-p` 実行では発火せず `turn.end` が無かった。非同期フックの取りこぼしは 20/30 Read 連続、3 セッション同時、68.8 秒セッションの測定範囲で 0 件。予算超過時は `SessionEnd(reason=other)` のみで `turn.end` 欠落を再現し、フックから理由を判別できないため推定 `turn.end` は生成しない。詳細: [docs/session-analytics-live-check.md](session-analytics-live-check.md)）。

## 5. 他ホストのイベントアダプター（Codex / OpenCode）

Claude Code アダプター（`src/recorder.ts` / `bin/hook-recorder.ts` / `src/hooks.ts`）の動作は変更せず、別ホスト向けのアダプターを `tools/session-analytics/adapters/` に分離している。

- **Codex**: 公式 hooks（https://developers.openai.com/codex/hooks 、2026-12-25 取得）の `SessionStart`, `SessionEnd`, `UserPromptSubmit`, `PreToolUse`, `PostToolUse`, `SubagentStart`, `SubagentStop`, `Stop`, `Interrupt` を契約 v1 に変換する。`adapters/codex-hook-recorder.ts` は stdin JSON を読み常に exit 0。`adapters/codex-install.ts` は `$CODEX_HOME/hooks.json`（既定 `~/.codex/hooks.json`）への opt-in installer で、既定 dry-run、自分の handler だけを管理する。Codex CLI は未導入のため**公式記載のみ・実機未検証**。`PostToolUseFailure` やスキル発動イベントは公式に無いため `tool.failure` / `skill.invoke` は生成しない。
- **OpenCode**: 公式 V2 プラグイン API（https://opencode.ai/docs/build/plugins/server/ 、https://opencode.ai/docs/build/api/ 、2026-12-25 取得）に基づく `adapters/opencode.ts` と `adapters/opencode-plugin/index.ts`。`ctx.event.subscribe` と `ctx.tool.hook("execute.before"/"execute.after")` / `ctx.session.hook("prompt")` から契約 v1 イベントを作り、既存の JSONL spool + SQLite に書く。例外を投げず、失敗はローカル `errors.log` に安全なエラー種別だけを残す。2026-12-31 に一時 HOME・一時プロジェクトで v2.3.2 の実サーバーロードと契約 11 種別を確認した。`opencode serve` + `run --server` では `session.created` が届き、`--standalone run` では届かないため、最初に観測したセッションイベントから `session.start`（`confidence: estimated`, `result: inferred`）を1回だけ補完する。グローバル設定 `~/.config/opencode/opencode.json` の `plugins` と `~/.config/opencode/plugins/` へのディレクトリシンボリックリンク自動検出を実機確認し、`serve` で複数プロジェクトを扱うとプロジェクトごとにプラグインインスタンスができること、`session.created` の top-level / data に `location.directory` が付き一部イベントは無いため登録済みディレクトリまたは `ctx.location.directory` で補完することを確認した。別インスタンスの measured `session.start` と推定 start の二重記録を防ぐため、推定前に DB の既存 `session.start` を確認する。モデルの `skill` ツールは `session.skill.activated` を発火しないため、`tool: "skill"` のツールフックから `skill.invoke` / `skill.executed` を生成する（API 直接起動の `session.skill.activated` は別途 `skill.invoke` に変換）。`session.execution.failed` / `interrupted` は実測確認済み。`tokens`/`costUsd` は公式イベントにあるが契約 v1 に対応種別が無く未変換、スキル提案・`hook.failure` は生成しない。
- **共通の制約**: どちらもメタデータのみ（プロンプト本文・ツール入力/出力・ファイル内容・エラー本文を保存しない）、実行時ネットワークなし、`SCHNEE_ANALYTICS_DB` / `SCHNEE_ANALYTICS_DISABLED` / `config.json` の `excludedRepos` を尊重、`eventId` で冪等。詳細な比較表・導入手順・未観測ギャップは `docs/session-analytics-adapters.md` を参照。テストは架空 payload と一時ディレクトリのみで、実ユーザーの `~/.codex` / `~/.config/opencode` は変更していない。

## 6. 分析（report）

実装は `src/report.ts`。すべての時間はイベントから再計算し、保存時に集計値を固定しない。

1. **対象・データ期間・未観測区間**: 対象セッション（`--session` 省略時は最新セッション）または `--all`。データ期間はイベントの最小〜最大 `ts` に **導出区間の端点も含めた** min/max（例: `tool.end` のみで `durationMs` がある区間がイベント時刻より前に伸びる場合、その開始時刻までデータ期間を広げる）。この同じ領域で観測区間（turn / agent / tool / skill / test / hook-failure）の外側を未観測ギャップとして列挙し、`gapMs` はギャップ一覧の合計と一致する。未観測は「不明」と表示して 0 にしない。`session.end` 欠落セッションと、終了イベントの無い未完了スパンを明示する。ターン終了→次のユーザー入力のギャップは「ユーザー待ち（推定）」として別種別。防御的に elapsed UNION が壁時計幅を超えた場合は `spanWarning` を出す。
   - ターン対応付け: `turn.start` を出すプロデューサーでは `turn.start`→`turn.end` を厳密に対応付ける（`turnId` がある場合は完全一致のみ。位置による読み替えはしない）。`user.prompt` は `turn.start` と対応した時点でクリアし、`user.prompt` フォールバックは `turn.start` を一切出さないプロデューサーにだけ使う。対応する開始が無い `turn.end`（重複 `Stop`、`Interrupt` 後など）は `turn.end-without-start` として未完了スパンに記録し、古い `user.prompt` からターン区間を作らない。
2. **見積もり vs 実測**: `estimate.set` の最新値（session+task ごと）を合計した見積もりと、実測 elapsed（UNION）を比較。見積もりが無ければ「不明」。ASCII タイムライン（カテゴリ1行 + エージェント別行）と、7カテゴリの内訳（実測）を出す。`--all` で複数セッションをまたぐ場合は期間が離れて点だけになるため横断タイムラインを省略し、個別 `--session` で表示する。カテゴリはツール名・スキル名・イベント種別から機械的に分類し、重複区間は優先度（test > wait > hook-failure > review > implementation > investigation > other）で一度だけ配分するので合計 = elapsed UNION。別集計としてエージェント別 busy（各エージェントの区間 UNION、合計は並列を各エージェントで計上）、ツール実行時間（tool/skill/test の UNION とツール別）、重複の内訳（turn の包含を除いたツール実行の重複とサブエージェント並列の重複を別々に算出。全 interval の単純和−UNION は包含も含む参考値 `allIntervalOverlapMs`）、質問待ち（AskUserQuestion の区間）、ユーザー待ち（推定）、再実行/再確認カウント、スキル（発動・実行・提案を分離）、hook 失敗、tokens、コストを出す。
3. **ボトルネック上位3件**: カテゴリ時間・単一実行区間・再実行/再確認・ユーザー待ちから、重複テーマを避けて上位3件を選び、実測値と証拠イベント ID・タイムスタンプを付ける。データが足りなければ件数を減らして明記する。
4. **原因仮説**: 【実測】と【推定】を分ける。推定には「因果は未検証」と確認方法を付ける。
5. **反実仮想**: 上位ボトルネックの区間・カテゴリを観測区間から除いた場合の UNION を単純計算し、「推定・実測ではない」と明記。対象時刻 T、前提（他イベント不変・空きを別作業が埋めない・境界は記録どおり・因果効果ではない）、証拠を付ける。並列に覆われて短縮 0 の場合も 0 と明記する。
6. **うまくいった点と次回の実験**: データから確認できる良かった点（turn 包含を除いたツール実行の重複除外、サブエージェント並列の重複除外、テスト成功、hook 失敗 0 など）と、トリガー・アクション・成功条件を持つ実験を1〜3件。
7. **週別・タスク別比較**: 週（ISO 週、セッション開始時刻基準）とタスク（セッション内で最多の `taskId`）で集計。2週以上または2タスク以上あるときだけ表を出す。見積もりのないセッションを構成要素に含む集計は `estimateMs: null`・`estimatePartial: true`・`estimateKnownMs`（既知分の合計）・`missingEstimateSessions` として「一部不明」と表示し、既知分だけを確定値として扱わない。**難易度が異なるタスク・週の優劣は順位付けしない**（ID・時系列順で並べ、参考値と明記）。

「elapsed = 観測区間の UNION」は、並列サブエージェントやツールの重なりを二重計上しないため。`--all` は全イベントの UNION なので、同時刻に重なる別セッションがあればその分も重複除去される。

## 7. インストール・doctor・アンインストール

```bash
# 既定は dry-run（settings.json は変更しない。差分だけ表示）
bash scripts/session_analytics.sh install-hooks
# 適用（既存ファイルは settings.json.bak-<UTC時刻> にバックアップ）
bash scripts/session_analytics.sh install-hooks --apply
# 設定ファイルを明示
bash scripts/session_analytics.sh install-hooks --settings /tmp/claude/settings.json --apply
# 状態確認（読み取りのみ）
bash scripts/session_analytics.sh doctor
# このツールの handler だけ除去（同じく既定 dry-run、--apply でバックアップ後に適用）
bash scripts/session_analytics.sh uninstall-hooks --apply
```

- settings パス: `--settings` > 環境変数 `CLAUDE_CONFIG_DIR/settings.json` > `~/.claude/settings.json`。`--settings` の空値・値なしは exit 1 で、既定パスへはフォールバックしない。
- install は既存のトップレベルキー・既存 hooks・既存 matcher group を保持し、このツールの handler だけを追加・更新する。所有者判定は「正確なタグ token `schnee-session-analytics`」または「正規のレコーダーパス `tools/session-analytics/bin/hook-recorder.ts` の完全一致」で行い、無関係な `hook-recorder.ts` コマンドは自分のものと見なさない。同じ内容が既にあれば「変更なし（冪等）」でファイルを書き換え、バックアップも作らない。
- 既存 handler と同じ matcher group に混ざった場合も、uninstall は自分の handler だけを除き、他が残れば group（と matcher）を残す。空になった group / event / `hooks` キーだけを片付ける。ただし自分の handler を1つも削除しなかった場合は `hooks` キーを削除せず、何も書き換えない。
- uninstall は settings ファイルが存在しない、または自分の handler が1つも無い場合「変更なし」を表示して終了し、ファイルを作成・変更しない（`--apply` でも同じ）。
- 不正な JSON・JSON オブジェクトでない settings は exit 1 で、ファイルを変更しない。
- 適用時は一時ファイルに書いて rename し、変更前ファイルを `${settings}.bak-<ISO時刻>` にコピーする（新規作成時はバックアップ不要）。既存ファイルのパーミッション（例: `0600`）は一時ファイルとバックアップに引き継いで保持し、新規作成する settings ファイルは `0600` で作る。
- 実ユーザーの `~/.claude/settings.json` はテストで触らない。テストはすべて一時ディレクトリの settings を使う。

## 8. プライバシーと安全性

- **保存しない**: プロンプト本文、ツール入力引数、ツール出力、ファイル内容、`last_assistant_message`、`transcript_path`、`cwd` のフルパス、エラー本文、タスク名・説明。hook 入力からは許可したメタデータだけを取り出す。`tool_input.command` はテスト判定のためメモリ内で正規表現照合するだけで、どこにも保存しない。`tool_response` は失敗らしさの真偽判定だけに使う。
- **伏字**: 保存前に `redactString` を全文字列へ適用。契約違反イベントの隔離も許可メタデータだけの要約（伏字・切り詰め）にし、生の payload を残さない。
- **ローカルのみ**: ネットワーク呼び出しなし。外部依存なし（Node 標準の `node:sqlite` / `node:test` のみ）。
- **既定で無効化可能**: `SCHNEE_ANALYTICS_DISABLED=1` または `config.json` の `disabled: true`、`excludedRepos` でリポジトリ単位に除外できる。無効時はレコーダーが何も書かない。
- **データの置き場所**: 既定は `~/.local/share/schnee-dev/session-analytics/`。DB・エクスポートの権限は OS の umask に従う。共有端末ではディレクトリを `chmod 700` するなど利用者側で保護する。エクスポート JSONL も同じメタデータを含む。`purge` は `secure_delete` + `VACUUM` + WAL truncate checkpoint で削除内容をファイルからスクラブする（ベストエフォート）。
- レポートは個人の評価・責任追及に使わない旨を先頭に明記し、断定できる事実と推定を分ける。

## 9. 既知の制約・未検証

- **実ホスト**: Claude Code は実機確認（2026-12-31: 実 CLI 2.1.357・一時 settings/DB で 12 hook イベント・契約 14 種別を確認。StopFailure / Interrupt は対話 TUI で確認し、`-p` では未発火を観測。詳細: [docs/session-analytics-live-check.md](session-analytics-live-check.md)）。OpenCode は一部実機確認（v2.3.2 の一時環境でプラグインロードと契約 11 種別、`session.start` は serve では measured / standalone では推定補完、skill はツールフックから生成。グローバル設定・自動検出・複数プロジェクトの location と start 二重記録防止も確認）。公式ドキュメント（2026-12-24 取得）のスキーマに基づく単体テストと fictional payload の記録テスト、`install-hooks` の一時ディレクトリ settings テストも実施。実際の `~/.claude/settings.json` は変更・テストしていない。
- **提案・却下は hooks で観測不能**: 公式 hooks に該当イベントが無いため、`proposal.shown` はレコーダーから生成しない。契約・レポートは他ホストからの取り込みを想定して対応するが、実データでは未確認。
- **hook.failure**: 同様に公式 hooks からは生成しない。レコーダー内部エラーはローカルの `errors.log` に残す。
- **tokens / cost**: 公式 hook 入力に無いため、そのままでは常に「不明」。イベントに `tokens` / `costUsd` を追加して取り込んだ場合のみ集計する。
- **claude のバージョン**: `async` など最新の hook 設定フィールドは公式ドキュメント（2026-12-24 時点）に基づく。古い Claude Code では設定が無視・拒否される可能性がある。`cliVersion` は hook から取れないため `unknown` になり得る。実機では `Stop` 系を `async: true` にすると CLI 終了と競合して `turn.end` を取りこぼすことがあったため同期実行にしている。StopFailure / Interrupt は対話 TUI では発火したが、`-p` 実行の API エラー／control_request interrupt ではフック未発火を観測した。予算超過時も `turn.end` が欠けることがある（`docs/session-analytics-live-check.md`）。予算超過は CLI result の `error_max_budget_usd` と `SessionEnd(reason=other)` だけが手掛かりで hook 入力から理由を判別できないため、推定 `turn.end` は生成せず未完了スパンとして報告する。
- **テスト成否は推定**: Bash コマンドの正規表現判定と `PostToolUse` / `PostToolUseFailure` の分岐に依存する。`confidence: estimated`。テストランナー以外の失敗や、ツールが失敗を返さず出力に失敗を含むケースは取りこぼす可能性がある。
- **SQLite 失敗時**: レコーダーは JSONL spool に残して exit 0 で退避するが、自動での再取り込みはしない。必要なら `ingest <data-dir>/incoming.jsonl` を実行する（SQLite 復旧後）。spool は重複行を含み得るが、eventId で冪等に取り込まれる。
- **カテゴリ分類は機械的**: ツール名・スキル名の対応表に基づく。`Bash` の通常実行はテスト判定に当たらなければ `other`。モデルの思考時間そのものは turn 区間の `other` に含まれる。
- **elapsed の範囲**: 観測区間の UNION であり、壁時計の全時間ではない。データ期間は導出区間の端点も含むため elapsed は壁時計幅を超えない（超えた場合は警告を出す）。未観測ギャップ・終了イベント欠落後の時間は不明として別掲し、合計に混ぜない。`--all` は同時刻の別セッションも UNION で重複除去する。`--all` の複数セッション横断タイムラインは省略する。
- **重複指標の定義**: `executionOverlapMs` は turn の包含を除いた tool/skill（および対応する tool 区間を持たない test）区間の単純和−UNION、`parallelAgentOverlapMs` はサブエージェントの agent 区間同士の単純和−UNION。`allIntervalOverlapMs` は turn 包含も含む全 interval の単純和−UNION で参考値。ターン内の tool/skill の入れ子は「並列重複」と呼ばない。
- **反実仮想・改善実験**: 観測区間の除去計算や推定原因は因果効果の実測ではない。次回の実験は仮説であり、効果は次の計測で確認する。

## 10. 変更履歴

- 2026-12-24: 初版。契約 v1、SQLite/JSONL ingest、hook アダプター、install/uninstall/doctor、UNION ベースのレポート、架空 fixture とテスト（37件）を追加。
- 2026-12-24: 独立 QA の指摘を修正。turn 対応付けの厳密化（stale `user.prompt` フォールバック廃止・turnId 不一致を位置で補わない）、値フラグの空/欠落を exit 1、settings のパーミッション保持と新規 0600、uninstall の不要な書き込み抑止、purge の `secure_delete` + `VACUUM` + WAL checkpoint、導出区間を含むデータ期間、空行の `badLines` 統一、途中行の累計カウンタ除外、隔離の重複防止、所有者判定の厳密化、重複指標の分離と `--all` タイムライン省略、週別/タスク別見積もりの一部不明表示、テスト追加（48件）。
- 2026-12-25: Codex / OpenCode 用の分離アダプター（`tools/session-analytics/adapters/`）、架空 payload のテスト、比較・導入手順ドキュメント `docs/session-analytics-adapters.md` を追加。Claude Code アダプターの動作は変更なし。Codex は公式記載のみ・実機未検証、OpenCode は実サーバー未検証。
- 2026-12-31: Claude Code 実機確認を拡張（12 hook イベント・契約 14 種別、StopFailure / Interrupt は対話 TUI で確認、`-p` では未発火）。OpenCode v2.3.2 の一時環境でプラグインロードと 8 種別を確認し、`session.created` が届かない実測に合わせて最初の観測イベントから `session.start` を推定補完するよう修正。テストを 63 件へ追加。
- 2026-12-31（追加検証）: Claude Code の非同期フック取りこぼしを 20/30 Read 連続、3 セッション同時、68.8 秒セッションで測定し欠落 0 件を確認。予算超過は `SessionEnd(reason=other)` のみで `turn.end` が欠け、フックから理由を判別できないため推定 `turn.end` は生成しないと決定。OpenCode は `serve` で `session.created`、`execution.failed` / `interrupted`、API 直接の `session.skill.activated` を確認し、モデルの `skill` ツール用にツールフックから `skill.invoke` / `skill.executed` を生成する修正を追加（契約 11 種別、テスト 64 件）。
- 2026-12-31（グローバル・location 検証）: OpenCode のグローバル設定 `plugins` と `~/.config/opencode/plugins/` 自動検出の両方でプラグインロードを確認。`serve` の複数プロジェクトでプロジェクトごとのプラグインインスタンス、`session.created` と durable イベントの `location.directory`、location の無いイベントのフォールバックを確認した。別インスタンスの measured start と推定 start が二重になる不具合を、推定前の DB 既存 start 確認で修正し回帰テストを追加（テスト 65 件）。
