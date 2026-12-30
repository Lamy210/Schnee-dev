# session-analytics イベントアダプター比較（Claude Code / Codex / OpenCode）

最終更新: 2026-12-31

`tools/session-analytics` は、ホストごとのイベントを契約 v1 のメタデータイベントに変換するアダプターを持つ。Claude Code アダプターは既存の `src/recorder.ts` / `bin/hook-recorder.ts` 経路のまま変更しておらず、Codex と OpenCode は `tools/session-analytics/adapters/` に分離して実装している。

> 個人の評価・責任追及には使わない。全アダプターともローカル完結（実行時ネットワークなし）で、プロンプト本文・ツール入力引数・ツール出力・ファイル内容・エラーメッセージ本文は保存しない。保存するのは契約 v1 の許可メタデータのみ。

## 1. 比較表

| 項目 | Claude Code（既存） | Codex | OpenCode |
|---|---|---|---|
| 実装場所 | `bin/hook-recorder.ts`, `src/recorder.ts`, `src/hooks.ts` | `adapters/codex.ts`, `adapters/codex-hook-recorder.ts`, `adapters/codex-install.ts` | `adapters/opencode.ts`, `adapters/opencode-plugin/index.ts` |
| 実装状態 | 既存（変更なし） | 実装済み（公式記載のみ） | 実装済み（公式ドキュメント＋v2.3.2 型定義に基づく） |
| 実機検証状態 | 実機確認（2026-12-31: 実 CLI 2.1.357・一時 settings/DB で 12 hook イベント・契約 14 種別を確認。StopFailure / Interrupt は対話 TUI で確認、`-p` では未発火を観測。非同期フックの取りこぼしは測定範囲で 0 件。詳細: [docs/session-analytics-live-check.md](session-analytics-live-check.md)） | **公式記載のみ・実機未検証**（Codex CLI はこのマシンに未導入） | **一部実機確認**（2026-12-31: v2.3.2 を一時 HOME・一時プロジェクトで実行し、プラグインロードと契約 11 種別を確認。`serve` では `session.created` が届き、`--standalone run` では推定補完。グローバル設定・自動検出・複数プロジェクトの location と start 二重記録防止も確認。skill はツールフックから生成。実ユーザー設定は未変更。詳細: [docs/session-analytics-live-check.md](session-analytics-live-check.md)） |
| 公式ドキュメント（取得日） | https://code.claude.com/docs/en/hooks 、https://code.claude.com/docs/en/tools-reference 、https://code.claude.com/docs/en/skills （2026-12-24） | https://developers.openai.com/codex/hooks 、https://developers.openai.com/codex/config-reference （2026-12-25） | https://opencode.ai/docs/plugins/ 、https://opencode.ai/docs/build/plugins/ 、https://opencode.ai/docs/build/plugins/server/ 、https://opencode.ai/docs/build/plugins/migrate-v1/ 、https://opencode.ai/docs/build/api/ （2026-12-25）。ペイロード型は `@opencode/plugin@2.3.2` / `@opencode/client@2.3.2` の公開型定義（`https://registry.npmjs.org/@opencode/plugin/-/plugin-2.3.2.tgz` 、`https://registry.npmjs.org/@opencode/client/-/client-2.3.2.tgz`、2026-12-25 取得）と照合 |
| 公式イベント／フック名 | `SessionStart`, `SessionEnd`, `UserPromptSubmit`, `Stop`, `StopFailure`, `Interrupt`, `PreToolUse`, `PostToolUse`, `PostToolUseFailure`, `SubagentStart`, `SubagentStop`, `TaskCompleted` | `SessionStart`, `SessionEnd`, `UserPromptSubmit`, `PreToolUse`, `PostToolUse`, `SubagentStart`, `SubagentStop`, `Stop`, `Interrupt` を導入・変換。公式には `PermissionRequest`, `PreCompact`, `PostCompact`, `PreModelRequest`, `PostModelRequest` もあるが未導入・未変換 | `ctx.event.subscribe` の `session.created`, `session.deleted`, `session.execution.started`, `session.execution.succeeded`, `session.execution.failed`, `session.execution.interrupted`, `session.skill.activated`。フックは `ctx.tool.hook("execute.before" / "execute.after")`（`tool: "skill"` を skill イベントへ変換）と `ctx.session.hook("prompt")` |
| 設定の置き場所 | `~/.claude/settings.json`（`CLAUDE_CONFIG_DIR` / `--settings` で上書き） | `$CODEX_HOME/hooks.json`（未設定時 `~/.codex/hooks.json`）。システム・信頼済みプロジェクト・`config.toml` の `[[hooks.*]]` も公式に記載 | `opencode.json(c)` の `plugins`。グローバルは `~/.config/opencode/opencode.json(c)`、プロジェクトは `./opencode.jsonc` / `./.opencode/opencode.jsonc`。`plugins/` ディレクトリ自動検出もある（`~/.config/opencode/plugins/`、`.opencode/plugins/`）。グローバル設定の `plugins` と `~/.config/opencode/plugins/` へのディレクトリシンボリックリンクは v2.3.2 で実機確認済み |
| セッション | `session.start` / `session.end` | `session.start`（`source`: startup/resume/clear/compact/fork） / `session.end`（`reason` は公式に `other` のみ） | `session.created` → `session.start`（`serve` + `run --server` では measured、`--standalone run` では届かないため最初に観測したセッションイベントから1回だけ `confidence: estimated`, `result: inferred` で補完）、`session.deleted` → `session.end`。通常の idle や archive はセッション終了にしない（未削除セッションは `session.end` 欠落） |
| ターン | `user.prompt`, `turn.start`, `turn.end` | `UserPromptSubmit` → `user.prompt` + `turn.start`、`Stop` → `turn.end`(completed)、`Interrupt` → `turn.end`(interrupted) | `execute.before` ではなく `session.execution.started` → `turn.start`、`succeeded`/`failed`/`interrupted` → `turn.end`。`session.hook("prompt")` → `user.prompt` のみ |
| ツール | `PreToolUse`/`PostToolUse`/`PostToolUseFailure` → `tool.start`/`tool.end`/`tool.failure` | `PreToolUse` → `tool.start`、`PostToolUse` → `tool.end`。**`PostToolUseFailure` は公式に無いため `tool.failure` は生成しない** | `execute.before` → `tool.start`、`execute.after` completed → `tool.end` / error → `tool.failure`。`durationMs` はプラグイン内メモリの開始時刻から算出 |
| スキル発動 | `PreToolUse`(`Skill`) → `skill.invoke`、`PostToolUse` → `skill.executed` | **観測不能・生成しない**（公式フックにスキル発動イベントが無い） | ツールフック `execute.before`/`execute.after` の `tool: "skill"`（`input.id`）→ `skill.invoke` / `skill.executed`（モデルの skill ツールでは `session.skill.activated` が届かない実測に対応）。API 直接起動の `session.skill.activated` → `skill.invoke`（`name`, `id` のみ。`text` は読まない） |
| テスト結果（推定） | Bash コマンド + `tool_response` のヒューリスティック（`estimated`） | Bash `PostToolUse` の `tool_input.command` + `tool_response` のヒューリスティック（`estimated`） | `execute.after` の `input.command` + status のヒューリスティック（`estimated`）。tool 名は `bash`/`shell`/`exec_command` を対象 |
| サブエージェント | `agent.start` / `agent.end` | `SubagentStart` / `SubagentStop` → `agent.start` / `agent.end` | 専用のサブエージェントライフサイクルは未変換（子セッションは `session.created.parentID` で `session.start` の `result: fork` になるのみ） |
| スキル提案・却下 | 観測不能（`proposal.shown` を生成しない） | 観測不能（生成しない） | 観測不能（公式イベントに無い。生成しない） |
| tokens / costUsd | 公式 hook 入力に無い（常に不明） | `PostModelRequest` に `token_usage` があると公式記載だがフィールド形状は hooks ページに無く、対応する契約イベント種別も無いため未変換（常に不明）。cost は記載なし | 公式イベントには `session.usage.updated`（`cost`, `tokens`）・`session.usage.recorded`・`session.step.ended` があるが、契約 v1 に usage イベントが無く二重計上を避けるため**未変換**（常に不明） |
| hook.failure | 生成しない（内部エラーはローカル `errors.log`） | 生成しない（内部エラーはローカル `errors.log`） | 生成しない（内部エラーはローカル `errors.log`） |
| task.end | `TaskCompleted` から生成 | 公式フックに `TaskCompleted` が無いため生成しない | 公式イベントに対応するものを未変換 |
| 導入方法 | `scripts/session_analytics.sh install-hooks [--settings <path>] [--apply]` | `node tools/session-analytics/adapters/codex-install.ts install [--hooks <path>] [--apply]`。**既定 dry-run**、`--apply` でバックアップ後に書き込み。Codex 側で `/hooks` を開き review/trust が必要 | `opencode.json(c)` の `plugins` に `tools/session-analytics/adapters/opencode-plugin` の絶対ディレクトリパスを追加（ローカルパスはディレクトリ必須）。手動 opt-in。設定自動作成ツールは無し |
| アンインストール | `uninstall-hooks [--apply]` が自分の handler だけ除去 | `codex-install.ts uninstall [--hooks <path>] [--apply]` が自分の handler だけ除去（他 handler・`description` は保持） | `opencode.json(c)` の `plugins` からエントリを削除（必要なら `purge --all` でデータ削除）。プラグインはユーザー設定を書き換えない |

