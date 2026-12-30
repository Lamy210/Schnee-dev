# session-analytics 実機ライブ確認（Claude Code 2.1.357 / OpenCode 2.3.2）

実施日: 2026-12-31（ローカル日付。Claude Code の一部タイムスタンプは UTC で 2026-12-30T19:xxZ 台）
検証時の作業ツリー: `main` `b8c2272` + OpenCode 推定 `session.start` の変更（未コミット）
結果: **Claude Code は 12 hook イベント・契約 14 種別を確認、OpenCode はプラグインロードと 8 種別を確認（一部実機確認）**。

- Claude Code は全 12 hook（SessionStart / SessionEnd / UserPromptSubmit / Stop / StopFailure / Interrupt / PreToolUse / PostToolUse / PostToolUseFailure / SubagentStart / SubagentStop / TaskCompleted）の発火を一時環境で確認した。
- OpenCode は実サーバーで v2.3.2 のプラグインとしてロードし、イベントとツール／プロンプトフックを確認した。`session.created` が購読中に発火しなかったため、最初に観測したセッションイベントから `session.start` を推定補完する修正を加えた。

## 1. 環境・バージョン

| 項目 | 値 |
|---|---|
| `claude --version` | `2.1.357 (Claude Code)` |
| `opencode --version` | `v2.3.2` |
| モデル | `deepseek-v4.1-flash`（Claude Code は stderr に `unrecognized_model` 警告が出るが実行は成功） |
| Node.js（doctor 表示） | `v24.18.0` |
| OS | macOS（darwin） |
| リポジトリ | `/Users/lamy210/dev/github/Schnee-dev` |
| 一時作業ディレクトリ | `/private/var/folders/db/9m5g2l6172gg7sxx12wdbfn80000gn/T/opencode/sa-live-cB9YBv`（Claude Code 追加検証・OpenCode 検証。終了後に削除） |

## 2. 安全・隔離（実ユーザー領域を変更していないこと）

- 実 DB は一切使っていない。全コマンドで `--db <tmp>/events.sqlite` または環境変数 `SCHNEE_ANALYTICS_DB=<tmp>/events.sqlite` を指定した。既定 DB ディレクトリ `~/.local/share/schnee-dev/session-analytics` は作業後も存在しない。
- 実設定 `~/.claude/settings.json` は変更していない。作業前後で一致:
  - SHA-256: `128b2f7efdc8ea4de916519853d6309c2d57bf1d47d5be29e65d2075adbc1d61`
  - サイズ・mtime: 4420 bytes、`Dec 28 07:44:10 2026`
  - 実設定に `schnee-session-analytics` タグは 0 件、トップレベルに `hooks` キーは無い
- Claude Code の一時設定は実設定をコピーして権限 `600` にし、`install-hooks --apply` で 12 イベントの hooks を追加した。設定内容・秘密値は表示・記録していない。
- 対話 TUI 検証は一時 HOME `$TMP/home` と一時コピーの `~/.claude.json` で隔離し、実行前後で実 `~/.claude.json` のハッシュ不変を確認した。初回の TUI 起動で表示されたターミナル設定案内により VSCode の `settings.json` / `keybindings.json` が変更されたが、Claude Code が残したバックアップと birth time から変更を特定して復元・削除した。変更前後コピーは `~/.local/share/opencode/backup-claude-terminal-setup/` に保存している。以降の TUI は一時 HOME で隔離した。
- OpenCode の一時 HOME は `$TMP/oc/home` を使い、`~/.config/opencode/opencode.json` から `plugins` / `plugin` / `mcp` / `agents` を除いてプロバイダ設定だけをコピーした（`chmod 600`）。`~/.local/share/opencode/auth.json` も一時コピーした。実 `~/.config/opencode`・実 opencode DB は未変更。
- OpenCode プラグインは一時プロジェクト `$TMP/oc/work/.opencode/opencode.jsonc` の `plugins` からリポジトリの `adapters/opencode-plugin` を指定した。実ユーザー設定は変更していない。

## 3. Claude Code の結果

### 3.1 Stop 系の取りこぼしと同期化（2026-12-30 実施分）

- 修正前（全フック `async: true`）は 7 セッション中 4 セッションで `turn.end` が欠落した（skill 成功・ツール失敗・予算超過・拒否応答）。`session.end` と非同期の tool/skill イベントは記録されていた。
- Stop / StopFailure / Interrupt だけ `async: false` にすると 3/3 セッションで `turn.end` が記録された。`tools/session-analytics/src/hooks.ts` の `SYNC_HOOK_EVENTS` で同期化し、旧 `async: true` 設定も `install-hooks` が更新する。
- 修正後の最終確認（一時 DB `sa-final-1hsTrW`）: 7 イベント（session.start → user.prompt → turn.start → skill.invoke → skill.executed 20.0ms → turn.end completed → session.end）を記録。doctor / report / export も正常、`errors.log` なし。

