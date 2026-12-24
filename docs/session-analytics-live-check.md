# session-analytics 実機ライブ確認（Claude Code 2.1.357）

実施日: 2026-12-25（ローカル日付。以下の ISO タイムスタンプは UTC 表記のため 2026-12-24T22:27Z 台）
対象ブランチ: `feat/analytics-adapters-eval`
結果: **一部実機確認（PARTIAL: 4 event types in temp DB）/ Stop・tool・skill イベントは BLOCKED（API credit error）**

- 実 Claude Code CLI が一時 settings のフックを読み込み、レコーダーが一時 DB へ 4 種別（`session.start` / `user.prompt` / `turn.start` / `session.end`）のイベントを書くところまでは**実機で確認できた**。
- ただしモデル API がアカウント残高エラー（HTTP 400 `Credit balance is too low`）で失敗したため、正常なターン完了（`Stop` → `turn.end`）とツール／スキル実行（`PreToolUse` / `PostToolUse` 等）は発火させられなかった。**Stop / tool / skill イベントは BLOCKED** として未確認のまま残す。成功したように見せかけない。
- QA レビューでの指摘（doctor の集計範囲と spool バイト数）を受け、一時隔離のまま最初から再実行して実測値を取り直した。以下はすべて再実行で取得した値。

## 1. 環境・バージョン

| 項目 | 値 |
|---|---|
| `claude --version` | `2.1.357 (Claude Code)` |
| Node.js（doctor 表示） | `v24.18.0` |
| OS | macOS（darwin） |
| リポジトリ | `/Users/lamy210/dev/github/Schnee-dev` |
| 一時作業ディレクトリ | `/private/var/folders/db/9m5g2l6172gg7sxx12wdbfn80000gn/T/opencode/sa-live-rerun-vjabBf`（確認後に削除済み） |

## 2. 安全・隔離（実ユーザー領域を変更していないこと）

- 実 DB は一切使っていない。全コマンドで `--db <tmp>/events.sqlite` または環境変数 `SCHNEE_ANALYTICS_DB=<tmp>/events.sqlite` を指定し、レコーダーもこの環境変数を継承した。
- 実設定 `~/.claude/settings.json` は変更していない。再実行前後で SHA-256 とサイズ・mtime が一致:
  - 前: `cb849095ccd12822d4080be220570c7f3232dec78c71861f0dbb536e28dee383`、3696 bytes、`Dec 10 01:19:43 2026`
  - 後: `cb849095ccd12822d4080be220570c7f3232dec78c71861f0dbb536e28dee383`、3696 bytes、`Dec 10 01:19:43 2026`
  - 実設定に `schnee-session-analytics` タグは 0 件。トップレベルに `hooks` キーも無い（grep で確認。内容は出力していない）。
- 既定 DB ディレクトリ `~/.local/share/schnee-dev/session-analytics` は作業前から存在せず、作業後も存在しないことを確認した。
- Claude Code セッション実行時は `--restricted` を併用し、ユーザー・プロジェクト・ローカルの settings を読み込まず、`--settings <tmp>/settings.json` だけが有効になるようにした（`--restricted` は `--settings` と managed settings を残し、user/project/local settings を無視する）。リポジトリ側 `.claude/settings.local.json` も読み込まれていない。
- settings と秘密情報の内容は表示・記録していない。API キー等の値も本文に含めていない。

## 3. 実行コマンドと結果

### 3.1 実設定の前確認

```bash
claude --version
shasum -a 256 ~/.claude/settings.json
stat -f '%Sm %z %N' ~/.claude/settings.json
grep -c "schnee-session-analytics" ~/.claude/settings.json   # 0
ls -la ~/.local/share/schnee-dev/session-analytics           # No such file or directory
```

### 3.2 一時 settings への hook 導入

```bash
TMP=$(mktemp -d .../opencode/sa-live-rerun-XXXXXX)
echo '{}' > "$TMP/settings.json"; chmod 600 "$TMP/settings.json"
bash scripts/session_analytics.sh install-hooks --settings "$TMP/settings.json" --apply
```

