# session-analytics 実機ライブ確認（Claude Code 2.1.357 / OpenCode 2.3.2）

実施日: 2026-12-31（ローカル日付。Claude Code の一部タイムスタンプは UTC で 2026-12-30T19:xxZ 台）
検証時の作業ツリー: `main` `f543bec` + 追加検証・グローバル検出と `session.start` 二重記録修正（未コミット）
結果: **Claude Code は 12 hook イベント・契約 14 種別を確認、OpenCode はプラグインロードと契約 11 種別を確認**。非同期フックの取りこぼしは測定範囲では 0 件。予算超過時の `turn.end` 欠落はフックでは拾えないことを確認した。OpenCode はグローバル設定と自動検出、複数プロジェクトでの location と重複防止も確認した。

- Claude Code は全 12 hook（SessionStart / SessionEnd / UserPromptSubmit / Stop / StopFailure / Interrupt / PreToolUse / PostToolUse / PostToolUseFailure / SubagentStart / SubagentStop / TaskCompleted）の発火を一時環境で確認した。
- OpenCode は実サーバーで v2.3.2 のプラグインとしてロードし、契約 11 種別を確認した。`serve` + `run --server` では `session.created` が届くが、`--standalone run` では届かず、最初に観測したセッションイベントから `session.start` を推定補完する。
- OpenCode のモデル `skill` ツール呼び出しでは `session.skill.activated` がプラグインに届かなかったため、`execute.before` / `execute.after` の `tool: "skill"` から `skill.invoke` / `skill.executed` を生成するよう修正した。API 直接起動の `session.skill.activated` も別途確認した。
- OpenCode のグローバル設定 `~/.config/opencode/opencode.json` の `plugins` 配列と、`~/.config/opencode/plugins/` へのディレクトリシンボリックリンクによる自動検出の両方でプラグインがロードされることを確認した。`serve` で複数プロジェクトを扱うとプロジェクトごとにプラグインインスタンスが作られ、別インスタンスが記録した measured `session.start` と推定 `session.start` が二重になる不具合を実測したため、推定前に DB の既存 `session.start` を確認するよう修正し、再実行で各セッション1件の start を確認した。

## 1. 環境・バージョン

| 項目 | 値 |
|---|---|
| `claude --version` | `2.1.357 (Claude Code)` |
| `opencode --version` | `v2.3.2` |
| モデル | `deepseek-v4.1-flash`（Claude Code は stderr に `unrecognized_model` 警告が出るが実行は成功）、OpenCode は一時設定の既定モデル |
| Node.js（doctor 表示） | `v24.18.0` |
| OS | macOS（darwin） |
| リポジトリ | `/Users/lamy210/dev/github/Schnee-dev` |
| 一時作業ディレクトリ | 前回: `/private/var/folders/db/9m5g2l6172gg7sxx12wdbfn80000gn/T/opencode/sa-live-cB9YBv`、追加検証: `/private/var/folders/db/9m5g2l6172gg7sxx12wdbfn80000gn/T/opencode/sa-rem-20261231`、グローバル検証: `/private/var/folders/db/9m5g2l6172gg7sxx12wdbfn80000gn/T/opencode/sa-global-20261231`（いずれも終了後に削除） |

## 2. 安全・隔離（実ユーザー領域を変更していないこと）

- 実 DB は一切使っていない。全コマンドで `--db <tmp>/events.sqlite` または環境変数 `SCHNEE_ANALYTICS_DB=<tmp>/events.sqlite` を指定した。既定 DB ディレクトリ `~/.local/share/schnee-dev/session-analytics` は作業後も存在しない。
- 実設定 `~/.claude/settings.json` は変更していない。作業前後で一致:
  - SHA-256: `128b2f7efdc8ea4de916519853d6309c2d57bf1d47d5be29e65d2075adbc1d61`
  - サイズ・mtime: 4420 bytes、`Dec 28 07:44:10 2026`
  - 実設定に `schnee-session-analytics` タグは 0 件、トップレベルに `hooks` キーは無い