## 2. Codex アダプターの詳細（公式記載のみ・実機未検証）

### 前提と仮定

- 公式 hooks リファレンス（2026-12-25 取得）では、Codex は `hooks.json` を `$CODEX_HOME/hooks.json`（未設定時 `~/.codex/hooks.json`）、システム、信頼済みプロジェクトの `.codex/hooks.json`、または `config.toml` の `[hooks]` から読み込む。非 managed の hook は `/hooks` で review して trust するまで実行されない。`features.hooks` は既定で有効（`features.codex_hooks` は非推奨エイリアス）。
- アダプターはユーザー単位の `hooks.json` に command hook を追加する。`async: true` を付けるのでセッションを待たせない（`SessionEnd` は公式に常に同期実行）。`timeout` は通常 5 秒、`SessionEnd` / `Interrupt` は公式上限に合わせ 3 秒。
- hook 入力は stdin の JSON 1 個。共通フィールドは `session_id`, `transcript_path`, `cwd`, `hook_event_name`, `model`。ターン系は `turn_id`、ツール系は `tool_name`, `tool_use_id`, `tool_input`, `tool_response`。`transcript_path` は公式に「安定したインターフェースではない」と明記されているため読まない・保存しない。
- **タイムスタンプ**: Codex hook 入力に公式のタイムスタンプフィールドは無いため、レコーダー実行時刻を `ts` に使う。`durationMs` は入力に無いため `tool.end` には入れず、start/end イベントの時刻境界から解析側で算出する（片方が無ければ不明）。
- **`cliVersion`**: Codex hook 入力に公式のバージョンフィールドが無いため、環境変数 `SCHNEE_ANALYTICS_CLI_VERSION` が無ければ `unknown` になる。
- **`PostToolUse` の失敗判定**: 公式に `PostToolUse` は Bash の非ゼロ終了でも実行されるとあるが、失敗を明示するフィールドは無い。`tool_response` はテスト結果推定のためメモリ内でだけ失敗らしさを判定し、本文は保存しない。`tool.failure` は生成しない。
- **`Interrupt` の理由**: 公式入力に理由フィールドが無いため `errorClass: interrupt:unknown` とする。
- **`SessionEnd` の理由**: 公式に現在は常に `reason: "other"`。
- **未対応イベント**: `PermissionRequest`, `PreCompact`, `PostCompact`, `PreModelRequest`, `PostModelRequest` は公式にあるが変換先の契約イベントが無い、または `tool_usage` の形状が hooks ページに無いため未変換。`PostModelRequest` の `error` 本文も読まない。これら構造的に妥当な公式未対応イベント（`session_id` と `hook_event_name` があるもの）はレコーダーが正常にスキップし、`errors.log` を作成しない。壊れた JSON、`session_id`／`hook_event_name` 欠落、未知イベント名は従来どおりローカルにエラー記録する。