結果（終了コード 0）:

- `install-hooks: 追加=12 更新=0`
  - 追加イベント: `SessionStart, SessionEnd, UserPromptSubmit, Stop, StopFailure, Interrupt, PreToolUse, PostToolUse, PostToolUseFailure, SubagentStart, SubagentStop, TaskCompleted`
- バックアップ作成: `settings.json.bak-2026-12-24T22-27-34-776Z`（既存ファイルを適用前にコピー。権限 `600` を引き継ぎ）
- 一時 settings は 4011 bytes、権限 `600`
- handler は `node '<repo>/tools/session-analytics/bin/hook-recorder.ts' --tag schnee-session-analytics`、`timeout: 5`、`async: true`
- 参考: 初回検証時の dry-run では `dry-run（ファイルは変更していません）` を表示しファイル未変更であること、`--apply` で同じ 12 イベントが追加されることを確認済み。

### 3.3 実セッション（1回目・最小プロンプト）

```bash
TMP=<上記一時ディレクトリ>
export SCHNEE_ANALYTICS_DB="$TMP/events.sqlite"
export SCHNEE_ANALYTICS_CLI_VERSION="$(claude --version | awk '{print $1}')"
claude -p "Reply with exactly: OK" \
  --settings "$TMP/settings.json" \
  --restricted \
  --output-format json \
  --max-budget-usd 0.10 \
  > "$TMP/run1.out" 2> "$TMP/run1.err"
```

結果（終了コード 1）:

```json
{
  "type": "result",
  "subtype": "success",
  "is_error": true,
  "num_turns": 1,
  "api_error_status": 400,
  "api_error_type": "invalid_request_error",
  "api_error_origin": "first_party",
  "terminal_reason": "api_error",
  "result": "Credit balance is too low · Add funds: clau.de/add-funds"
}
```

- stderr は空（0 bytes）。セッション ID `ca084347-f2db-4117-8663-d8b5eb5ccc25`。
- モデル応答を得る前の API エラーだが、**フックは発火し記録された**。
- この時点（1 セッション終了後）の実測:
  - `events.sqlite` のイベント数: 4（セッション 1）
  - `incoming.jsonl`: 1289 bytes
  - `doctor`: `events: 4（sessions=1, first=2026-12-24T22:27:39.230Z, last=2026-12-24T22:27:40.165Z）`

### 3.4 リトライ（1回のみ・同一条件）

```bash
claude -p "Reply with exactly: OK" --settings "$TMP/settings.json" \
  --restricted --output-format json --max-budget-usd 0.10 \
  > "$TMP/run2.out" 2> "$TMP/run2.err"
```

結果: 終了コード 1。同じ HTTP 400 `Credit balance is too low`（`terminal_reason: api_error`）。セッション ID `4069eb6a-951e-47d1-a917-656ca719db88`。stderr は空（0 bytes）。

- 2 セッション終了後の実測:
  - `events.sqlite` のイベント数: 8（2 セッション × 4）
  - `incoming.jsonl`: 2578 bytes（1 セッションあたり 1289 bytes × 2。1 セッション分が 1289 bytes であることは 3.3 の時点で実測）
  - `doctor`: `events: 8（sessions=2, first=2026-12-24T22:27:39.230Z, last=2026-12-24T22:27:45.958Z）`

### 3.5 確認コマンド

```bash
bash scripts/session_analytics.sh doctor --db "$TMP/events.sqlite" --settings "$TMP/settings.json"
bash scripts/session_analytics.sh report --format json --db "$TMP/events.sqlite"
bash scripts/session_analytics.sh report --db "$TMP/events.sqlite"
bash scripts/session_analytics.sh export --db "$TMP/events.sqlite"
sqlite3 "$TMP/events.sqlite" "select type, count(*) from events group by type order by type;"
```

補足: ヘルプ記載の正しい指定は `report --format json`。`report --json` はエラーにならず Markdown を出力した（JSON にはならない）ため、JSON 取得には `--format json` を使った。

## 4. 観測されたイベント