- Claude Code の一時設定は実設定をコピーして権限 `600` にし、`install-hooks --apply` で 12 イベントの hooks を追加した。設定内容・秘密値は表示・記録していない。
- 対話 TUI 検証は一時 HOME `$TMP/home` と一時コピーの `~/.claude.json` で隔離し、実行前後で実 `~/.claude.json` のハッシュ不変を確認した。初回の TUI 起動で表示されたターミナル設定案内により VSCode の `settings.json` / `keybindings.json` が変更されたが、Claude Code が残したバックアップと birth time から変更を特定して復元・削除した。変更前後コピーは `~/.local/share/opencode/backup-claude-terminal-setup/` に保存している。以降の TUI と追加の `-p` 検証は一時 HOME で隔離した。
- 追加検証（`-p` の非同期フック測定・予算超過）も temporary HOME と実 `~/.claude.json` のコピー（`projects[<tmp work>].hasTrustDialogAccepted=true` 設定）で隔離し、実設定と実 `~/.claude.json` のハッシュ不変を確認した。
- OpenCode の一時 HOME は `$TMP/oc/home` を使い、`~/.config/opencode/opencode.json` から `plugins` / `plugin` / `mcp` / `agents` を除いてプロバイダ設定だけをコピーした（`chmod 600`）。`~/.local/share/opencode/auth.json` も一時コピーした。実 `~/.config/opencode`・実 opencode DB は未変更。
- OpenCode プラグインは一時プロジェクト `$TMP/oc/work/.opencode/opencode.jsonc` の `plugins` からリポジトリの `adapters/opencode-plugin` を指定した。実ユーザー設定は変更していない。
- グローバル検証では一時 HOME `$TMP/home` の `~/.config/opencode/opencode.json` に `plugins` を追加するケースと、`~/.config/opencode/plugins/schnee-session-analytics` からリポジトリの `adapters/opencode-plugin` へシンボリックリンクを張る自動検出ケースを試した。一時プロジェクト `$TMP/workA` / `$TMP/workB` はローカルにプラグイン設定を置かず、一時 DB だけを使った。実 `~/.config/opencode/opencode.json`・`auth.json` は変更していない。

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

- タスク完了のセッション `1918ab95` は `--max-budget-usd 0.30` で予算超過し RC=1 になった。`task.end` は記録されたが、この実行では `turn.end` は記録されなかった（`session.end` のみ）。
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

未確認・未生成: `proposal.shown`, `hook.failure`, `estimate.set` はフックから生成しない種別。

### 3.5 非同期フックの取りこぼし測定（2026-12-31 追加）

同一の一時設定（`Stop` / `StopFailure` / `Interrupt` は `async: false`、`PreToolUse` / `PostToolUse` 等は `async: true`）で、tool イベントの欠落有無を測定した。すべて `tool.start` と `tool.end` が同数記録され、`turn.end` と `session.end` も各 1 件、`errors.log` は生成されなかった。

| 検証 | 結果 |
|---|---|
| 20 ファイルを Read で順次読取（21 turns、14.4 秒） | tool.start 20 / tool.end 20、`turn.end` 1、欠落 0 |
| 30 ファイルを Read で連続読取（31 turns、13.8 秒、tool イベント区間 1.765 秒） | tool.start 30 / tool.end 30、`turn.end` 1、欠落 0 |
| 3 セッションを同時実行（各 10 Read、同一 DB、10.2〜27.2 秒） | 3 セッションとも tool.start 10 / tool.end 10、`turn.end` 1、欠落 0 |
| 68.8 秒の長時間セッション（Bash `sleep 45` → Read、3 turns） | tool.start 2 / tool.end 2、`turn.end` 1、欠落 0 |

- この範囲では非同期フックの取りこぼしは観測されなかった。数分を超える連続フック集中や skill の連続発火は未測定。

### 3.6 予算超過時の `turn.end` 欠落（2026-12-31 追加確認）

- `claude -p --allowedTools "Bash" --max-budget-usd 0.01` で実行すると、CLI は `subtype: error_max_budget_usd` / RC=1 で終了し、記録イベントは `session.start` → `turn.start` / `user.prompt` → `session.end(result=other)` だった。`turn.end` は無く、`session 1918ab95` の予算超過と同じ挙動を再現した。
- 予算超過の理由（`error_max_budget_usd`）は CLI の result JSON にだけあり、hook 入力には予算超過を示すフィールドが無い。`SessionEnd` は `reason=other` で発火するだけで、StopFailure は発火しない。
- `SessionEnd` から無条件に `turn.end` を生成すると正常終了の Stop 済みターンにも重複し、予算超過とその他の `other` 終了を区別できない。既存レポートは対応する `turn.end` が無いターンを未完了スパン（終了時刻は不明）として明示するため、**推定の `turn.end` は生成しない**方針とした（欠落を 0 として扱わない）。

## 4. OpenCode の結果（一部実機確認）

### 4.1 プラグインロードとイベント観測