### 導入・アンインストール

`~/.codex` を触らずに一時ディレクトリで確認する例（このタスクでは実際の `~/.codex` は変更していない）:

```bash
# dry-run（何も書かない。差分だけ表示）
node tools/session-analytics/adapters/codex-install.ts install --hooks /tmp/codex-hooks-demo/hooks.json

# 一時ファイルへ適用（バックアップと 0600 の新規ファイル）
mkdir -p /tmp/codex-hooks-demo
node tools/session-analytics/adapters/codex-install.ts install --hooks /tmp/codex-hooks-demo/hooks.json --apply

# アンインストール（dry-run → 適用）
node tools/session-analytics/adapters/codex-install.ts uninstall --hooks /tmp/codex-hooks-demo/hooks.json
node tools/session-analytics/adapters/codex-install.ts uninstall --hooks /tmp/codex-hooks-demo/hooks.json --apply
```

実ユーザーで opt-in する場合（未実行）: `--hooks` を省略すると `$CODEX_HOME/hooks.json`（未設定時 `~/.codex/hooks.json`）が対象になる。適用後に Codex CLI で `/hooks` を開き、`schnee-session-analytics-codex` の hook を確認・信頼する。解除は同じ `uninstall --apply` で、このツールの handler だけを除く。`--apply` は既存ファイルを `hooks.json.bak-<UTC時刻>` にコピーしてから一時ファイル経由で置き換え、既存のパーミッションを保持する。自分かどうかの判定は正確なタグ token `schnee-session-analytics-codex` または正規の `adapters/codex-hook-recorder.ts` パス完全一致のみ。