2 セッション × 4 イベント = 計 8 イベント。全イベント `cli: "claude-code"`、`cliVersion: "2.1.357"`、`repo: "Schnee-dev"`、`confidence: "measured"`。

| セッション | 時刻（UTC） | イベント | 主なメタデータ |
|---|---|---|---|
| `ca084347-…` | 2026-12-24T22:27:39.230Z | `session.start` | `result: startup` |
| `ca084347-…` | 2026-12-24T22:27:39.299Z | `user.prompt` | `result: submitted`, `turnId: 4b2a6e94-…` |
| `ca084347-…` | 2026-12-24T22:27:39.299Z | `turn.start` | `result: started`, 同上 `turnId` |
| `ca084347-…` | 2026-12-24T22:27:40.165Z | `session.end` | `result: other`, 同上 `turnId` |
| `4069eb6a-…` | 2026-12-24T22:27:45.040Z | `session.start` | `result: startup` |
| `4069eb6a-…` | 2026-12-24T22:27:45.071Z | `user.prompt` | `result: submitted`, `turnId: ede0edab-…` |
| `4069eb6a-…` | 2026-12-24T22:27:45.071Z | `turn.start` | `result: started`, 同上 `turnId` |
| `4069eb6a-…` | 2026-12-24T22:27:45.958Z | `session.end` | `result: other`, 同上 `turnId` |

種別カウント（8 件全体）: `session.start` 2、`user.prompt` 2、`turn.start` 2、`session.end` 2。

- **発火確認できたフック**: `SessionStart` → `session.start`、`UserPromptSubmit` → `user.prompt` と `turn.start`、`SessionEnd` → `session.end`。
- **発火しなかった（できなかった）もの**: `Stop` → `turn.end`、`StopFailure` → `turn.end(error)`、`PreToolUse` / `PostToolUse` / `PostToolUseFailure` → `tool.*` / `skill.*` / `test.result`、`SubagentStart` / `SubagentStop`、`TaskCompleted`、`Interrupt`。API エラーでモデルが応答・ツール呼び出しを行う前に CLI が終了したため、正常なターン完了やツール実行が起きていない。
- API エラー終了時は `Stop` も `StopFailure` も発火せず、`turn.start` が未完了スパンとして残り、`session.end` の `result` は `other` になった（CLI 2.1.357 のこの失敗経路での実観測）。
- `errors.log` は生成されず 0 行。`incoming.jsonl` は 1 セッション後 1289 bytes、2 セッション後 2578 bytes。隔離（quarantine）0 件。

## 5. doctor / report / export の結果

### doctor（終了コード 0）

**doctor は DB 全体を集計する**ため、2 セッション実行後の出力は次のとおり（実測）:

- `db exists: yes`、`disabled: no`、`excludedRepos: なし`
- recorder script あり、`errors.log: 0 行`、`spool (incoming.jsonl): 2578 bytes`
- settings: あり、valid JSON: yes、hooks 導入済み 12 イベント、未導入イベントなし、状態「導入済み（コマンド一致）」
- `events: 8`（`sessions=2`, first `2026-12-24T22:27:39.230Z`, last `2026-12-24T22:27:45.958Z`）
- `quarantine: 0`、`sync_state: 0`、`hook tag: schnee-session-analytics`
- 1 セッション実行後の時点では `events: 4`（`sessions=1`, first `2026-12-24T22:27:39.230Z`, last `2026-12-24T22:27:40.165Z`）、spool 1289 bytes だった（§3.3）。

### report（`--format json`、終了コード 0）

**report は `--session` 省略時に最新セッションだけを対象にする**ため、出力は最新の 1 セッション分（全 DB の 8 件ではない）:

- 対象: セッション `4069eb6a-951e-47d1-a917-656ca719db88`
- `counts.events: 4`、`byType`: `session.start` 1 / `user.prompt` 1 / `turn.start` 1 / `session.end` 1
- `turns: 0`、`agents: 0`、`tools: 0`、`skillsInvoked: 0`、`skillsExecuted: 0`、`testResults: 0`
- データ期間 `2026-12-24T22:27:45.040Z`〜`2026-12-24T22:27:45.958Z`、壁時計幅 `wallSpanMs: 918`
- `elapsed.unionMs: 0`（`turn.end` が無くターン区間を確定できないため）、未観測 `gapMs: 918`
- `unobserved.unclosedSpans` に `turn.start`（`22:27:45.071Z`, `cc-c22c3983…`）が 1 件。`hookFailures.count: 0`
- Markdown レポートも生成成功。`report --json` では Markdown になる点に注意（§3.5）。

### export（終了コード 0）

- 契約 v1 JSONL を 8 行出力（2 セッション分、全 DB）。種別は上記 4 種のみ。パース可能。

## 6. 確認できた事実 / 未確認

### 実機で確認できた事実（一部実機確認: 4 event types in temp DB）

- Claude Code `2.1.357` が `--settings <file>` で渡した一時 settings の 12 イベントの hooks（`async: true`）を読み込み、`SessionStart` / `UserPromptSubmit` / `SessionEnd` で `hook-recorder.ts` を実行した。
- レコーダーは `SCHNEE_ANALYTICS_DB` の一時 SQLite と `incoming.jsonl` に書き込み、`SCHNEE_ANALYTICS_CLI_VERSION=2.1.357` が `cliVersion` に反映された。
- `UserPromptSubmit` から `user.prompt` と `turn.start` の 2 イベントが同一 `turnId` で生成された。`cwd` の basename は `Schnee-dev` として記録され、プロンプト本文やフルパスは保存されなかった。
- `install-hooks --settings <tmp> --apply` は 12 イベントを追加し、既存ファイルのバックアップを自動作成した。
- doctor（DB 全体: 8 events / 2 sessions）、report（最新セッション: 4 events）、export（8 行）が一時 DB で正常動作した。実設定ハッシュと既定 DB ディレクトリは不変。

### 未確認（BLOCKED: API credit error）

- 正常ターン完了時の `Stop` → `turn.end`（`result: completed`）の発火。
- ツール実行を伴う `PreToolUse` / `PostToolUse` / `PostToolUseFailure` → `tool.start` / `tool.end` / `tool.failure`、Skill 呼び出し時の `skill.invoke` / `skill.executed`、`Read` 等を使った 2 回目プロンプトでのツールイベント。
- `StopFailure` / `Interrupt`、`SubagentStart` / `SubagentStop`、`TaskCompleted` の実機発火。
- `async: true` フックが長時間セッションで遅延なく DB に反映されるか、複数フック並列時の挙動。
- `--restricted` を付けない通常起動（実ユーザー settings 込み）での挙動。今回は隔離のため `--restricted` を常時使用した。

## 7. エラーと次の一手

- ブロッカーはフックやレコーダーではなく、モデル API の課金状態: HTTP 400 `invalid_request_error` / `result: "Credit balance is too low · Add funds: clau.de/add-funds"`。再実行した 2 回とも同一エラーで再現した。
- 次の一手（残高または別認証が使える状態になったら、同じ一時隔離で再実行）:
  1. 新しい一時ディレクトリで `install-hooks --settings <tmp>/settings.json --apply` を再実行。
  2. `SCHNEE_ANALYTICS_DB=<tmp>/events.sqlite SCHNEE_ANALYTICS_CLI_VERSION=2.1.357 claude -p "Reply with exactly: OK" --settings <tmp>/settings.json --restricted --output-format json` を実行し、`turn.end` と `session.end` を確認。
  3. 続けて `Read` ツールを 1 回使うプロンプト（例: `--allowedTools Read` を追加）や Skill 呼び出しを実行し、`tool.start` / `tool.end` と `skill.invoke` / `skill.executed` を確認。
  4. 実行後に `doctor` / `report --format json` / `export` を一時 DB で確認し、実設定ハッシュと既定 DB ディレクトリが不変であることを再確認する。
- 検証用の一時ディレクトリはレポート作成後に削除した（証拠の数値・抜粋は本ドキュメントに転記済み）。
