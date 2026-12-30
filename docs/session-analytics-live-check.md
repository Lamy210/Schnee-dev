# session-analytics 実機ライブ確認（Claude Code 2.1.357）

実施日: 2026-12-31（ローカル日付。以下の ISO タイムスタンプは UTC 表記のため 2026-12-30T19:xxZ 台）
検証時の作業ツリー: `main` + 本変更（`tools/session-analytics/src/hooks.ts` の Stop 系同期化、未コミット）
結果: **一部実機確認（10 event types in temp DB）**。Stop / tool / skill / tool 失敗イベントを確認した。StopFailure / Interrupt / SubagentStart / SubagentStop / TaskCompleted / test.result は未確認。

- 2026-12-25 の初回実機確認では API 残高エラーで `Stop` / tool / skill イベントが BLOCKED だった。今回は一時設定へプロバイダ設定をコピーして API を利用可能にし、同じ隔離方針で再実行した。
- 再実行で `Stop`（`turn.end`）が一部セッションで欠落することを確認した。`async: true` の Stop 系フックが CLI 終了と競合するためで、Stop / StopFailure / Interrupt を同期実行（`async: false`）に変更すると 3/3 セッションで記録された。インストーラ修正後の最終確認でも skill 呼び出しと `turn.end` が同時に記録された。

## 1. 環境・バージョン

| 項目 | 値 |
|---|---|
| `claude --version` | `2.1.357 (Claude Code)` |
| モデル | `deepseek-v4.1-flash`（stderr に `unrecognized_model` 警告が出るが実行は成功） |
| Node.js（doctor 表示） | `v24.18.0` |
| OS | macOS（darwin） |
| リポジトリ | `/Users/lamy210/dev/github/Schnee-dev` |
| 一時作業ディレクトリ | `/private/var/folders/db/9m5g2l6172gg7sxx12wdbfn80000gn/T/opencode/sa-live-v716cQ`（認証切り分け）、`sa-live-moyDc2`（修正前後の検証）、`sa-final-1hsTrW`（修正後インストーラの最終確認）。確認後に削除済み |

## 2. 安全・隔離（実ユーザー領域を変更していないこと）

- 実 DB は一切使っていない。全コマンドで `--db <tmp>/events.sqlite` または環境変数 `SCHNEE_ANALYTICS_DB=<tmp>/events.sqlite` を指定し、レコーダーもこの環境変数を継承した。
- 実設定 `~/.claude/settings.json` は変更していない。作業前後で一致:
  - SHA-256: `128b2f7efdc8ea4de916519853d6309c2d57bf1d47d5be29e65d2075adbc1d61`
  - サイズ・mtime: 4420 bytes、`Dec 28 07:44:10 2026`
  - 実設定に `schnee-session-analytics` タグは 0 件、トップレベルに `hooks` キーは無い
- 既定 DB ディレクトリ `~/.local/share/schnee-dev/session-analytics` は作業前から存在せず、作業後も存在しないことを確認した。
- 一時設定は実設定をコピーして権限 `600` にし、`install-hooks --apply` で 12 イベントの hooks を追加した。設定内容・秘密値（トークン等）は表示・記録していない。
- `--restricted` は実設定のプロバイダ設定（`env` / `model`）も無視するため、空の `{}` 一時設定では API が HTTP 400 `Credit balance is too low` で失敗した（その実行でも `session.start` / `user.prompt` / `turn.start` / `session.end` の 4 イベントは記録）。プロバイダ設定をコピーした一時設定 + `--restricted` では API が成功した。
- `--restricted` はユーザーの `~/.claude/skills` も見えないため、skill 呼び出しの検証だけは空の一時作業ディレクトリ（`<tmp>/work`）から `--settings <tmp>/settings.json` を渡して `--restricted` なしで実行した。実設定には hooks が無いことを確認済みで、発火したのは一時設定の hooks だけ。プロジェクト設定を避けるため作業ディレクトリは空の一時ディレクトリにした。

## 3. 実行コマンドと結果

### 3.1 修正前（全フック `async: true`）の実測

一時 DB `sa-live-moyDc2/events.sqlite`。`--allowedTools` は指定したツールだけ許可（未指定は制限なし）。すべて `--max-budget-usd 0.10〜0.30`。