- 一時プロジェクトの `.opencode/opencode.jsonc` で `plugins: ["/Users/lamy210/dev/github/Schnee-dev/tools/session-analytics/adapters/opencode-plugin"]` を指定した。`opencode serve --print-logs` のログで `loading plugin .../opencode-plugin/index.ts` を確認した。
- `opencode --standalone run --format json --auto`（一時 HOME 隔離、RC=0）では、修正前に `user.prompt` → `turn.start` → `turn.end(completed)` だけが記録され、**`session.start` が無かった**。ツール実行（`shell` ツールで `node --test sample.test.mjs`）でも `tool.start(shell)` → `tool.end(shell, 427ms)` → `test.result(passed, estimated)` → `turn.end(completed)` が記録され、`session.start` は無かった。
- `opencode serve` + `opencode run --server` + `opencode session delete` では、`session.start(created, measured)` と `session.end(result=deleted, measured)` を確認した。**`session.created` は serve モードではプラグインに届く**。`--standalone run` では届かず、推定補完が使われる。
- 全イベントを記録する一時プローブプラグインで観測した種別: `session.inbox.enqueued`, `session.execution.started`, `session.inbox.delivered`, `session.step.*`, `session.text.*`, `session.usage.updated`, `session.execution.succeeded`, `session.deleted`, `location.shutdown` と更新系イベント各種。イベント封筒は `{ id, created, type, location?, durable?, metadata?, data }` で、実測ではセッションイベントに `location` が付かず、`ctx.location.directory` へのフォールバックで `repo=work` が記録された。
- `session.execution.failed` は存在しないモデル（`nexum/does-not-exist`）で `--standalone run` すると RC=1 で発火し、`turn.end(result=error, errorClass=execution_failed, measured)` に変換された。
- `session.execution.interrupted` は `serve` + `run --server` で Bash の `sleep 25` 実行中に `opencode api session.interrupt` を呼ぶと、`turn.end(result=interrupted, errorClass=interrupt:user, measured)` に変換された（その直前の `shell` は `tool.failure` として記録）。
- モデルが `skill` ツールで `demo-skill` をロードした実行では、プローブプラグインでも **`session.skill.activated` は観測されなかった**。一方、`opencode api experimental.session.skill` で直接スキルを有効化すると `session.skill.activated` が発火し、`skill.invoke(skill=Demo Skill, evidenceRef=demo-skill)` に変換された。

### 4.2 修正と再実行

- 修正 1: `session.created` が来ない場合に備え、最初に観測したセッションイベントから `session.start` を1セッション1回だけ推定補完する（`mapOpenCodeInferredSessionStart` と `createOpenCodePlugin` の `seenSessions`）。`confidence: estimated`, `result: inferred`, `evidenceRef` に最初のイベント ID を入れる。`session.created` が実際に来た場合は measured の start を優先し、重複 start は記録しない。
- 修正 2: モデルの `skill` ツール呼び出しは `session.skill.activated` が届かないため、`mapOpenCodeToolHook` で `tool: "skill"` の `input.id` を読み、`execute.before` → `skill.invoke(result=started)`、`execute.after` completed/error → `skill.executed(result=completed/failed, durationMs)` に変換する（`input` の本文は保存しない）。通常のツールは従来どおり `tool.start` / `tool.end` / `tool.failure` のまま。
- 修正後の再実行（新規 DB、`--standalone run`、RC=0）で、`session.start(result=inferred, confidence=estimated)` → `user.prompt` → `turn.start` → `turn.end(completed)` の 4 イベントを確認した。
- 修正後の `@demo-skill` 実行で、`skill.invoke(result=started, skill=demo-skill)` → `skill.executed(result=completed, durationMs=14)` が記録されることを確認した。
- 回帰テスト: `tools/session-analytics/test/adapters.test.ts` に推定 `session.start`、ツール由来の skill マッピング、推定 start と API イベントの結合テストを追加。`node --test tools/session-analytics/test/*.test.ts` は 64 件 pass。
- OpenCode で確認した契約イベント種別（11）: `session.start`（created または推定）, `session.end`（deleted）, `user.prompt`, `turn.start`, `turn.end`（completed / error / interrupted）, `tool.start`, `tool.end`, `tool.failure`, `test.result`（passed, estimated）, `skill.invoke`, `skill.executed`。
- 未確認: `--standalone run` での `session.created` 実発火（serve では確認）。

### 4.3 グローバル設定・自動検出・location の追加確認（2026-12-31 追加）