### 3.2 追加で確認したイベント（一時 DB `$TMP/events.sqlite`）

| セッション | 操作 | 記録された主なイベント |
|---|---|---|
| `fb173322` | 一時 `sample.test.mjs` を `node --test` で Bash 実行 | tool.start(Bash) → test.result(passed, 1543ms, estimated) → tool.end → turn.end(completed) → session.end |
| `61535c73` | 失敗する `failing.test.mjs` を `node --test` で Bash 実行 | tool.start(Bash) → tool.failure(Bash, failed, 1220ms) → test.result(failed, test_failure, 1220ms, estimated) → turn.end(completed) → session.end |
| `1918ab95` | `--allowedTools "TaskCreate,TaskUpdate"` でタスク作成→完了 | tool.start/end(ToolSearch, TaskCreate 等) → task.end(taskId=1, completed, measured) → tool.end(TaskUpdate) → session.end |
| `cb03a862` | `--allowedTools Agent` で general-purpose サブエージェント実行 | tool.start(Agent) → agent.start(general-purpose, started) → agent.end(completed) → tool.end(Agent, 2622ms) → turn.end(completed) → session.end |
| `93d06f0f` | 対話 TUI、30 秒 sleep するローカル fake server へ送信後 Ctrl+C | session.start → user.prompt/turn.start → turn.end(interrupted, interrupt:user, measured) → session.end |
| `bd808951` | 対話 TUI、ローカル fake server が HTTP 400 invalid_request_error を返す | session.start → user.prompt/turn.start → turn.end(error, errorClass=unknown, measured) → session.end(prompt_input_exit) |

- タスク完了のセッション `1918ab95` は `--max-budget-usd 0.30` で予算超過し RC=1 になった。`task.end` は記録されたが、この実行では `turn.end` は記録されなかった（`session.end` のみ）。予算超過時は Stop / StopFailure のどちらでも拾えない取りこぼし候補。
- Interrupt 後の `/exit` 送信は TUI 上で新規 user.prompt/turn.start として記録されたが、目的の Interrupt 分岐は確認済み。

### 3.3 CLI 実行形式の違い（`-p` では StopFailure / Interrupt が発火しない）

- `-p`（非対話）で合成 API エラー（HTTP 400 invalid_request_error、401 authentication_error、500 api_error、SSE error）を返した場合、`session.start` / `user.prompt` / `turn.start` / `session.end` は記録されたが **StopFailure は発火せず `turn.end` が無かった**。`CLAUDE_CODE_MAX_RETRIES=0` を使用。HTTP 400 は素早く終了し、接続拒否 `127.0.0.1:9` は 131 秒かかったが StopFailure は無かった。
- `-p --input-format stream-json` で control_request の interrupt を送ると result は `error_during_execution` になったが、**Interrupt フックは発火しなかった**（セッション `72d6642f`、user.prompt/turn.start のみで turn.end なし）。
- 対話 TUI の Ctrl+C（Interrupt）と HTTP 400（StopFailure）では両方フックが発火した。したがって StopFailure / Interrupt は「対話 TUI では実測確認、`-p` 実行では未発火を観測」と記録する。

### 3.4 確認済みイベント種別

実機で記録を確認した契約 v1 のイベント種別（14）:

- セッション: `session.start`, `session.end`
- 入力・ターン: `user.prompt`, `turn.start`, `turn.end`（completed / error / interrupted）
- サブエージェント: `agent.start`, `agent.end`
- ツール: `tool.start`, `tool.end`, `tool.failure`
- スキル: `skill.invoke`, `skill.executed`
- テスト・タスク: `test.result`（passed / failed）, `task.end`

未確認・未生成: `proposal.shown`, `hook.failure`, `estimate.set` はフックから生成しない種別。長時間セッション・複数フック並列時の非同期イベント取りこぼしは未測定。予算超過時の `turn.end` 欠落は上記のとおり再現した。

## 4. OpenCode の結果（一部実機確認）

### 4.1 プラグインロードとイベント観測