## 3. OpenCode アダプターの詳細（一部実機確認）

### 前提と仮定

- インストール済み `opencode --version` は **v2.3.2**。公式ドキュメント（2026-12-25 取得）の V2 プラグイン形式 `Plugin.define({ id, async setup(ctx) })` に従う。V1 の `"tool.execute.before"` 形式は V2 では動かないと公式 migration ガイドに明記されている。
- プラグインのエントリは `tools/session-analytics/adapters/opencode-plugin/index.ts`。ローカルプラグインはディレクトリ指定が必須（単一ファイル指定は無視される）と公式にあるため、`opencode.json(c)` の `plugins` には **`adapters/opencode-plugin` ディレクトリ**を指定する。
- イベント購読は `ctx.event.subscribe({ types, signal })` の公開イベントストリーム。イベント封筒は実測で `{ id, created, type, location?, durable?, metadata?, data }`。`created` は数値。アダプターはミリ秒として解釈し、小さい値は秒として扱う防御も入れるが、公式ページに単位の明記は無いため実機未検証。解釈できない場合は `now()` にフォールバックする。`session.created` は top-level `location.directory` と `data.location.directory` の両方を持ち、durable 系イベントにも top-level `location.directory` が付く。一方 `session.execution.started` / `session.execution.succeeded` / `session.usage.updated` / `session.text.delta` には `location` が付かなかった。ツールフックとプロンプトフックの入力にも `location` / `cwd` / `directory` キーは無い。
- ツールフックは `ctx.tool.hook("execute.before", cb)` と `ctx.tool.hook("execute.after", cb)`。V2 型定義上のフィールドは `tool`, `sessionID`, `agent`, `messageID`, `id`, `input`、`after` は `status: "completed"` + `result` または `status: "error"` + `error`。プラグインは `tool`, `sessionID`, `id`, `status`（とテスト判定のため `input.command` をメモリ内だけ）を使い、`input` の他の値・`result`・`error` は保存しない。
- プロンプト取得は `ctx.session.hook("prompt", cb)`。ドキュメントのフィールドは `sessionID`, `messageID`, `prompt.text`, `prompt.files`, `prompt.agents`, `prompt.skills`, `metadata`, `delivery`。アダプターは `sessionID` と `messageID` だけを使い、本文・添付・選択スキルは読まない・保存しない。このフックは prompt admission 時に走り、synthetic/shell/compaction/move では走らないと公式に記載。
- `cliVersion` は公式ドキュメントの例にある `ctx.app.version` を実行時に使い、無ければ環境変数 `SCHNEE_ANALYTICS_CLI_VERSION`、無ければ `unknown`。
- プラグインは OpenCode サーバープロセス内で動き、既存のローカル JSONL spool（`incoming.jsonl`）と SQLite（`events.sqlite`）へ書き込む。`SCHNEE_ANALYTICS_DB`、`SCHNEE_ANALYTICS_DISABLED`、data dir の `config.json`（`disabled` / `excludedRepos`）を尊重する。公式ドキュメントにあるとおり `ctx.location` はプラグインインスタンスの location であり、受け取る全セッション／イベントの location ではないため、リポジトリと `excludedRepos` の判定には **イベントごとの `location.directory`（`session.created` は `data.location.directory` も）を優先**し、セッション ID ごとのディレクトリを記録してイベント・ツールフック・プロンプトフックで使う。無い場合だけ `ctx.location.directory` にフォールバックする。保存する `repo` は basename のみで、除外判定のフルパスはメモリ内だけで使い保存しない。失敗時は `errors.log` に安全なエラー種別だけを残し、OpenCode へは例外を投げない（フックをブロックしない）。グローバル設定・自動検出では `serve` の1プロセス内でプロジェクト（location）ごとにプラグインインスタンスが作られ、別インスタンスが同じセッションのイベントを観測し得る。`session.start` の推定補完は SQLite に同じセッションの start が既に無い場合だけ行い、measured start との二重記録を防ぐ。
- イベント／フックのコールバックはすべて try/catch し、登録 API 自体が失敗しても他を続ける。プラグインの `setup` はクリーンアップ関数（`AbortController.abort()`）を返す。
- 実機（2026-12-31、v2.3.2）では `opencode serve` + `opencode run --server` では `session.created` が届き `session.start(result=created, measured)` が記録されたが、`--standalone run` では `session.created` が届かず、セッションイベントにも `location` が付かなかった。そのため `createOpenCodePlugin` は最初に観測したセッションイベントから `session.start` を1セッション1回だけ推定補完する（`confidence: estimated`, `result: inferred`, `evidenceRef` は最初のイベント ID）。`session.created` が届いた場合は measured の start を優先し、重複 start は記録しない。実測では `ctx.location.directory` フォールバックで `repo` が記録された。
- 実機（2026-12-31 追加、v2.3.2）ではグローバル設定 `~/.config/opencode/opencode.json` の `plugins` 配列、および `~/.config/opencode/plugins/schnee-session-analytics` から `adapters/opencode-plugin` へのディレクトリシンボリックリンク（自動検出）の両方で、ローカル設定の無いプロジェクトにプラグインがロードされた（`--standalone run` で `repo=workA` / `repo=workB`、イベント4件、`errors.log` なし）。`serve` で2プロジェクトを扱うとプロジェクトごとにプラグインインスタンスが作られ、`ctx.location.directory` はそれぞれのプロジェクトを指した。`session.created` の top-level と `data` の `location.directory`、durable イベントの top-level `location.directory` を確認し、location の無いイベントは登録済みセッションディレクトリまたは `ctx.location.directory` で補完された。別インスタンスの measured start と推定 start が二重になる不具合を修正し、修正後は各セッション1件の start（`created/measured` または `inferred/estimated`）になった。
- モデルの `skill` ツール実行では `session.skill.activated` がプラグイン／一時プローブに届かなかった（`tool: "skill"` のツールフックは発火する）。一方 `opencode api experimental.session.skill` の直接起動では `session.skill.activated` が発火した。そこで `mapOpenCodeToolHook` は `tool: "skill"` の `input.id` を `skill` として `skill.invoke` / `skill.executed` に変換し、通常の `session.skill.activated` 変換は残している。`input` の本文や `text` は保存しない。