- **グローバル設定 `plugins`**: 一時 HOME の `~/.config/opencode/opencode.json` に `plugins: [<リポジトリ>/tools/session-analytics/adapters/opencode-plugin]` を入れ、ローカル設定の無い `workA` で `opencode --standalone run --format json --auto "Reply exactly GLOBAL_OK"` を実行した。RC=0、イベントは `session.start(inferred, estimated)` → `user.prompt` → `turn.start` → `turn.end(completed)`、`repo=workA`、`errors.log` なし。グローバル設定だけでもプラグインがロードされた。
- **グローバル自動検出**: グローバル設定の `plugins` を外し、`~/.config/opencode/plugins/schnee-session-analytics` を `adapters/opencode-plugin` ディレクトリへのシンボリックリンクにした。ローカル設定の無い `workB` で `--standalone run` を実行すると RC=0、`session.start(inferred, estimated)` → `user.prompt` → `turn.start` → `turn.end(completed)`、`repo=workB`、`errors.log` なし。`~/.config/opencode/plugins/` のディレクトリ単位自動検出も動作した。
- **serve の複数プロジェクトと location**: `opencode serve` を `workA` で起動し、同じサーバーへ `workA` と `workB` から `opencode run --server` を送った。一時プローブで観測した結果:
  - `ctx.location` はプロジェクトごとのインスタンスで `{ directory, workspaceID, project }` を持ち、`workA` 用は `directory=workA`、`workB` 用は `directory=workB` だった。プラグインの `setup` はプロジェクトごとに呼ばれた。
  - `session.created` のイベント封筒は `location.directory=workB` を top-level に持ち、`data.location.directory=workB` も持った。durable 系のイベントにも top-level `location.directory` が付いた。
  - 一方、`session.execution.started` / `session.execution.succeeded` / `session.usage.updated` / `session.text.delta` には `location` が付かなかった。アダプターは `session.created` のディレクトリをセッション ID ごとに保持し、無い場合は `ctx.location.directory` にフォールバックするため、記録結果の `repo` は `workA` / `workB` で正しく分かれた。
  - ツールフックとプロンプトフックの入力には `location` キーが無く、`cwd` / `directory` も無かった。アダプターは同じセッション ID の登録済みディレクトリまたは `ctx.location.directory` を使う。
- **発見した不具合と修正**: グローバル自動検出・serve の複数プロジェクトでは、サーバー内の別プラグインインスタンスが `session.created` を処理して measured `session.start` を記録した後、別インスタンスのプロンプトフックが同じセッションの推定 `session.start` を追加し、1セッションに start が2件（`created, measured` と `inferred, estimated`）記録された。`createOpenCodePlugin` の推定補完の前に DB の既存 `session.start`（セッション ID 一致）を確認し、既にあれば推定を追加しないよう修正した。回帰テスト「OpenCode plugin does not infer duplicate session.start when another instance recorded measured start」を追加。修正後の同じ2プロジェクト再実行では `workA` は `inferred/estimated` 1件、`workB` は `created/measured` 1件のみで、`errors.log` は無かった。

## 5. doctor / report / export の結果

- Claude Code 最終確認（`sa-final-1hsTrW`）: doctor は hooks 12 導入済み・errors.log 0 行・quarantine 0、report JSON は events 7 / turns 1 / skillsInvoked 1 / skillsExecuted 1 / elapsed.unionMs 7381 / hookFailures 0、export は契約 v1 JSONL 7 行。
- 追加検証（非同期フック測定）: 各 DB で export が全イベントを出力し、`errors.log` は生成されなかった。3 セッション同時実行でも SQLite エラー・欠落は無かった。
- OpenCode 修正後: `export` で上記イベントを出力。`errors.log` は生成されていない。
- OpenCode グローバル検証（修正後、2プロジェクト）: 2セッション・各4イベント（`session.start`, `user.prompt`, `turn.start`, `turn.end`）を記録し、`session.start` は各セッション1件（`created/measured` または `inferred/estimated`）。`errors.log` なし。

## 6. 原因と修正・次の一手

- **Claude Code**: `install-hooks` が全 12 イベントの handler に `async: true` を付けていたため、終了直前に発火する `Stop` の記録が CLI 終了と競合して `turn.end` を取りこぼしていた。Stop / StopFailure / Interrupt を同期（`async: false`）にした。回帰テストは `tools/session-analytics/test/hooks.test.ts`。
- **Claude Code の既知の欠落**: `-p` 実行の API エラー・budget 超過では StopFailure / Stop が発火せず `turn.end` が残らない。予算超過は `SessionEnd(reason=other)` のみで、フックから理由を判別できないため推定 `turn.end` は生成しない（未完了スパンとして報告する）。
- **OpenCode**: `--standalone run` では `session.created` がプラグインに届かず `session.start` が欠落するため、最初に観測したセッションイベントから推定補完する。グローバル設定・自動検出ではプラグインインスタンスがプロジェクトごとに分かれるため、推定前に DB の既存 `session.start` を確認して二重記録を防ぐ。モデルの `skill` ツールは `session.skill.activated` を発火しないため、ツールフックの `skill` から `skill.invoke` / `skill.executed` を生成する。
- **次の一手（未着手）**:
  1. Codex は CLI 未導入のため公式記載のみ・実機未検証のまま（`docs/session-analytics-adapters.md`）。
  2. PR #25（コード理解・ブランチ差分・根本原因分析の統合設計、Draft）の P0 指摘対応は据え置き。