| セッション | 実行内容 | 結果 | 記録された主なイベント | `turn.end` |
|---|---|---|---|---|
| `f4f7c9f0` | `Reply with exactly: OK`（`--restricted`、cwd=リポジトリ） | OK、1 turn、成功 | session.start → user.prompt → turn.start → turn.end → session.end | あり |
| `993534ef` | Read で `README.md` を読む（`--restricted`、`--allowedTools Read`） | `# Schnee-dev`、2 turns、成功 | 上記 + tool.start(Read) → tool.end(Read, 6.0ms) | あり |
| `7bcdbf1e` | `--restricted` で schnee-review を Skill 起動（cwd=リポジトリ、`--allowedTools Skill`） | `budget_exhausted`（exit 1） | tool.start/tool.end(Glob×2, 39.0/35.0ms)、tool.start(Read)、session.end（skill イベントなし） | なし |
| `43fe716d` | schnee-review を Skill 起動（`--restricted` なし、cwd=`work`、`--allowedTools Skill`） | DONE、3 turns、成功 | session.start → user.prompt → turn.start → skill.invoke(schnee-review) → skill.executed(completed, 13.0ms) → session.end | **なし** |
| `61810b02` | 存在しないファイルを Read（`--restricted` なし、cwd=`work`、`--allowedTools Read`） | DONE、2 turns、成功 | session.start → user.prompt → turn.start → tool.start(Read) → tool.failure(Read, 8.0ms, `tool_failure`) → session.end | **なし** |
| `368af893` | `Reply with exactly: OK`（`--restricted`、cwd=`work`） | OK、1 turn、成功 | session.start → user.prompt → turn.start → turn.end → session.end | あり |
| `779f9d4c` | `--restricted` で schnee-review を Skill 起動（cwd=`work`、`--allowedTools Skill`） | スキルが見えず拒否応答、1 turn、成功 | session.start → user.prompt → turn.start → session.end（skill イベントなし） | **なし** |

- 7 セッション中 `turn.end` は 3 セッションだけで、4 セッションで欠落した。
- ターン正常完了の成功セッションでも欠落した（`43fe716d` / `61810b02` / `779f9d4c`）。`session.end` は全 7 セッションで記録された。
- 一方、`PreToolUse` / `PostToolUse` / `PostToolUseFailure`（`async: true`）は `tool.start` / `tool.end` / `tool.failure`、および `PreToolUse(Skill)` / `PostToolUse(Skill)` は `skill.invoke` / `skill.executed` として記録された。

### 3.2 切り分け（一時設定の Stop / StopFailure / Interrupt だけ同期化）

`sa-live-moyDc2/settings.json` の Stop / StopFailure / Interrupt の自前 handler だけ `async: false` に書き換え（リポジトリ・実設定は未変更）、同じ一時 DB へ 3 セッション追加:

| セッション | 実行内容 | 記録されたイベント | `turn.end` |
|---|---|---|---|
| `d9e66534` | schnee-review を Skill 起動（`--restricted` なし、cwd=`work`、`--allowedTools Skill`） | session.start → user.prompt → turn.start → skill.invoke → skill.executed(completed, 14.0ms) → turn.end(completed) → session.end | あり |
| `bcaeff63` | 存在しないファイルを Read（`--restricted` なし、cwd=`work`、`--allowedTools Read`） | session.start → user.prompt → turn.start → tool.start(Read) → tool.failure(Read, 13.0ms) → turn.end(completed) → session.end | あり |
| `7becc95b` | `Reply with exactly: OK`（`--restricted`、cwd=`work`） | session.start → user.prompt → turn.start → turn.end(completed) → session.end | あり |

3/3 セッションで `turn.end` が記録された。

### 3.3 インストーラ修正後の最終確認（一時 DB `sa-final-1hsTrW`）

`tools/session-analytics/src/hooks.ts` で `Stop` / `StopFailure` / `Interrupt` を同期（`async: false`）、それ以外を `async: true` とする修正後、新しい一時設定へ `install-hooks --settings <tmp>/settings.json --apply` を実行:

- `install-hooks: 追加=12 更新=0`（12 イベント）
- 生成された handler: `Stop` / `StopFailure` / `Interrupt` は `async: false`、`PreToolUse` / `SessionEnd` などは `async: true`、すべて `timeout: 5`
- 一時作業ディレクトリ `<tmp>/work` から schnee-review を Skill 起動（`--allowedTools Skill`、`--max-budget-usd 0.30`、`--max-turns 5`）→ 結果 `DONE`、3 turns、成功、セッション `11a47d42-7698-4f0a-b70a-5daed5296b49`
- 記録イベント（7 件、すべて `cli: "claude-code"` / `cliVersion: "2.1.357"` / `confidence: "measured"`）:
  1. `session.start`（`result: startup`）
  2. `user.prompt`（`result: submitted`）
  3. `turn.start`（`result: started`）
  4. `skill.invoke`（`tool: Skill`, `skill: schnee-review`, `result: started`）
  5. `skill.executed`（`tool: Skill`, `skill: schnee-review`, `result: completed`, `duration_ms: 20.0`）
  6. `turn.end`（`result: completed`）
  7. `session.end`
- 実設定の SHA-256 は作業前後で一致し、既定 DB ディレクトリは存在しないまま。

## 4. 観測されたイベント・未確認

実機で記録を確認したイベント種別（計 10）:

- セッション: `session.start`, `session.end`, `user.prompt`, `turn.start`, `turn.end`（completed）
- ツール: `tool.start`, `tool.end`（Read）, `tool.failure`（存在しないファイルの Read、`error_class: tool_failure`）
- スキル: `skill.invoke`, `skill.executed`（schnee-review）

未確認（実機で発火を確認できていない）:

- `StopFailure` → `turn.end`（error）、`Interrupt` → `turn.end`（interrupted）
- `SubagentStart` / `SubagentStop` → `agent.start` / `agent.end`
- `TaskCompleted` → `task.end`
- `test.result`（Bash のテストコマンド実行を伴うセッション）
- `SessionEnd` は全実行で記録されたが、`async: true` のまま長時間セッションで遅延・取りこぼしが無いかは未確認。
- `Stop` 系の `StopFailure` / `Interrupt` は同期化したが、実機でその分岐自体は未発火。

## 5. doctor / report / export の結果（最終確認 `sa-final-1hsTrW`）

- doctor（終了コード 0）: `db exists: yes`、`disabled: no`、`recorder script あり`、`errors.log: 0 行`、`spool (incoming.jsonl): 2440 bytes`、`settings valid JSON: yes`、`hooks 導入済みイベント（12）`、`hooks 未導入イベント: なし`、`hooks 状態: 導入済み（コマンド一致）`、`events: 7（sessions=1, first=2026-12-30T19:10:51.135Z, last=2026-12-30T19:10:58.888Z）`、`quarantine: 0`、`sync_state: 0`、`hook tag: schnee-session-analytics`
- report（`report --format json`、終了コード 0）: `counts.events: 7`、`byType` は 7 種別が各 1、`turns: 1`、`tools: 0`、`skillsInvoked: 1`、`skillsExecuted: 1`、`proposals: 0`、`testResults: 0`、`elapsed.unionMs: 7381`、`elapsed.wallSpanMs: 7753`、`elapsed.gapMs: 372`、`skills` に schnee-review（invoked 1 / executed 1 / completed 1 / failed 0）、`hookFailures.count: 0`
- export（終了コード 0）: 契約 v1 JSONL を 7 行出力
- `errors.log` は生成されず、隔離（quarantine）0 件、spool は 2440 bytes。

## 6. 原因と修正・次の一手

- **原因**: `install-hooks` が全 12 イベントの handler に `async: true` を付けていた。`Stop` は CLI の終了直前に発火するため、非同期の子プロセスが記録を終える前に終了して `turn.end` を取りこぼすことがある（修正前は 7 セッション中 4 セッションで欠落）。`PreToolUse` 等の実行中イベントは非同期でも記録できていた。
- **修正**: `Stop` / `StopFailure` / `Interrupt` は `async: false` で同期実行にし、インストーラは旧 `async: true` 設定を更新する（`SYNC_HOOK_EVENTS`、`tools/session-analytics/src/hooks.ts`）。回帰テストは `tools/session-analytics/test/hooks.test.ts`（同期設定と旧設定からの更新）。
- **次の一手（未着手）**:
  1. SubagentStart/Stop・TaskCompleted・test.result・StopFailure・Interrupt を実機で発火させる。
  2. 長時間セッション・複数フック並列時の `async: true` イベント（tool/skill 等）の取りこぼし有無を測る。
  3. Codex / OpenCode は実機未検証のまま（`docs/session-analytics-adapters.md`）。