### 観測できるもの・できないもの（OpenCode）

- **観測して変換する**: セッション開始（`serve` の `session.created`、届かない場合は最初の観測イベントから推定補完）・削除、実行（ターン）開始・成功・失敗・中断、ユーザープロンプト受理の有無（本文なし）、ツール開始・終了・失敗と前後時刻からの `durationMs`、スキル発動・実行完了（モデルの `skill` ツールはツールフックから、API 直接起動は `session.skill.activated` から）、Bash 系ツールのテスト実行の推定成否（`confidence: estimated`）。実機では `session.start`（created または推定）, `session.end`（deleted）, `user.prompt`, `turn.start`, `turn.end`（completed / error / interrupted）, `tool.start`, `tool.end`, `tool.failure`, `test.result`（passed）, `skill.invoke`, `skill.executed` の 11 種別を確認した。
- **観測できるが未変換（意図的なギャップ）**: `session.usage.updated` / `session.usage.recorded` / `session.step.ended` の `cost` と `tokens`。契約 v1 に usage 専用イベントが無く、ターンやツールに付けると合計が二重計上になるため、現時点では tokens/costUsd を保存しない（レポートでは不明）。`session.status`、`session.idle`、`session.archived`、`session.forked`、`session.compaction.*`、`session.tool.*` API イベントも未変換。
- **観測できない／生成しない**: スキル提案・却下（`proposal.shown`）、`hook.failure`、`task.end`、サブエージェントの開始・終了（`agent.start`/`agent.end`）、`session.inbox/*` の詳細、ツール以外のテスト結果。`skill.executed` は公式イベントには無いが、`skill` ツールの `execute.after` フックから生成する。