- 一時プロジェクトの `.opencode/opencode.jsonc` で `plugins: ["/Users/lamy210/dev/github/Schnee-dev/tools/session-analytics/adapters/opencode-plugin"]` を指定した。`opencode serve --print-logs` のログで `loading plugin .../opencode-plugin/index.ts` を確認した。
- `opencode --standalone run --format json --auto`（一時 HOME 隔離、RC=0）では、修正前に `user.prompt` → `turn.start` → `turn.end(completed)` だけが記録され、**`session.start` が無かった**。ツール実行（`shell` ツールで `node --test sample.test.mjs`）でも `tool.start(shell)` → `tool.end(shell, 427ms)` → `test.result(passed, estimated)` → `turn.end(completed)` が記録され、`session.start` は無かった。
- `opencode serve` + `opencode run --server` + `opencode session delete` では、`session.end(result=deleted, measured)` を確認した。`session.created` は確認できなかった。
- 全イベントを記録する一時プローブプラグインで観測した種別: `session.inbox.enqueued`, `session.execution.started`, `session.inbox.delivered`, `session.step.*`, `session.text.*`, `session.usage.updated`, `session.execution.succeeded`, `session.deleted`, `location.shutdown` と更新系イベント各種。**`session.created` は観測されなかった**。イベント封筒は `{ id, created, type, location?, durable?, metadata?, data }` で、実測ではセッションイベントに `location` が付かず、`ctx.location.directory` へのフォールバックで `repo=work` が記録された。直接 API 作成（`opencode api ... POST /session`）は HTTP 405 で確認できなかった。

### 4.2 修正と再実行

- 修正: `session.created` が来ない場合に備え、最初に観測したセッションイベントから `session.start` を1セッション1回だけ推定補完する（`mapOpenCodeInferredSessionStart` と `createOpenCodePlugin` の `seenSessions`）。`confidence: estimated`, `result: inferred`, `evidenceRef` に最初のイベント ID を入れる。`session.created` が実際に来た場合は measured の start を優先し、重複 start は記録しない。
- 修正後の再実行（新規 DB `$TMP/oc-inferred.sqlite`、RC=0）で、`session.start(result=inferred, confidence=estimated)` → `user.prompt` → `turn.start` → `turn.end(completed)` の 4 イベントを確認した（sessionId `ses_d378a7d42ffenHblheZvZ4GF6U`）。
- 回帰テスト: `tools/session-analytics/test/adapters.test.ts` に推定 `session.start` の単体・プラグイン結合テストを追加。`node --test tools/session-analytics/test/*.test.ts` は 63 件 pass。
- OpenCode で確認した契約イベント種別（8）: `session.start`（推定）, `session.end`（deleted）, `user.prompt`, `turn.start`, `turn.end`（completed）, `tool.start`, `tool.end`, `test.result`（passed, estimated）。
- 未確認: `session.created` の実発火、`session.skill.activated` → `skill.invoke`、`session.execution.failed` / `interrupted`、イベントごとの `location`、グローバル設定の自動検出。

## 5. doctor / report / export の結果

- Claude Code 最終確認（`sa-final-1hsTrW`）: doctor は hooks 12 導入済み・errors.log 0 行・quarantine 0、report JSON は events 7 / turns 1 / skillsInvoked 1 / skillsExecuted 1 / elapsed.unionMs 7381 / hookFailures 0、export は契約 v1 JSONL 7 行。
- OpenCode 修正後: `export` で上記 4 イベントを出力。`errors.log` は生成されていない。

## 6. 原因と修正・次の一手

- **Claude Code**: `install-hooks` が全 12 イベントの handler に `async: true` を付けていたため、終了直前に発火する `Stop` の記録が CLI 終了と競合して `turn.end` を取りこぼしていた。Stop / StopFailure / Interrupt を同期（`async: false`）にした。回帰テストは `tools/session-analytics/test/hooks.test.ts`。
- **OpenCode**: 実測では `session.created` がプラグインに届かず `session.start` が欠落した。最初に観測したセッションイベントから `session.start` を推定補完するよう `tools/session-analytics/adapters/opencode.ts` を修正し、テストを追加した。
- **次の一手（未着手）**:
  1. 長時間セッション・複数フック並列時の `async: true` イベント（tool/skill 等）の取りこぼし有無を測る。
  2. 予算超過など `turn.end` が欠けるケースの取りこぼしを減らせないか検討する。
  3. OpenCode の `session.skill.activated`、`session.execution.failed` / `interrupted`、`session.created` の実発火を追加確認する。
  4. Codex は CLI 未導入のため公式記載のみ・実機未検証のまま（`docs/session-analytics-adapters.md`）。