### 導入・アンインストール（すべて opt-in、実ユーザー設定は変更しない）

一時プロジェクト設定の例（一時ディレクトリで実行済み。実ユーザー設定は未変更。パスはリポジトリの絶対パスに置き換える）:

```bash
mkdir -p /tmp/opencode-adapter-demo/.opencode
cat > /tmp/opencode-adapter-demo/.opencode/opencode.jsonc <<'JSON'
{
  "$schema": "https://opencode.ai/config.json",
  "plugins": ["/absolute/path/to/Schnee-dev/tools/session-analytics/adapters/opencode-plugin"]
}
JSON
```

- **有効化**: 上記のようにプロジェクトまたはグローバルの `opencode.json(c)` の `plugins` 配列へ `adapters/opencode-plugin` の絶対ディレクトリパスを追加する（公式にローカルパスはディレクトリ必須）。グローバル設定は `~/.config/opencode/opencode.json` への `plugins` 追加、または `~/.config/opencode/plugins/schnee-session-analytics` を `adapters/opencode-plugin` ディレクトリへのシンボリックリンクにして自動検出させる方法の両方を v2.3.2 の一時 HOME で実機確認した。このプラグインは親ディレクトリの `../opencode.ts` を import するため、単純コピーではなくリポジトリ内ディレクトリを指定・リンクする。グローバル設定はプロジェクトごとにプラグインインスタンスが作られ、同じ DB を共有する。
- **無効化**: 設定の `plugins` からエントリを削除する（OpenCode を再起動またはリロード）。環境変数 `SCHNEE_ANALYTICS_DISABLED=1` または data dir の `config.json` の `disabled: true` でも記録を止められる。
- **アンインストール**: `plugins` からエントリを削除し、必要なら `./scripts/session_analytics.sh purge --all` で保存済みイベントを削除する。OpenCode 側の設定以外にインストーラーが書き込むファイルは無い。実ユーザーの `~/.config/opencode` はこのタスクで変更・テストしていない。
- **データ**: 既定 DB は `~/.local/share/schnee-dev/session-analytics/events.sqlite`。ローカルのみで、プラグイン実行時にネットワーク送信はしない。`errors.log` の内部エラーはエラー名／コードのみで、例外メッセージ本文（プロンプトやツール内容を含み得る）は書かない。

## 4. 共通の制約・未検証事項

- Codex は **公式記載のみ・実機未検証**。`codex` バイナリはこのマシンに存在せず、実セッションでのフック発火・`/hooks` の trust フロー・`hooks.json` の読み込みは確認していない。テストは公式スキーマに基づく架空 payload と一時ファイルのみ。
- OpenCode は v2.3.2 で一時 HOME・一時プロジェクトを使って**プラグインロードと契約 11 種別を実機確認済み**（2026-12-31）。`serve` では `session.created`、`session.execution.failed` / `interrupted`、API 直接起動の `session.skill.activated` を確認し、モデルの `skill` ツールはツールフックから `skill.invoke` / `skill.executed` に変換する。`--standalone run` では `session.created` が届かないため `session.start` を推定補完する。グローバル設定の `plugins` と `~/.config/opencode/plugins/` 自動検出、`serve` の複数プロジェクトでの location と start 二重記録防止も実機確認した（`docs/session-analytics-live-check.md` 4.3）。実ユーザー設定は変更していない。
- Claude Code 既存アダプターのイベント変換は変更していない（2026-12-30 に Stop / StopFailure / Interrupt の hook を同期実行へ変更）。Claude Code は実 CLI 2.1.357・一時 settings/DB で 12 hook イベント・契約 14 種別を確認した（2026-12-31。StopFailure / Interrupt は対話 TUI で確認し、`-p` では未発火を観測。非同期フックの取りこぼしは測定範囲で 0 件、予算超過は `SessionEnd(reason=other)` のみで `turn.end` 欠落）。詳細: [docs/session-analytics-live-check.md](session-analytics-live-check.md)。提案の観測不能、tokens/cost 不明などは `docs/session-analytics.md` のまま。
- 3 アダプターとも、保存前に契約 v1 の全文字列へ秘密情報の伏字（`[REDACTED...]`）・制御文字除去・長さ制限を適用し、未知の追加フィールドは破棄する。`eventId` はホスト・セッション・イベント種別・識別子（OpenCode はイベント ID／ツール呼び出し ID／messageID、Codex は `tool_use_id`／`turn_id` 等）の SHA-256 先頭で、再送時は SQLite の主キーで冪等に無視される（JSONL spool には重複行が残り得るが `ingest` で冪等）。
- `PostToolUse` / `execute.after` のテスト成否推定はコマンド文字列の正規表現とステータス／出力の失敗らしさによるヒューリスティックであり、テストランナー以外の失敗や出力形式の違いを取りこぼす可能性がある。コマンド・出力本文は保存しない。
- SQLite 書き込み失敗時は JSONL spool を残して exit 0 / 例外なしで退避する（Codex recorder は exit 0、OpenCode plugin は例外なし）。自動再取り込みはしない。必要なら `./scripts/session_analytics.sh ingest <data-dir>/incoming.jsonl` を実行する。
- 既存の `ingest` は、どのホストでも契約 v1 JSONL を直接取り込める（Codex の transcript JSONL を変換するコンバーターは提供しない。`transcript_path` は公式に不安定な内部形式とされているため読まない）。
